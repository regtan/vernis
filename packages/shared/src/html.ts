import { LIMITS } from "./limits";
import type { ErrorCode } from "./schemas";
import { trimText } from "./validation";

type FileErrorCode = Extract<
  ErrorCode,
  "FILE_EMPTY" | "FILE_TOO_LARGE" | "FILE_NOT_HTML"
>;
export type HtmlFileResult =
  | { ok: true; html: string }
  | { ok: false; code: FileErrorCode; message: string };

const reject = (code: FileErrorCode, message: string): HtmlFileResult => ({
  ok: false,
  code,
  message,
});

/** 読み込む前に、サイズと拡張子だけで分かる誤りを調べる */
export function checkHtmlFile(name: string, size: number) {
  if (size === 0) return reject("FILE_EMPTY", "ファイルの中身が空です");
  if (size > LIMITS.htmlBytes)
    return reject("FILE_TOO_LARGE", "ファイルは5MB以下にしてください");
  if (!/\.html?$/i.test(name))
    return reject(
      "FILE_NOT_HTML",
      "HTMLファイルではありません。拡張子が .html か .htm のファイルを選んでください",
    );
  return null;
}

export function parseHtmlFile(name: string, bytes: Uint8Array): HtmlFileResult {
  const invalid = checkHtmlFile(name, bytes.byteLength);
  if (invalid) return invalid;
  let html: string;
  try {
    html = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return reject(
      "FILE_NOT_HTML",
      "HTMLファイルとして読み取れません。文字コードがUTF-8か確認してください",
    );
  }
  if (!scanHtml(html).hasTag)
    return reject(
      "FILE_NOT_HTML",
      "HTMLファイルではありません。HTMLのタグが見つかりません",
    );
  return { ok: true, html };
}

// タイトルでよく使うものに限る。それ以外の名前はそのまま残す
const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  copy: "©",
  reg: "®",
  trade: "™",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  middot: "·",
  bull: "•",
  times: "×",
  yen: "¥",
  hearts: "♥",
};
function decodeEntities(text: string) {
  return text.replace(
    /&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi,
    (all, hex, decimal, name) => {
      if (name) return Object.hasOwn(entities, name) ? entities[name] : all;
      const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
      const valid =
        code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : "\uFFFD";
    },
  );
}

// 引用符内の > ではタグを閉じない。閉じていない属性も再走査しない
function tagEnd(html: string, start: number) {
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (c === ">") return i;
    if (c === "<") return -1;
    if (c === '"' || c === "'") {
      i = html.indexOf(c, i + 1);
      if (i < 0) return -1;
    }
  }
  return -1;
}

const textElements = new Set([
  "title",
  "script",
  "style",
  "textarea",
  "iframe",
  "xmp",
  "noembed",
  "noframes",
]);
function scanHtml(html: string) {
  const result = { hasTag: false, title: "" };
  const tags = /<!--|<(!doctype\s+html|\/?[a-z][a-z0-9-]*)(?=[\s/>])/gi;
  let excluded = 0;
  for (;;) {
    const match = tags.exec(html);
    if (!match) return result;
    if (!match[1]) {
      const end = html.indexOf("-->", tags.lastIndex);
      if (end < 0) return result;
      tags.lastIndex = end + 3;
      continue;
    }
    const end = tagEnd(html, tags.lastIndex);
    if (end < 0) return result;
    tags.lastIndex = end + 1;
    const name = match[1].toLowerCase();
    if (name.startsWith("/")) {
      if (excluded && (name === "/svg" || name === "/template")) excluded--;
      continue;
    }
    result.hasTag = true;
    if (name === "svg" || name === "template") {
      if (html[end - 1] !== "/") excluded++;
      continue;
    }
    if (!textElements.has(name)) continue;
    // テキスト要素内は対応する終了タグまで、コメントや属性として解釈しない
    const close = new RegExp(`</${name}(?=[\\s/>])`, "gi");
    close.lastIndex = tags.lastIndex;
    const closing = close.exec(html);
    if (!closing) return result;
    const closeEnd = tagEnd(html, close.lastIndex);
    if (closeEnd < 0) return result;
    if (name === "title" && !excluded) {
      result.title = html.slice(tags.lastIndex, closing.index);
      return result;
    }
    tags.lastIndex = closeEnd + 1;
  }
}

function normalizeTitle(text: string) {
  const collapsed = trimText(text.replaceAll("\0", "\uFFFD")).replace(
    /\s+/g,
    " ",
  );
  let result = "";
  let length = 0;
  for (const character of collapsed) {
    if (++length > LIMITS.titleChars) break;
    result += character;
  }
  return trimText(result);
}

/** タイトルの初期値。候補がなければ空文字を返す */
export function suggestTitle(html: string, fileName: string) {
  return (
    normalizeTitle(decodeEntities(scanHtml(html).title)) ||
    normalizeTitle(fileName)
  );
}
