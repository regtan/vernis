import { expect, test } from "vitest";
import { summarize } from "../services/reactions";

test("付いていない種類を0件で補う", () => {
  expect(summarize([{ emoji: "like", count: 1, reacted: 0 }])).toEqual([
    { key: "like", count: 1, reacted: false },
    ...["love", "fire", "laugh", "think", "eyes"].map((key) => ({
      key,
      count: 0,
      reacted: false,
    })),
  ]);
});
