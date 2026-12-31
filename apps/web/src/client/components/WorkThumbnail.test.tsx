// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { WorkThumbnail } from "./WorkThumbnail";

afterEach(cleanup);

test("contentUrlが変わるとサムネイルのiframeを作り直す", () => {
  const { getByTitle, rerender } = render(<WorkThumbnail contentUrl="/v1" />);
  const first = getByTitle("作品のサムネイル");
  rerender(<WorkThumbnail contentUrl="/v2" />);
  const second = getByTitle("作品のサムネイル");
  expect(second).not.toBe(first);
  expect(second.getAttribute("src")).toBe("/v2");
});
