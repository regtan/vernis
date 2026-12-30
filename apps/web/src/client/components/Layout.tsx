import { Link, Outlet, useLocation } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import { Navigation } from "./Navigation";

export function Layout() {
  const main = useRef<HTMLElement>(null);
  const pathname = useLocation({ select: (location) => location.pathname });
  const previous = useRef(pathname);
  useEffect(() => {
    // 画面が変わったことを、支援技術とキーボードの利用者にも伝える
    if (previous.current !== pathname) main.current?.focus();
    previous.current = pathname;
  }, [pathname]);
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:bg-white focus:p-3"
      >
        本文へ移動
      </a>
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 px-4 py-1">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center text-xl font-bold tracking-tight text-lacquer"
          >
            Vernis
          </Link>
          <Navigation />
        </div>
      </header>
      <main
        id="main"
        ref={main}
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl grow px-4 py-8"
      >
        <Outlet />
      </main>
    </div>
  );
}

/** 作品と反応のように、主と副を並べる。狭い画面では縦に積む */
export function SplitLayout({
  children,
  aside,
}: {
  children: ReactNode;
  aside: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0">{children}</div>
      <div className="min-w-0">{aside}</div>
    </div>
  );
}
