import { useCallback, useEffect, useRef } from "react";
import { sharedUrl } from "../shared";
import { useCopyUrl } from "./use-copy-url";

const label = "URLをコピーして共有する";

export function ShareButton({ shareId }: { shareId: string }) {
  const url = sharedUrl(shareId);
  const button = useRef<HTMLButtonElement>(null);
  const { text, result, failed, copy, setResult } = useCopyUrl(url);

  const close = useCallback(() => {
    setResult(null);
    button.current?.focus();
  }, [setResult]);

  useEffect(() => {
    if (result?.copied) {
      const timer = window.setTimeout(() => setResult(null), 2000);
      return () => window.clearTimeout(timer);
    }
    if (failed) {
      const handleEscape = (event: KeyboardEvent) => {
        if (event.key === "Escape") close();
      };
      document.addEventListener("keydown", handleEscape);
      return () => document.removeEventListener("keydown", handleEscape);
    }
  }, [result, failed, setResult, close]);

  return (
    <div className="absolute right-0 bottom-full mb-3">
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        onClick={() => void copy()}
        className="grid size-14 cursor-pointer place-items-center rounded-full border border-lacquer bg-white text-lacquer shadow-lg hover:bg-surface focus-visible:ring-4 focus-visible:ring-white focus-visible:outline-offset-4"
      >
        <svg
          aria-hidden="true"
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {result?.copied ? (
            <path d="m4 12 5 5L20 6" />
          ) : (
            <>
              <circle cx="5" cy="12" r="3" />
              <circle cx="18" cy="5" r="3" />
              <circle cx="18" cy="19" r="3" />
              <path d="M7.65 10.58 15.35 6.42M7.65 13.42l7.7 4.16" />
            </>
          )}
        </svg>
      </button>
      <div className="absolute right-full bottom-0 mr-3 w-max max-w-[min(20rem,calc(100vw-6.25rem-env(safe-area-inset-right)))] rounded-md bg-white text-sm text-ink shadow-lg">
        <div role="status">
          {result?.copied && (
            <p className="rounded-md border border-line px-3 py-2">
              URLをコピーしました
            </p>
          )}
          {failed && (
            <p className="p-3">
              コピーできませんでした。URLを選んでコピーしてください
            </p>
          )}
        </div>
        {failed && (
          <div className="px-3 pb-2">
            <code ref={text} className="block break-all select-all">
              {url}
            </code>
            <button
              type="button"
              onClick={close}
              className="mt-2 cursor-pointer py-1 text-lacquer underline"
            >
              閉じる
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
