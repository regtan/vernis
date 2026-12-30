import { HTTPException } from "hono/http-exception";

const HEADER_LIMIT = 8_192;
const PART_LIMIT = 10;
const CR = 13;

interface Part {
  name: string;
  fileName?: string;
  bytes: Uint8Array;
}
type PartHeader = Omit<Part, "bytes">;

const malformed = () => new HTTPException(400);

function concat(chunks: Uint8Array[]) {
  const size = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

/** CRで始まる区切りを探す。末尾が区切りの途中なら、その位置をpartialで返す */
function findDelimiter(data: Uint8Array, delimiter: Uint8Array) {
  for (
    let start = data.indexOf(CR);
    start !== -1;
    start = data.indexOf(CR, start + 1)
  ) {
    let length = 1;
    while (
      length < delimiter.length &&
      start + length < data.length &&
      data[start + length] === delimiter[length]
    )
      length++;
    if (length === delimiter.length) return { found: true, index: start };
    if (start + length === data.length) return { found: false, index: start };
  }
  return { found: false, index: data.length };
}

function parseHeader(data: Uint8Array): PartHeader {
  const line = new TextDecoder()
    .decode(data)
    .split("\r\n")
    .find((value) => /^content-disposition:\s*form-data/i.test(value));
  const name = line?.match(/;\s*name="([^"]*)"/i)?.[1];
  if (!line || name === undefined) throw malformed();
  // ブラウザーは、名前の中の引用符と改行だけをこの形に置き換える
  const fileName = line
    .match(/;\s*filename="([^"]*)"/i)?.[1]
    .replace(/%(22|0D|0A)/gi, (value) => decodeURIComponent(value));
  return { name, fileName };
}

/**
 * multipart/form-dataを読みながら、項目ごとの上限を確かめる。
 * onBytesは項目の累計を受け取り、例外を出すと残りを読まずに終える。
 */
export async function readMultipart(
  request: Request,
  onBytes: (part: PartHeader, size: number) => void,
): Promise<Part[]> {
  const boundary = request.headers
    .get("Content-Type")
    ?.match(/^multipart\/form-data;.*boundary=(?:"([^"]+)"|([^\s;]+))/i);
  if (!boundary || !request.body) throw malformed();
  const encoder = new TextEncoder();
  const delimiter = encoder.encode(`\r\n--${boundary[1] ?? boundary[2]}`);
  const reader: ReadableStreamDefaultReader<Uint8Array> =
    request.body.getReader();

  const parts: Part[] = [];
  // 最初の区切りの前には改行がないため、補ってから探す
  let data = encoder.encode("\r\n");
  const pull = async () => {
    const { done, value } = await reader.read();
    if (done) throw malformed();
    data = concat([data, value]);
  };

  async function readUntilDelimiter(consume: (chunk: Uint8Array) => void) {
    for (;;) {
      const { found, index } = findDelimiter(data, delimiter);
      if (index > 0) consume(data.slice(0, index));
      data = data.subarray(found ? index + delimiter.length : index);
      if (found) return;
      await pull();
    }
  }
  async function readHeader() {
    for (;;) {
      const text = String.fromCharCode(...data.subarray(0, HEADER_LIMIT));
      const end = text.indexOf("\r\n\r\n");
      if (end !== -1) {
        const header = parseHeader(data.subarray(0, end));
        // 本文が空でも区切りを見つけられるよう、直前の改行は残さない
        data = data.subarray(end + 4);
        return header;
      }
      if (data.length >= HEADER_LIMIT) throw malformed();
      await pull();
    }
  }

  try {
    await readUntilDelimiter(() => {
      throw malformed();
    });
    for (;;) {
      while (data.length < 2) await pull();
      if (data[0] === 0x2d && data[1] === 0x2d) return parts;
      if (parts.length >= PART_LIMIT) throw malformed();
      const header = await readHeader();
      if (
        (header.name === "file" || header.name === "title") &&
        parts.some((part) => part.name === header.name)
      )
        throw malformed();
      const chunks: Uint8Array[] = [];
      let size = 0;
      await readUntilDelimiter((chunk) => {
        size += chunk.length;
        onBytes(header, size);
        chunks.push(chunk);
      });
      parts.push({ ...header, bytes: concat(chunks) });
    }
  } catch (error) {
    // 残りは使わないため、届くのを待たない
    reader.cancel().catch(() => {});
    throw error;
  }
}
