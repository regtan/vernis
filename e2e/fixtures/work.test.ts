import { expect, test } from "vitest";
import { versionHtml } from "./work";

test("版ごとの目印は混ざらず、タイトルは同じになる", () => {
  const html = [1, 2, 12].map((no) => versionHtml(no));
  for (const [i, no] of [1, 2, 12].entries()) {
    expect(html.filter((text) => text.includes(`版の目印${no}。`))).toEqual([
      html[i],
    ]);
    expect(html[i]).toContain("<title>朝の空</title>");
  }
});
