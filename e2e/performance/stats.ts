export interface Sample {
  kind: string;
  status: string;
  ms: number;
  encoded: number;
  decoded: number;
  expected?: boolean;
}
export function rates(samples: Sample[]) {
  const failed = samples.filter((s) => !/^2\d\d$/.test(s.status));
  const expected429 = failed.filter(
    (s) => s.kind === "post" && s.status === "429" && s.expected,
  ).length;
  const rate = (excluded: number) => {
    const denominator = samples.length - excluded;
    const errors = failed.length - excluded;
    return {
      errors,
      denominator,
      ratio: denominator ? errors / denominator : null,
    };
  };
  return {
    before: rate(0),
    after: rate(expected429),
    expected429,
    unexpected429:
      failed.filter((s) => s.status === "429").length - expected429,
  };
}
export function median(sorted: number[]) {
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}
export function summary(samples: Sample[]) {
  const bytes = (rows: Sample[]) => ({
    encoded: rows.reduce((n, s) => n + s.encoded, 0),
    decoded: rows.reduce((n, s) => n + s.decoded, 0),
  });
  const kinds = Object.fromEntries(
    [...new Set(samples.map((s) => s.kind))].map((kind) => {
      const rows = samples.filter((s) => s.kind === kind);
      const times = rows.map((s) => s.ms).sort((a, b) => a - b);
      const statuses: Record<string, number> = {};
      for (const { status } of rows)
        statuses[status] = (statuses[status] ?? 0) + 1;
      return [
        kind,
        {
          count: rows.length,
          statuses,
          ...bytes(rows),
          median: median(times),
          p95: times[Math.ceil(times.length * 0.95) - 1],
          max: times.at(-1),
        },
      ];
    }),
  );
  return { ...rates(samples), ...bytes(samples), kinds };
}
