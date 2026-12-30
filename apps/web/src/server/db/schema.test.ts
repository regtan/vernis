import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";

function describeSchema(sql: string) {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(sql);
    const tables = db
      .prepare(
        "SELECT name,wr FROM pragma_table_list WHERE name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all();
    return tables.map(({ name, wr }) => ({
      name,
      wr,
      columns: db
        .prepare(
          'SELECT name,type,pk,"notnull" OR pk AS required FROM pragma_table_info(?) ORDER BY name',
        )
        .all(name),
      indexes: db
        .prepare(`SELECT i."unique",group_concat(c.name, ',' ORDER BY c.seqno) AS columns
 FROM pragma_index_list(?) i JOIN pragma_index_info(i.name) c
 WHERE i.origin <> 'pk' GROUP BY i.name ORDER BY columns`)
        .all(name),
      references: db
        .prepare(`SELECT "table",group_concat("from" ORDER BY seq) AS source,group_concat("to" ORDER BY seq) AS target,on_delete
 FROM pragma_foreign_key_list(?) GROUP BY id ORDER BY source`)
        .all(name),
    }));
  } finally {
    db.close();
  }
}
test("初期DDLの列・主キー・索引・外部キーの順序と削除規則が設計に一致する", () => {
  const dir = "apps/web/migrations";
  const initial = readdirSync(dir).filter((name) =>
    /^0000_.*\.sql$/.test(name),
  );
  expect(initial).toHaveLength(1);
  expect(describeSchema(readFileSync(`${dir}/${initial[0]}`, "utf8"))).toEqual(
    describeSchema(
      readFileSync("docs/design/vernis-mvp/database-schema.sql", "utf8"),
    ),
  );
});
