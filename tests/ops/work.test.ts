import { expect, test, vi } from "vitest";
import environments from "../../apps/web/environments.json" with {
  type: "json",
};
import { parseTarget, type Target } from "../../scripts/ops/target.ts";
import { setHidden } from "../../scripts/ops/work.ts";

const shareId = "a".repeat(27);
const url = `https://example.com/w/${shareId}`;
interface Work {
  id: string;
  title: string;
  hidden_at: number | null;
}
/** 確認の前後に送られるSQLを記録し、更新の結果はテストで決める */
function setup(work: Work | undefined, updated = true) {
  const sql: string[] = [];
  const target: Target = {
    remote: true,
    env: "staging",
    database: "sample",
    origin: "https://example.com",
    execute(text) {
      sql.push(text);
      if (text.startsWith("SELECT")) return work ? [{ ...work }] : [];
      return updated && work ? [{ id: work.id }] : [];
    },
  };
  const io = { confirm: vi.fn(async () => true), print: vi.fn() };
  return { sql, target, io };
}
const work: Work = { id: "w1", title: "It's 夜", hidden_at: null };

test("確認した内容を条件にして、非公開にする", async () => {
  const { sql, target, io } = setup(work);
  expect(await setHidden(target, io, url, true)).toBe(true);
  expect(io.confirm).toHaveBeenCalledWith(
    "staging の sample: 「It's 夜」を非公開にします。よろしいですか?",
  );
  expect(sql).toHaveLength(2);
  expect(sql[1]).toMatch(/SET hidden_at = \d+\s/);
  expect(sql[1]).toContain("title = 'It''s 夜'");
  expect(sql[1]).toContain("hidden_at IS NULL");
});

test("解除では、非公開にした時刻まで一致するときだけ戻す", async () => {
  const { sql, target, io } = setup({ ...work, hidden_at: 123 });
  expect(await setHidden(target, io, url, false)).toBe(true);
  expect(sql[1]).toContain("SET hidden_at = NULL");
  expect(sql[1]).toContain("hidden_at IS 123");
});

test("確認中に作品が変わったら、成功として扱わない", async () => {
  const { target, io } = setup(work, false);
  await expect(setHidden(target, io, url, true)).rejects.toThrow(
    "もう一度実行してください",
  );
  expect(io.print).not.toHaveBeenCalled();
});

test("対象や環境が違うとき、確認を断ったときは書き込まない", async () => {
  for (const wrong of [
    "x",
    `https://example.com/w/${shareId}'`,
    `https://example.com/works/${shareId}`,
    `https://other.example.com/w/${shareId}`,
    `http://example.com/w/${shareId}`,
  ]) {
    const { sql, target, io } = setup(work);
    await expect(setHidden(target, io, wrong, true)).rejects.toThrow();
    expect(sql).toEqual([]);
  }
  const missing = setup(undefined);
  await expect(
    setHidden(missing.target, missing.io, url, true),
  ).rejects.toThrow("Dropが見つかりません");
  const refused = setup(work);
  refused.io.confirm.mockResolvedValue(false);
  expect(await setHidden(refused.target, refused.io, url, true)).toBe(false);
  const same = setup(work);
  expect(await setHidden(same.target, same.io, url, false)).toBe(true);
  expect(same.io.confirm).not.toHaveBeenCalled();
  for (const { sql } of [missing, refused, same])
    expect(sql.filter((text) => !text.startsWith("SELECT"))).toEqual([]);
});

test("タイトルの制御文字を、端末にそのまま出さない", async () => {
  const { target, io } = setup({ ...work, title: "\u001b[2J偽の表示\u202e" });
  await setHidden(target, io, url, true);
  const shown = JSON.stringify([io.confirm.mock.calls, io.print.mock.calls]);
  expect(shown).not.toMatch(/\\u001b|\u202e/);
  expect(shown).toContain("偽の表示");
});

test.each(["staging", "live"] as const)(
  "環境 %s のDBと本体URLを一組で使う",
  async (env) => {
    const config = structuredClone(environments);
    const args = ["--remote", "--env", env];
    config[env].database.id = null;
    expect(() => parseTarget(args, config)).toThrow("database.id");
    const ready = {
      ...config,
      [env]: {
        ...config[env],
        database: { ...config[env].database, id: "configured" },
      },
    };
    const { target } = parseTarget(args, ready);
    expect(target).toMatchObject({
      env,
      database: config[env].database.name,
      origin: config[env].appOrigin,
    });
    const other = config[env === "live" ? "staging" : "live"];
    const execute = vi.fn(() => []);
    const { io } = setup(work);
    await expect(
      setHidden(
        { ...target, execute },
        io,
        `${other.appOrigin}/w/${shareId}`,
        true,
      ),
    ).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();
  },
);
