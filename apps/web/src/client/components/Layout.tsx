import { Link, Outlet, useLocation } from "@tanstack/react-router";
import { createContext, useEffect, useRef, useState } from "react";
import { LegalLinks } from "./LegalLinks";
import { Navigation } from "./Navigation";

export const HeaderSlot = createContext<HTMLDivElement | null>(null);

export function Layout() {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const main = useRef<HTMLElement>(null);
  const pathname = useLocation({ select: (location) => location.pathname });
  const previous = useRef(pathname);
  useEffect(() => {
    // 画面が変わったことを、支援技術とキーボードの利用者にも伝える
    if (previous.current !== pathname) main.current?.focus();
    previous.current = pathname;
  }, [pathname]);
  return (
    <div className="group/layout flex min-h-dvh flex-col has-[.shared-viewer]:h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:bg-white focus:p-3"
      >
        本文へ移動
      </a>
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-6xl group-has-[.shared-viewer]/layout:max-w-none group-has-[.shared-viewer]/layout:gap-x-2 max-sm:group-has-[.shared-viewer]/layout:px-3 sm:group-has-[.shared-viewer]/layout:gap-x-4 flex-wrap items-center gap-x-6 px-4 py-1">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center text-xl font-bold tracking-tight text-lacquer"
          >
            Vernis
          </Link>
          <div ref={setSlot} className="empty:hidden min-w-0 flex-1" />
          <Navigation />
        </div>
      </header>
      <main
        id="main"
        ref={main}
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl grow px-4 py-8 has-[.shared-viewer]:flex has-[.shared-viewer]:min-h-0 has-[.shared-viewer]:max-w-none has-[.shared-viewer]:p-0"
      >
        <HeaderSlot.Provider value={slot}>
          <Outlet />
        </HeaderSlot.Provider>
      </main>
      <footer className="border-t border-line px-4 py-2 group-has-[.shared-viewer]/layout:hidden">
        <LegalLinks />
      </footer>
    </div>
  );
}
