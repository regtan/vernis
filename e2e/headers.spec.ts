import { expect, test } from "@playwright/test";
import local from "../apps/web/local.json" with { type: "json" };

test("TC-11-03 静的HTMLと共有ページを保護し、未知のAPIにはJSONを返す", async ({
  request,
}) => {
  for (const path of [
    "/",
    "/w/sample",
    "/api/v1/shared/missing",
    "/api/missing",
  ]) {
    const response = await request.get(local.vars.APP_ORIGIN + path, {
      headers: { Accept: "text/html", "Sec-Fetch-Mode": "navigate" },
    });
    const headers = response.headers();
    expect(headers["content-security-policy"]).toBe(
      `default-src 'self'; frame-src ${local.vars.CONTENT_ORIGIN}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
    );
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("same-origin");
    if (path.includes("shared") || path.startsWith("/w/"))
      expect(headers["x-robots-tag"]).toBe("noindex, nofollow");
    if (path.startsWith("/api/")) {
      expect(headers["cache-control"]).toBe("private, no-store");
      expect(response.status()).toBe(404);
      expect((await response.json()).error.code).toBe("NOT_FOUND");
    } else {
      expect(response.status()).toBe(200);
      expect(headers["content-type"]).toContain("text/html");
      expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
      expect(await response.text()).toContain('id="root"');
    }
  }
});
