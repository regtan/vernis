import { expect, test } from "vitest";
import { rates, type Sample, summary } from "./stats";

function sample(status: string, kind = "post", expected = false): Sample {
  return { kind, status, expected, ms: 1, encoded: 2, decoded: 3 };
}
test("説明できる投稿制限だけを分子と分母から除く", () => {
  const rows = [
    sample("201"),
    sample("429", "post", true),
    sample("429"),
    sample("429", "comments", true),
    sample("500"),
    sample("network"),
    sample("timeout"),
  ];
  expect(rates(rows)).toEqual({
    before: { errors: 6, denominator: 7, ratio: 6 / 7 },
    after: { errors: 5, denominator: 6, ratio: 5 / 6 },
    expected429: 1,
    unexpected429: 2,
  });
});
test("分母ゼロは成功にしない", () => {
  expect(rates([]).before.ratio).toBeNull();
  expect(rates([sample("429", "post", true)]).after.ratio).toBeNull();
});
test("種類別の分位と本文サイズ", () => {
  expect(
    summary(
      Array.from({ length: 20 }, (_, i) => ({ ...sample("200"), ms: 20 - i })),
    ).kinds.post,
  ).toMatchObject({ median: 10.5, p95: 19, max: 20, encoded: 40, decoded: 60 });
});
