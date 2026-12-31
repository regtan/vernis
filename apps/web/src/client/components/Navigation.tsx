import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { sessionQuery, useLogout } from "../auth/session";

const item =
  "inline-flex min-h-11 items-center font-semibold hover:text-lacquer aria-[current=page]:text-lacquer aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8";

export function Navigation() {
  const { data: session } = useQuery(sessionQuery);

  // 取得中や取得の失敗では、誤った状態を見せない
  if (session === undefined) return null;
  if (!session)
    return (
      <nav aria-label="アカウント" className="ml-auto">
        <Link to="/login" className={item}>
          ログイン
        </Link>
      </nav>
    );
  return <AccountMenu />;
}

const row = `${item} w-full px-4 hover:bg-surface`;

function AccountMenu() {
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    }
    // Drop内の操作は親のdocumentに届かないため、iframeへの移動も拾う。
    const close = () => setOpen(false);
    window.addEventListener("blur", close);
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside, true);
    document.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("blur", close);
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside, true);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  return (
    <>
      <div ref={root} className="relative ml-auto">
        <button
          ref={toggle}
          type="button"
          aria-label="メニュー"
          aria-expanded={open}
          aria-controls={id}
          className="-mr-2.5 grid size-11 cursor-pointer place-items-center hover:text-lacquer"
          onClick={() => setOpen(!open)}
        >
          <svg
            aria-hidden="true"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path
              d={open ? "M5 5l14 14M19 5L5 19" : "M3 5h18M3 12h18M3 19h18"}
            />
          </svg>
        </button>
        <nav
          id={id}
          hidden={!open}
          aria-label="メニュー"
          className="absolute top-full right-0 z-20 mt-1 w-48 rounded-lg border border-line bg-white py-1 shadow-md"
        >
          <Link
            lang="en"
            to="/works"
            className={row}
            onClick={() => setOpen(false)}
          >
            Drops
          </Link>
          <Link
            to="/invitations"
            className={row}
            onClick={() => setOpen(false)}
          >
            招待
          </Link>
          <Link to="/settings" className={row} onClick={() => setOpen(false)}>
            設定
          </Link>
          <hr className="my-1 border-line" />
          <button
            type="button"
            className={`${row} cursor-pointer disabled:cursor-not-allowed disabled:opacity-60`}
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            ログアウト
          </button>
        </nav>
      </div>
      {logout.isError && (
        <p role="alert" className="w-full text-danger">
          ログアウトできませんでした。もう一度お試しください。
        </p>
      )}
    </>
  );
}
