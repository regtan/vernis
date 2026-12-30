import type { Page } from "@vernis/shared";
import { and, asc, desc, eq, gt, lt, or } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { z } from "zod";

const position = z.object({
  createdAt: z.int().nonnegative(),
  id: z.string().min(1),
});
type Position = z.infer<typeof position>;
const querySchema = z.object({
  limit: z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.int().max(100))
    .default(50),
  cursor: z
    .string()
    .transform((value, ctx) => {
      try {
        return JSON.parse(atob(value)) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "カーソルが不正です" });
        return z.NEVER;
      }
    })
    .pipe(position)
    .optional(),
});

export type PageQuery = z.input<typeof querySchema>;

export function pagination(
  query: PageQuery,
  columns: { createdAt: SQLiteColumn; id: SQLiteColumn },
  direction: "asc" | "desc",
) {
  const { limit, cursor } = querySchema.parse(query);
  const { createdAt, id } = columns;
  const order = direction === "asc" ? asc : desc;
  const after = direction === "asc" ? gt : lt;
  return {
    take: limit + 1,
    orderBy: [order(createdAt), order(id)],
    where: cursor
      ? or(
          after(createdAt, cursor.createdAt),
          and(eq(createdAt, cursor.createdAt), after(id, cursor.id)),
        )
      : undefined,
    page<T extends Position>(rows: T[]): Page<T> {
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          rows.length > limit && last
            ? btoa(JSON.stringify({ createdAt: last.createdAt, id: last.id }))
            : null,
      };
    },
  };
}
