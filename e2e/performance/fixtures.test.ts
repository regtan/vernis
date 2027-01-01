import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { counts, sql } from "./fixtures";

function fixtures() {
  return {
    token: "test",
    created: counts.map((n) => ({
      id: `work-${n}`,
      title: `負荷試験 test ${n}`,
      shareUrl: "",
    })),
  };
}
test("本体のスキーマに2回投入してもコメント件数とゲスト条件を保つ", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync("apps/web/migrations/0000_initial.sql", "utf8"));
    db.exec(
      "INSERT INTO user(id,name,email) VALUES ('u','test','test@example.invalid')",
    );
    const data = fixtures();
    for (const { id, title } of data.created) {
      db.prepare(
        "INSERT INTO work(id,share_id,owner_id,title,created_at,updated_at) VALUES (?,?,'u',?,1,1)",
      ).run(id, id, title);
      db.prepare(
        "INSERT INTO work_version(id,work_id,version_no,content_key,byte_size,created_at) VALUES (?,?,1,?,512,1)",
      ).run(id, id, id);
    }
    db.exec(sql(data));
    db.exec(sql(data));
    for (const n of counts) {
      expect(
        db
          .prepare(
            "SELECT count(*) AS n,count(user_id) AS users,count(guest_hash) AS guests FROM comment WHERE work_id=?",
          )
          .get(`work-${n}`),
      ).toEqual({ n, users: 0, guests: n });
    }
  } finally {
    db.close();
  }
});
test("不正な作品IDはSQLに含めない", () => {
  const data = fixtures();
  data.created[0].id = "bad'id";
  expect(() => sql(data)).toThrow();
});
