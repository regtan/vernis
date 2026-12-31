import { WORK_SANDBOX } from "@vernis/shared";
import { useState } from "react";

/** 作品を隔離して表示する。版ごとにkeyを変え、前の版の読み込み結果を持ち越さない */
export function WorkFrame({ url, title }: { url: string; title: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="relative min-h-64 flex-1">
      <iframe
        src={url}
        title={title}
        sandbox={WORK_SANDBOX}
        referrerPolicy="no-referrer"
        className="absolute inset-0 size-full border-0 bg-white"
        onLoad={() => setLoaded(true)}
      />
      <p
        role="status"
        className="pointer-events-none absolute top-2 left-2 bg-white text-sm text-muted"
      >
        {!loaded && "Dropを読み込んでいます"}
      </p>
    </div>
  );
}
