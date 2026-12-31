import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { sessionQuery, useLogout } from "../auth/session";

const item =
  "inline-flex min-h-11 items-center font-semibold hover:text-lacquer aria-[current=page]:text-lacquer aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8";

export function Navigation() {
  const { data: session } = useQuery(sessionQuery);
  const logout = useLogout();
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
  return (
    <>
      <nav
        aria-label="メニュー"
        className="ml-auto flex flex-wrap items-center gap-x-5"
      >
        <Link lang="en" to="/works" className={item}>
          Drops
        </Link>
        <Link to="/invitations" className={item}>
          招待
        </Link>
        <Link to="/settings" className={item}>
          設定
        </Link>
        <button
          type="button"
          className={`${item} cursor-pointer disabled:cursor-not-allowed disabled:opacity-60`}
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
        >
          ログアウト
        </button>
      </nav>
      {logout.isError && (
        <p role="alert" className="w-full text-danger">
          ログアウトできませんでした。もう一度お試しください。
        </p>
      )}
    </>
  );
}
