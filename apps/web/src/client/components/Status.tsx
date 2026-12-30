import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { errorMessage } from "../messages";
import { usePageTitle } from "../title";
import { Button, buttonClass } from "./Button";

export function Loading() {
  return (
    <p role="status" className="py-8 text-muted">
      読み込み中
    </p>
  );
}

export function Success({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="rounded-md border border-line bg-surface px-4 py-3 leading-relaxed"
    >
      {children}
    </p>
  );
}

export function ErrorNotice({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="space-y-3 rounded-md border border-danger px-4 py-3"
    >
      <p>{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          再試行
        </Button>
      )}
    </div>
  );
}

export function NotFound({
  title = "ページが見つかりません",
  description = "URLが間違っているか、ページがなくなった可能性があります。",
}: {
  title?: string;
  description?: string;
}) {
  usePageTitle(title);
  return (
    <div className="max-w-xl space-y-4 py-12">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p>{description}</p>
      <Link to="/" className={buttonClass("secondary")}>
        トップへ戻る
      </Link>
    </div>
  );
}
