import { env, exports } from "cloudflare:workers";
import { LIMITS, type OwnedWorkDetail } from "@vernis/shared";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createUser, login, origin } from "../auth/test-auth";
import { migrateDb, resetDb } from "../db/test-db";
import { createWork } from "../services/create-work";
import { saveHtml } from "../services/upload";
import {
  clearWorks,
  codeOf,
  contentKeys,
  count,
  form,
  storedKeys,
  upload,
  WORKS,
} from "./test-works";

let userId: string;
let cookie: string;
beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await clearWorks();
  userId = (await createUser("alice")).id;
  cookie = (await login("alice")).cookie;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

const encoder = new TextEncoder();
/** 長さを知らせずに、断片を順に送る */
function stream(
  chunks: Iterable<Uint8Array>,
  { hang = false, type = "multipart/form-data; boundary=XX" } = {},
) {
  const iterator = chunks[Symbol.iterator]();
  return exports.default.fetch(
    new Request(origin + WORKS, {
      method: "POST",
      headers: { Origin: origin, Cookie: cookie, "Content-Type": type },
      body: new ReadableStream({
        pull(controller) {
          const { done, value } = iterator.next();
          if (!done) controller.enqueue(value);
          else if (!hang) controller.close();
          else return new Promise(() => {});
        },
      }),
    }),
  );
}
const head = (name: string, fileName?: string) =>
  encoder.encode(
    `\r\n--XX\r\nContent-Disposition: form-data; name="${name}"${fileName ? `; filename="${fileName}"` : ""}\r\n\r\n`,
  );
function* body(size: number, ending = "\r\n--XX--\r\n") {
  yield head("file", "大きい.html").subarray(2);
  yield encoder.encode("<p>");
  for (let rest = size - 3; rest > 0; rest -= 65_536)
    yield new Uint8Array(Math.min(rest, 65_536)).fill(0x20);
  yield head("title");
  yield encoder.encode(`後から届く題名${ending}`);
}

test("投稿すると作品と最初の版ができ、共有URLを返す", async () => {
  const html = "<title>星空</title><p>本文</p>";
  const response = await upload(cookie, form(html));
  expect(response.status).toBe(201);
  const work = await response.json<OwnedWorkDetail>();
  const row = await env.DB.prepare("SELECT * FROM work").first();
  expect(row).toMatchObject({
    id: work.id,
    owner_id: userId,
    title: "星空",
    next_version_no: 2,
  });
  const size = encoder.encode(html).byteLength;
  expect(work).toMatchObject({
    shareUrl: `${origin}/w/${row?.share_id}`,
    title: "星空",
    latestVersionNo: 1,
    commentCount: 0,
    reactionCount: 0,
    hidden: false,
    versions: [{ versionNo: 1, byteSize: size, deleted: false }],
  });
  const [key] = await contentKeys();
  expect(await storedKeys()).toEqual([key]);
  expect(key).not.toBe(row?.share_id);
  expect(await (await env.WORKS_BUCKET.get(key))?.text()).toBe(html);
  expect(work.contentUrl).toBe(`${env.CONTENT_ORIGIN}/v/${key}`);
});

test("入力したタイトルを優先し、長さの違反は切り詰めずに断る", async () => {
  const html = "<title>候補</title>";
  const titled = await upload(cookie, form(html, { title: "　入力 " }));
  expect((await titled.json<OwnedWorkDetail>()).title).toBe("入力");
  for (const title of ["", "　", "a".repeat(101)]) {
    const response = await upload(cookie, form(html, { title }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        fields: { title: expect.any(String) },
      },
    });
  }
  expect(await count("work")).toBe(1);
});

test("TC-06-E02 未ログインやOrigin違反、不正なファイルでは何も保存しない", async () => {
  const valid = "<p>本文</p>";
  const guest = await upload("", form(valid));
  expect(guest.status).toBe(401);
  expect(await codeOf(guest)).toBe("UNAUTHENTICATED");
  const foreign = await exports.default.fetch(origin + WORKS, {
    method: "POST",
    headers: { Origin: "https://evil.example.com", Cookie: cookie },
    body: form(valid),
  });
  expect(foreign.status).toBe(403);
  for (const [file, code] of [
    [form(""), "FILE_EMPTY"],
    [form("文章"), "FILE_NOT_HTML"],
    [form(valid, { name: "a.png" }), "FILE_NOT_HTML"],
  ] as const) {
    const response = await upload(cookie, file);
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe(code);
  }
  const twice = form(valid);
  twice.append("file", new File([valid], "b.html"));
  const text = new FormData();
  text.set("file", valid);
  for (const invalid of [twice, text, new FormData()])
    expect(await codeOf(await upload(cookie, invalid))).toBe(
      "VALIDATION_ERROR",
    );
  expect(await count("work")).toBe(0);
  expect(await storedKeys()).toEqual([]);
});

test("長さが不明でも上限ちょうどは保存し、超えたら続きを待たずに断る", async () => {
  const accepted = await stream(body(LIMITS.htmlBytes));
  expect(accepted.status).toBe(201);
  expect(await accepted.json()).toMatchObject({
    title: "後から届く題名",
    versions: [{ versionNo: 1, byteSize: LIMITS.htmlBytes }],
  });
  const chunks = [...body(LIMITS.htmlBytes + 1)].slice(0, -2);
  const rejected = await stream(chunks, { hang: true });
  expect(rejected.status).toBe(413);
  expect(await codeOf(rejected)).toBe("FILE_TOO_LARGE");
  expect(await count("work")).toBe(1);
});

test("途中で切れた本文や壊れた形式は保存しない", async () => {
  const whole = [...body(100)];
  for (const response of [
    await stream(whole.slice(0, 3)),
    await stream([...body(100, "")]),
    await stream(whole, { type: "text/plain" }),
    await stream(whole, { type: "multipart/form-data; boundary=YY" }),
    await stream([encoder.encode("--XX\r\n"), new Uint8Array(10_000)]),
  ]) {
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("VALIDATION_ERROR");
  }
  expect(await storedKeys()).toEqual([]);
});

test("区切りが断片の境目で分かれても、本文を変えずに読む", async () => {
  const html = "<p>\r\n--X\r\n--XY\r\r\n</p>\r\n";
  const whole = encoder.encode(
    `--XX\r\nContent-Disposition: form-data; name="file"; filename="a%22b.html"\r\n\r\n${html}\r\n--XX--`,
  );
  for (const size of [1, 7]) {
    await clearWorks();
    await env.DB.prepare("DELETE FROM work").run();
    const chunks = [];
    for (let i = 0; i < whole.length; i += size)
      chunks.push(whole.slice(i, i + size));
    const response = await stream(chunks);
    expect(response.status).toBe(201);
    expect((await response.json<OwnedWorkDetail>()).title).toBe('a"b.html');
    const [key] = await storedKeys();
    expect(await (await env.WORKS_BUCKET.get(key))?.text()).toBe(html);
  }
});

test("TC-19-E01 途中で失敗しても、不完全な作品を残さない", async () => {
  const input = { bytes: encoder.encode("<p>"), title: "題名" };
  const failingBucket = {
    put: () => Promise.reject(new Error("R2の障害")),
  } as unknown as R2Bucket;
  await expect(
    createWork({ ...env, WORKS_BUCKET: failingBucket }, userId, input),
  ).rejects.toThrow("R2の障害");
  expect(await count("work")).toBe(0);

  await env.WORKS_BUCKET.put("existing", "<p>");
  await env.DB.exec(
    "CREATE TRIGGER fail BEFORE INSERT ON work_version BEGIN SELECT RAISE(ABORT, 'D1の障害'); END",
  );
  try {
    await expect(createWork(env, userId, input)).rejects.toThrow("D1の障害");
  } finally {
    await env.DB.exec("DROP TRIGGER fail");
  }
  expect(await count("work")).toBe(0);
  expect(await storedKeys()).toEqual(["existing"]);
});

test("登録の応答だけが失われたら、HTMLを消さず成功として扱う", async () => {
  const work = await (
    await upload(cookie, form("<p>"))
  ).json<OwnedWorkDetail>();
  await expect(
    saveHtml(env, encoder.encode("<p>"), async (contentKey) => {
      await env.DB.prepare(
        "INSERT INTO work_version VALUES ('v2', ?, 2, ?, 3, 1, NULL)",
      )
        .bind(work.id, contentKey)
        .run();
      throw new Error("応答の消失");
    }),
  ).resolves.toBe(true);
  expect(await storedKeys()).toEqual(await contentKeys());
});

test.each(["file", "title"])(
  "%s の重複は2件目の本文を待たずに拒否する",
  async (name) => {
    const response = await stream(
      [
        head(name, "a.html").subarray(2),
        encoder.encode("a"),
        head(name, "b.html"),
      ],
      { hang: true },
    );
    expect(response.status).toBe(400);
  },
);
