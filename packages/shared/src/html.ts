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
  if (!/<(?:!doctype\s+html|[a-z][a-z0-9-]*(?:[\s/][^<>]*)?)>/i.test(html))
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
      if (name) return entities[name] ?? all;
      const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
      const valid =
        code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : "\uFFFD";
    },
  );
}

/**
 * 文書の最初のtitle要素の中身を返す。
 * コメント、スクリプト、SVGの中は飛ばす。後戻りしないため、長い入力でも時間は長さに比例する
 */
function findTitle(html: string) {
  const open =
    /<!--|<(title|script|style|svg|template|textarea)(?=[\s/>])[^<>]*>/gi;
  for (;;) {
    const match = open.exec(html);
    if (!match) return "";
    const name = match[1]?.toLowerCase();
    const close = name ? new RegExp(`</${name}(?=[\\s/>])`, "gi") : /-->/g;
    close.lastIndex = open.lastIndex;
    const end = close.exec(html);
    if (!end) return "";
    if (name === "title") return html.slice(open.lastIndex, end.index);
    open.lastIndex = close.lastIndex;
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
    normalizeTitle(decodeEntities(findTitle(html))) || normalizeTitle(fileName)
  );
}
