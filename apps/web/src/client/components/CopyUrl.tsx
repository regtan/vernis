import { Button } from "./Button";
import { useCopyUrl } from "./use-copy-url";

/** 共有URLのコピー。できなければ、URLを選択した状態で見せる */
export function CopyUrl({
  url,
  title,
  showUrl = false,
}: {
  url: string;
  title: string;
  showUrl?: boolean;
}) {
  const { text, result, failed, copy } = useCopyUrl(url);
  return (
    <div className="space-y-2">
      {(showUrl || failed) && (
        <p>
          <code ref={text} className="font-mono break-all select-all">
            {url}
          </code>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant={showUrl ? "primary" : "secondary"}
          aria-label={`「${title}」のURLをコピーする`}
          onClick={() => void copy()}
        >
          URLをコピーする
        </Button>
        <span role="status">
          {result?.copied && `「${title}」のURLをコピーしました`}
          {failed &&
            "コピーできませんでした。選択されているURLを、手動でコピーしてください"}
        </span>
      </div>
    </div>
  );
}
