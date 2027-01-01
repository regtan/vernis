import { mkdirSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { request } from "node:https";
import { setTimeout as sleep } from "node:timers/promises";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { LIMITS } from "../../packages/shared/src/limits.ts";
import {
  appOrigin,
  contentOrigin,
  counts,
  dir,
  fixture,
  inventory,
  manage,
  shareId,
  type Work,
} from "./fixtures.ts";
import { type Sample, summary } from "./stats.ts";

const users = 50;
const duration = 300_000;
const samples: Sample[] = [];
const posts: { at: number; guest: number; accepted: boolean }[] = [];
const limited: {
  at: number;
  guest: number;
  ipAttempts: number;
  guestAccepted: number;
  expected: boolean;
}[] = [];
let end = Infinity;

function session(work: Work, guest: number) {
  const base = `/api/v1/shared/${shareId(work)}`;
  let cookie = "";
  async function send(kind: string, path: string, post = false) {
    if (performance.now() >= end) return;
    const url = new URL(path, appOrigin);
    const content = kind === "content";
    if (
      url.origin !== (content ? contentOrigin : appOrigin) ||
      url.username ||
      url.password
    )
      throw new Error("接続先不一致");
    const start = performance.now();
    const signal = AbortSignal.timeout(10000);
    const row: Sample = {
      kind,
      status: "network",
      ms: 0,
      encoded: 0,
      decoded: 0,
    };
    const attempt = { at: Date.now(), guest, accepted: false };
    const recent = post ? posts.filter((p) => p.at > attempt.at - 60000) : [];
    const guestAccepted = recent.filter(
      (p) => p.guest === guest && p.accepted,
    ).length;
    if (post) posts.push(attempt);
    try {
      const res = await new Promise<IncomingMessage>((resolve, reject) => {
        const req = request(
          url,
          {
            signal,
            method: post ? "POST" : "GET",
            headers: {
              "accept-encoding": "br, gzip",
              ...(!content && cookie ? { cookie } : {}),
              ...(post
                ? { Origin: appOrigin, "Content-Type": "application/json" }
                : {}),
            },
          },
          resolve,
        );
        req.on("error", reject);
        req.end(
          post
            ? JSON.stringify({
                body: "計測用コメント",
                guestName: `ゲスト${guest}`,
                versionNo: 1,
              })
            : undefined,
        );
      });
      if (!content)
        for (const c of res.headers["set-cookie"] ?? [])
          if (c.startsWith("__Host-vernis_guest=")) cookie = c.split(";")[0];
      const chunks: Buffer[] = [];
      for await (const chunk of res) {
        chunks.push(chunk);
        row.encoded += chunk.length;
      }
      const raw = Buffer.concat(chunks);
      const encoding = res.headers["content-encoding"];
      const body =
        encoding === "br"
          ? brotliDecompressSync(raw)
          : encoding === "gzip"
            ? gunzipSync(raw)
            : raw;
      row.decoded = body.length;
      row.status = String(res.statusCode);
      if (row.status === "429" && post) {
        row.expected =
          (recent.length >= 60 ||
            guestAccepted >= LIMITS.guestCommentsPerMinute) &&
          /"code"\s*:\s*"RATE_LIMITED"/.test(body.toString());
        limited.push({
          at: attempt.at,
          guest,
          ipAttempts: recent.length,
          guestAccepted,
          expected: row.expected,
        });
      }
      if (!row.status.startsWith("2")) return;
      attempt.accepted = true;
      if (kind === "html") return body.toString();
      if (kind === "static" || content) return;
      return JSON.parse(body.toString());
    } catch {
      row.status = signal.aborted
        ? "timeout"
        : row.status === "network"
          ? "network"
          : "invalid";
    } finally {
      row.ms = Math.round((performance.now() - start) * 10) / 10;
      samples.push(row);
    }
  }
  async function comments() {
    let cursor: string | null = null;
    let count = 0;
    do {
      const page = await send(
        "comments",
        base +
          "/comments" +
          (cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""),
      );
      if (!page) return null;
      count += page.items.length;
      cursor = page.nextCursor;
    } while (cursor);
    return count;
  }
  let refreshing = false;
  let writing = false;
  async function refresh() {
    if (refreshing || writing) return;
    refreshing = true;
    try {
      const [count] = await Promise.all([
        comments(),
        send("reactions", `${base}/reactions`),
      ]);
      return count;
    } finally {
      refreshing = false;
    }
  }
  async function open() {
    const html = await send("html", work.shareUrl);
    if (html) {
      const assets = new Set<string>();
      for (const m of html.matchAll(
        /<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi,
      )) {
        const url = new URL(m[1], work.shareUrl);
        if (url.origin === appOrigin) assets.add(url.href);
      }
      await Promise.all([...assets].map((path) => send("static", path)));
    }
    const shared = await send("shared", base);
    const url = shared?.versions.at(-1)?.contentUrl;
    await Promise.all([url ? send("content", url) : undefined, refresh()]);
  }
  async function post() {
    writing = true;
    try {
      await send("post", `${base}/comments`, true);
    } finally {
      writing = false;
    }
    await refresh();
  }
  return { open, refresh, post };
}

async function run() {
  const data = inventory();
  const reserved = new Set(
    ["1MB", ...counts.map(String)].map((label) => fixture(data, label).id),
  );
  const pool = data.created.filter((w) => !reserved.has(w.id));
  if (pool.length < users) throw new Error();
  const sessions = Array.from({ length: users }, (_, i) =>
    session(pool[Math.floor((pool.length * i) / users)], i),
  );
  let active = 0;
  let minimum = users;
  let release!: (start: number) => void;
  const gate = new Promise<number>((resolve) => {
    release = resolve;
  });
  async function viewer(s: ReturnType<typeof session>) {
    active++;
    try {
      const start = await gate;
      await s.open();
      for (
        let t = start + LIMITS.feedRefreshMs;
        t < end;
        t += LIMITS.feedRefreshMs
      ) {
        if (t < performance.now()) continue;
        await sleep(t - performance.now());
        await s.refresh();
      }
      while (performance.now() < end)
        await sleep(Math.ceil(end - performance.now()));
    } finally {
      active--;
      if (performance.now() < end) minimum = Math.min(minimum, active);
    }
  }
  const jobs = sessions.map(viewer);
  minimum = Math.min(minimum, active);
  const start = performance.now();
  end = start + duration;
  release(start);
  // 全セッションの開始後、1.5秒に1件。遅れた分をまとめて送らない。
  async function schedule() {
    const pending: Promise<void>[] = [];
    let failures = 0;
    const interval = 75000 / users;
    let next = start + interval / 2;
    for (let i = 0; next < end; i++) {
      await sleep(Math.ceil(next - performance.now()));
      if (performance.now() >= end) break;
      pending.push(
        sessions[i % users].post().catch(() => {
          failures++;
        }),
      );
      next = performance.now() + interval;
    }
    await Promise.all(pending);
    return failures;
  }
  const [viewers, writes] = await Promise.all([
    Promise.allSettled(jobs),
    schedule(),
  ]);
  const errors = writes + viewers.filter((r) => r.status === "rejected").length;
  const totals = summary(samples);
  const valid = minimum === users && !errors && totals.after.ratio !== null;
  if (!valid || Number(totals.after.ratio) >= 0.01) process.exitCode = 1;
  return {
    report: { users, minimum, duration, errors, valid, ...totals, limited },
    posts,
  };
}
async function cycle() {
  const data = inventory();
  const report = [];
  for (const n of counts) {
    const offset = samples.length;
    const actual = await session(fixture(data, String(n)), 0).refresh();
    const rows = samples.slice(offset);
    const totals = summary(rows);
    const valid =
      actual === n &&
      !totals.before.errors &&
      rows.length === Math.ceil(n / 50) + 1;
    if (!valid) process.exitCode = 1;
    report.push({
      comments: n,
      actual,
      requests: rows.length,
      valid,
      ...totals,
    });
  }
  return { report };
}
async function main() {
  const [command, ...args] = process.argv.slice(2);
  const yes = command === "clean" && args.length === 1 && args[0] === "--yes";
  if (
    (args.length && !yes) ||
    !["seed", "clean", "run", "cycle"].includes(command)
  )
    throw new Error();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (command === "seed" || command === "clean")
    return manage(command === "clean", yes);
  const started = new Date().toISOString();
  const result = command === "run" ? await run() : await cycle();
  const json = JSON.stringify({ started, ...result, samples }, null, 2);
  writeFileSync(`${dir}/${command}-${Date.now()}.json`, json, { mode: 0o600 });
  console.log(JSON.stringify(result.report, null, 2));
}
main().catch(() => {
  console.error(
    "計測処理に失敗しました。引数、認証、seedの状態、接続先を確認してください。",
  );
  process.exitCode = 1;
});
