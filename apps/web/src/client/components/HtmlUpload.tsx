import {
  checkHtmlFile,
  LIMITS,
  parseHtmlFile,
  suggestTitle,
} from "@vernis/shared";
import { useId, useRef, useState } from "react";
import { z } from "zod";
import { formatBytes } from "../format";
import { buttonClass } from "./Button";

export interface SelectedHtml {
  file: File;
  title: string;
}
/** Formの検証に加える。ファイル本体はselectedから送る */
export const fileField = z.string().min(1, "HTMLファイルを選んでください");

async function readHtml(file: File): Promise<SelectedHtml | string> {
  const invalid = checkHtmlFile(file.name, file.size);
  if (invalid && !invalid.ok) return invalid.message;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return "ファイルを読み込めませんでした。もう一度選んでください";
  }
  const result = parseHtmlFile(file.name, bytes);
  if (!result.ok) return result.message;
  return {
    // 選んだ後に元のファイルが書き換わっても、確かめた内容を送る
    file: new File([bytes], file.name, { type: "text/html" }),
    title: suggestTitle(result.html, file.name),
  };
}

export function HtmlUpload({
  selected,
  onSelect,
  disabled,
  error,
}: {
  selected: SelectedHtml | null;
  onSelect: (selected: SelectedHtml | null) => void;
  disabled: boolean;
  error?: string;
}) {
  const id = useId();
  const latest = useRef(0);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  async function select(files: FileList | null) {
    const file = files?.[0];
    if (disabled || !files || !file) return;
    const turn = ++latest.current;
    onSelect(null);
    setProblem(null);
    setReading(true);
    const result =
      files.length > 1
        ? "ファイルは1つだけ選んでください"
        : await readHtml(file);
    // 読んでいる間に別のファイルが選ばれたら、古い結果は使わない
    if (turn !== latest.current) return;
    setReading(false);
    if (typeof result === "string") setProblem(result);
    else onSelect(result);
  }

  // 選び直している間は、前の送信で断られた理由を見せない
  const message = problem ?? (reading ? undefined : error);
  return (
    <div className="space-y-3">
      <p id={`${id}-label`} className="font-semibold">
        HTMLファイル
      </p>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: ドロップは補助で、同じ操作を中のファイル選択でもできる */}
      <div
        className={`space-y-3 rounded-md border-2 border-dashed p-5 ${over ? "border-lacquer bg-surface" : "border-field"}`}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(!disabled);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          void select(event.dataTransfer.files);
        }}
      >
        <input
          id={id}
          type="file"
          accept=".html,.htm,text/html"
          className="peer sr-only"
          disabled={disabled}
          aria-labelledby={`${id}-label ${id}-button`}
          aria-describedby={`${id}-status${message ? ` ${id}-error` : ""}`}
          aria-invalid={message ? true : undefined}
          onChange={(event) => {
            void select(event.target.files);
            // 同じファイルを直して選び直しても、変更として届くようにする
            event.target.value = "";
          }}
        />
        <input type="hidden" name="file" value={selected?.file.name ?? ""} />
        <label
          id={`${id}-button`}
          htmlFor={id}
          className={`${buttonClass("secondary")} cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lacquer peer-disabled:cursor-not-allowed peer-disabled:opacity-60`}
        >
          ファイルを選ぶ
        </label>
        <p className="text-sm text-muted">
          ここにファイルをドラッグしても選べます。拡張子が .html か .htm、
          {LIMITS.htmlBytes / 1024 / 1024}MBまでのファイルに対応しています。
        </p>
        <p id={`${id}-status`} role="status" className="break-all">
          {reading && "読み込み中"}
          {selected &&
            `選択中: ${selected.file.name}（${formatBytes(selected.file.size)}）`}
        </p>
      </div>
      {message && (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {message}
        </p>
      )}
      <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
        <li>
          URLを知っている人は、誰でもDropを見られます。個人情報やパスワードなどの機密情報を載せないでください。
        </li>
        <li>
          localStorageやCookieを使うHTMLは、正しく動かない場合があります。
        </li>
      </ul>
    </div>
  );
}
