import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { beforeAll, beforeEach, expect, test } from "vitest";
import * as schema from "./schema";
import { migrateDb, resetDb } from "./test-db";

const db = env.DB;
const run = (sql: string) => db.prepare(sql).run();
const count = (table: string) =>
  db.prepare(`SELECT count(*) AS n FROM ${table}`).first("n");
const reaction = "INSERT INTO reaction VALUES ('w','u:a','like',1)";

beforeAll(migrateDb);
beforeEach(async () => {
  await resetDb();
  await run(
    "INSERT INTO user(id,name,email,created_at,updated_at) VALUES ('a','作者','a@example.com',1,1),('b','読者','b@example.com',1,1)",
  );
  await run(
    "INSERT INTO work(id,share_id,owner_id,title,created_at,updated_at) VALUES ('w','share','a','作品',1,1)",
  );
  await run(
    "INSERT INTO work_version(id,work_id,version_no,content_key,byte_size,created_at) VALUES ('v1','w',1,'key',1,1)",
  );
  await run(
    "INSERT INTO comment(id,work_id,version_no,user_id,author_name,body,created_at) VALUES ('c','w',1,'b','読者','感想',1)",
  );
});

test("認証表でユーザー名・ミリ秒の時刻・回数制限を読み書きできる", async () => {
  const orm = drizzle(db, { schema });
  const createdAt = new Date(1700000000123);
  const [user] = await orm
    .insert(schema.user)
    .values({
      id: "reader",
      name: "利用者",
      email: "reader@example.com",
      username: "reader",
      displayUsername: "Reader",
      createdAt,
    })
    .returning();
  expect(user).toMatchObject({
    username: "reader",
    displayUsername: "Reader",
    emailVerified: false,
    createdAt,
  });
  expect(
    await db
      .prepare("SELECT created_at FROM user WHERE username='reader'")
      .first("created_at"),
  ).toBe(createdAt.getTime());
  const limit = {
    id: "limit",
    key: "reader",
    count: 1,
    lastRequest: createdAt.getTime(),
  };
  await orm.insert(schema.rateLimit).values(limit);
  expect(await orm.select().from(schema.rateLimit)).toEqual([limit]);
});

test("再適用で履歴と既存データを保つ", async () => {
  await migrateDb();
  expect(await count("d1_migrations")).toBe(env.TEST_MIGRATIONS.length);
  expect(
    await db
      .prepare("SELECT next_version_no FROM work")
      .first("next_version_no"),
  ).toBe(2);
});

test.each([
  [
    "空タイトル",
    "INSERT INTO work(id,share_id,owner_id,title,created_at,updated_at) VALUES ('x','other','a','',1,1)",
    "CHECK",
  ],
  [
    "共有ID",
    "INSERT INTO work(id,share_id,owner_id,title,created_at,updated_at) VALUES ('x','share','a','別',1,1)",
    "UNIQUE",
  ],
  [
    "サイズ下限",
    "INSERT INTO work_version VALUES ('x','w',2,'other',0,1,NULL)",
    "CHECK",
  ],
  [
    "サイズ上限",
    "INSERT INTO work_version VALUES ('x','w',2,'other',5242881,1,NULL)",
    "CHECK",
  ],
  [
    "版番号下限",
    "INSERT INTO work_version VALUES ('x','w',0,'other',1,1,NULL)",
    "CHECK",
  ],
  [
    "版番号重複",
    "INSERT INTO work_version VALUES ('x','w',1,'other',1,1,NULL)",
    "UNIQUE",
  ],
  [
    "配信キー",
    "INSERT INTO work_version VALUES ('x','w',2,'key',1,1,NULL)",
    "UNIQUE",
  ],
  ["絵文字", "INSERT INTO reaction VALUES ('w','u:a','bad',1)", "CHECK"],
  [
    "存在しない版",
    "INSERT INTO comment(id,work_id,version_no,author_name,body,created_at) VALUES ('x','w',2,'客','本文',1)",
    "FOREIGN KEY",
  ],
  ["投稿者重複", "UPDATE comment SET guest_hash='guest'", "CHECK"],
  ["空の名前", "UPDATE comment SET author_name=''", "CHECK"],
  ["空の本文", "UPDATE comment SET body=''", "CHECK"],
])("%s の違反を拒否", async (_, sql, kind) => {
  await expect(run(sql)).rejects.toThrow(
    new RegExp(`${kind} constraint failed`),
  );
});

test("同一リアクションの並行登録は1件だけ成功し別主体も登録できる", async () => {
  const results = await Promise.allSettled([run(reaction), run(reaction)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(
    results.find((r) => r.status === "rejected")?.reason.message,
  ).toContain("UNIQUE constraint failed");
  expect(await count("reaction")).toBe(1);
  await run("INSERT INTO reaction VALUES ('w','u:b','like',1)");
  expect(await count("reaction")).toBe(2);
});

test("版の論理削除でコメントを保持し作品削除で関連行を消す", async () => {
  await run(
    "INSERT INTO work_version VALUES ('v2','w',2,'other',5242880,2,NULL)",
  );
  await run(reaction);
  await run("UPDATE work_version SET deleted_at=3 WHERE version_no=1");
  expect(
    await db
      .prepare(
        "SELECT deleted_at,version_no,body FROM comment JOIN work_version USING(work_id,version_no)",
      )
      .first(),
  ).toEqual({ deleted_at: 3, version_no: 1, body: "感想" });
  await run("DELETE FROM work WHERE id='w'");
  for (const table of ["work_version", "comment", "reaction"])
    expect(await count(table)).toBe(0);
});

test("利用者削除で招待とコメントの参照だけを外す", async () => {
  await run(
    "INSERT INTO invitation VALUES ('i','hash','hint','b',1,3,2,'b',NULL)",
  );
  await run("DELETE FROM user WHERE id='b'");
  expect(
    await db.prepare("SELECT issued_by,used_by FROM invitation").first(),
  ).toEqual({ issued_by: null, used_by: null });
  expect(await db.prepare("SELECT user_id FROM comment").first()).toEqual({
    user_id: null,
  });
});

test("TC-12-05 コメントIDに別表を結合して既存行を変えず位置の有無を混在できる", async () => {
  await run(
    "INSERT INTO comment(id,work_id,version_no,author_name,body,created_at) VALUES ('new','w',1,'客','ここ',2)",
  );
  const rows = await db
    .prepare(
      "WITH position(comment_id,x) AS (VALUES ('new',42)) SELECT body,version_no,x FROM comment LEFT JOIN position ON comment.id=position.comment_id ORDER BY created_at",
    )
    .all();
  expect(rows.results).toEqual([
    { body: "感想", version_no: 1, x: null },
    { body: "ここ", version_no: 1, x: 42 },
  ]);
});

test.each([
  ["work", "title", 100],
  ["comment", "author_name", 30],
  ["comment", "body", 1000],
] as const)(
  "%s.%s は上限まで保存でき、NUL文字を拒否する",
  async (table, column, max) => {
    const update = `UPDATE ${table} SET ${column} = `;
    const limit = "😀".repeat(max);
    await run(`${update}'${limit}'`);
    for (const value of [
      "char(0) || '作品'",
      "'作' || char(0) || '品'",
      `'${limit}' || char(0) || '超過'`,
    ]) {
      await expect(run(update + value)).rejects.toThrow(
        "CHECK constraint failed",
      );
    }
  },
);

test.each([
  ["1.5", "1"],
  ["'bad'", "1"],
  ["2", "1.5"],
  ["2", "'bad'"],
])("整数制約で版番号 %s、バイト数 %s の組を拒否する", async (version, size) => {
  await expect(
    run(
      `INSERT INTO work_version VALUES ('x','w',${version},'other',${size},1,NULL)`,
    ),
  ).rejects.toThrow("CHECK constraint failed");
});
