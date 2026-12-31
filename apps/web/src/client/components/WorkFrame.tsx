import { WORK_SANDBOX } from "@vernis/shared";
import { useState } from "react";

/** 作品を隔離して表示する。版ごとにkeyを変え、前の版の読み込み結果を持ち越さない */
export function WorkFrame({ url, title }: { url: string; title: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="space-y-2">
      <iframe
        src={url}
        title={title}
        sandbox={WORK_SANDBOX}
        referrerPolicy="no-referrer"
        className="block h-[75vh] min-h-96 w-full rounded-md border border-line bg-white"
        onLoad={() => setLoaded(true)}
      />
      <p role="status" className="min-h-6 text-sm text-muted">
        {!loaded && "Dropを読み込んでいます"}
      </p>
    </div>
  );
}
