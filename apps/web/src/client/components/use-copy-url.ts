import { useEffect, useRef, useState } from "react";

export function useCopyUrl(url: string) {
  const text = useRef<HTMLElement>(null);
  const [result, setResult] = useState<{ copied: boolean } | null>(null);
  const failed = result?.copied === false;
  useEffect(() => {
    if (result?.copied === false && text.current)
      window.getSelection()?.selectAllChildren(text.current);
  }, [result]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setResult({ copied: true });
    } catch {
      setResult({ copied: false });
    }
  };
  return { text, result, failed, copy, setResult };
}
