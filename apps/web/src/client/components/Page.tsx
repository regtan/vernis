import type { ReactNode } from "react";
import { usePageTitle } from "../title";

/** 入力が中心の、幅の狭い画面 */
export function NarrowPage({
  title,
  titleLang,
  children,
}: {
  title: string;
  titleLang?: string;
  children: ReactNode;
}) {
  usePageTitle(title);
  return (
    <div className="mx-auto max-w-md space-y-6 py-4 sm:py-8">
      <h1 lang={titleLang} className="text-2xl font-bold">
        {title}
      </h1>
      {children}
    </div>
  );
}

export const linkClass =
  "font-semibold text-lacquer underline underline-offset-4 hover:text-lacquer-deep";
