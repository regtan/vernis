import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { Button } from "./Button";
import { ErrorNotice } from "./Status";

/** 取り返しのつかない操作の前に確認する。表示している間だけ描画する */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  pending: boolean;
  error?: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // DOMから外れる前に閉じると、開く前の位置にフォーカスが戻る。
    // useEffectの後始末は外れた後に動くため、間に合わない
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-md p-6 text-ink backdrop:bg-ink/50"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
    >
      <div className="space-y-5">
        <h2 id={id} className="text-lg font-bold">
          {title}
        </h2>
        <div className="leading-relaxed">{children}</div>
        {error ? <ErrorNotice error={error} /> : null}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            やめる
          </Button>
          <Button variant="danger" disabled={pending} onClick={onConfirm}>
            {pending ? "処理しています" : confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
