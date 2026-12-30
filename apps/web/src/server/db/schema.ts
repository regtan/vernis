import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

export const invitation = sqliteTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    codeHash: text("code_hash").notNull().unique(),
    codeHint: text("code_hint").notNull(),
    issuedBy: text("issued_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    usedAt: integer("used_at"),
    usedBy: text("used_by").references(() => user.id, { onDelete: "set null" }),
    revokedAt: integer("revoked_at"),
  },
  (t) => [index("idx_invitation_issuer").on(t.issuedBy, t.createdAt)],
);

export const work = sqliteTable(
  "work",
  {
    id: text("id").primaryKey(),
    shareId: text("share_id").notNull().unique(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    nextVersionNo: integer("next_version_no").notNull().default(2),
    hiddenAt: integer("hidden_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("idx_work_owner").on(t.ownerId, t.createdAt),
    check(
      "work_title_length",
      sql`instr(${t.title}, char(0)) = 0 AND length(${t.title}) BETWEEN 1 AND 100`,
    ),
  ],
);

export const workVersion = sqliteTable(
  "work_version",
  {
    id: text("id").primaryKey(),
    workId: text("work_id")
      .notNull()
      .references(() => work.id, { onDelete: "cascade" }),
    versionNo: integer("version_no").notNull(),
    contentKey: text("content_key").notNull().unique(),
    byteSize: integer("byte_size").notNull(),
    createdAt: integer("created_at").notNull(),
    deletedAt: integer("deleted_at"),
  },
  (t) => [
    uniqueIndex("work_version_number").on(t.workId, t.versionNo),
    check(
      "positive_version",
      sql`typeof(${t.versionNo}) = 'integer' AND ${t.versionNo} >= 1`,
    ),
    check(
      "version_size",
      sql`typeof(${t.byteSize}) = 'integer' AND ${t.byteSize} BETWEEN 1 AND 5242880`,
    ),
  ],
);

export const comment = sqliteTable(
  "comment",
  {
    id: text("id").primaryKey(),
    workId: text("work_id").notNull(),
    versionNo: integer("version_no").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    guestHash: text("guest_hash"),
    authorName: text("author_name").notNull(),
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.workId, t.versionNo],
      foreignColumns: [workVersion.workId, workVersion.versionNo],
    }).onDelete("cascade"),
    index("idx_comment_work").on(t.workId, t.createdAt, t.id),
    index("idx_comment_guest").on(t.guestHash, t.createdAt),
    check(
      "comment_author_length",
      sql`instr(${t.authorName}, char(0)) = 0 AND length(${t.authorName}) BETWEEN 1 AND 30`,
    ),
    check(
      "comment_body_length",
      sql`instr(${t.body}, char(0)) = 0 AND length(${t.body}) BETWEEN 1 AND 1000`,
    ),
    check("comment_actor", sql`${t.userId} IS NULL OR ${t.guestHash} IS NULL`),
  ],
);

export const reaction = sqliteTable(
  "reaction",
  {
    workId: text("work_id")
      .notNull()
      .references(() => work.id, { onDelete: "cascade" }),
    actorKey: text("actor_key").notNull(),
    emoji: text("emoji").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workId, t.actorKey, t.emoji] }),
    check(
      "reaction_emoji",
      sql`${t.emoji} IN ('like','love','fire','laugh','think','eyes')`,
    ),
  ],
);
