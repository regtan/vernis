import { expect, test } from "vitest";
import {
  LIMITS,
  optionalTitleSchema,
  parseHtmlFile,
  suggestTitle,
  titleSchema,
} from "./index";

const bytes = (text: string) => new TextEncoder().encode(text);
const codeOf = (name: string, content: Uint8Array) => {
  const result = parseHtmlFile(name, content);
  return result.ok ? "OK" : result.code;
};

test("TC-06-03 タイトルの初期値はtitle要素、なければファイル名にする", () => {
  expect(suggestTitle("<title> 星空 </title>", "sample.html")).toBe("星空");
  for (const html of ["<p>本文</p>", "<title>　</title>", "<title>閉じない"])
    expect(suggestTitle(html, "sample.html")).toBe("sample.html");
});

test("最初の本物のtitle要素だけを読む", () => {
  const html = `<!-- <title>コメント</title> --><script>"<title>スクリプト</title>"</script>
    <svg><title>図</title></svg><TITLE lang="ja">1行目
    2行目 &lt;b&gt; &#9731; &#x1F600; &unknown; &#0;</TITLE><title>2つ目</title>`;
  expect(suggestTitle(html, "a.html")).toBe(
    "1行目 2行目 <b> ☃ 😀 &unknown; \uFFFD",
  );
});

test("TC-06-E01 画像は、拡張子を変えてもHTMLと認めない", () => {
  const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  const results = ["image.png", "image.html"].map((name) =>
    parseHtmlFile(name, png),
  );
  for (const result of results) {
    expect(result).toMatchObject({ ok: false, code: "FILE_NOT_HTML" });
    expect(!result.ok && result.message).toContain("HTMLファイル");
  }
  expect(!results[0].ok && results[0].message).toContain("拡張子");
  expect(!results[1].ok && results[1].message).toContain("文字コード");
});

test("TC-20-B01 0バイトと上限を超えるファイルを区別する", () => {
  const sized = (size: number) => {
    const content = new Uint8Array(size).fill(0x20);
    content.set(bytes("<p>").subarray(0, size));
    return content;
  };
  expect(codeOf("a.html", sized(0))).toBe("FILE_EMPTY");
  expect(codeOf("a.html", sized(LIMITS.htmlBytes))).toBe("OK");
  expect(codeOf("a.html", sized(LIMITS.htmlBytes + 1))).toBe("FILE_TOO_LARGE");
});

test("タグや文字コードが正しくない本文を拒否する", () => {
  for (const content of [
    bytes("a"),
    bytes("タグのない文章。1 < 2 > 0"),
    Uint8Array.of(...bytes("<p>"), 0xff, 0xfe),
  ])
    expect(codeOf("a.htm", content)).toBe("FILE_NOT_HTML");
  for (const text of [
    "<!DOCTYPE html>",
    "\uFEFF<html>",
    '<p class="a">',
    "<br/>",
  ])
    expect(codeOf("A.HTM", bytes(text))).toBe("OK");
});

test("初期値は、共有のタイトル検証を通る長さに切り詰める", () => {
  expect(suggestTitle("<title>　</title>", "a.htm")).toBe("a.htm");
  const long = suggestTitle(
    `<title>A&amp;B${"😀".repeat(98)}</title>`,
    "a.htm",
  );
  expect(long).toBe(`A&B${"😀".repeat(97)}`);
  const trailing = suggestTitle(`<title>${"a".repeat(99)} b</title>`, "a.htm");
  expect(trailing).toBe("a".repeat(99));
  for (const title of ["a.htm", long, trailing])
    expect(titleSchema.parse(title)).toBe(title);
  expect(optionalTitleSchema.safeParse(suggestTitle("<p>", " ")).success).toBe(
    false,
  );
});

test("細工した長い入力でも、時間がかかりすぎない", () => {
  const size = LIMITS.htmlBytes;
  const started = performance.now();
  for (const part of ["<title ", "<title>", "<!--", "<script>", "<a ", "&#"]) {
    const html = part.repeat(size / part.length);
    parseHtmlFile("a.html", bytes(html));
    suggestTitle(html, "a.html");
  }
  expect(performance.now() - started).toBeLessThan(2_000);
});

test("コメント内のタグを数えず引用符内の不等号を許す", () => {
  expect(codeOf("a.htm", bytes("<!-- <p> -->"))).toBe("FILE_NOT_HTML");
  expect(codeOf("a.htm", bytes('<p title="1 < 2">本文</p>'))).toBe("OK");
});
test("属性内の疑似タイトルを読み飛ばす", () => {
  expect(
    suggestTitle(
      `<meta content="<title>説明文</title>"><p title='>'><title>題名</title>`,
      "a.htm",
    ),
  ).toBe("題名");
});
test("辞書にない文字参照はそのまま残す", () => {
  expect(suggestTitle("<title>&constructor;&eacute;</title>", "a.htm")).toBe(
    "&constructor;&eacute;",
  );
});
