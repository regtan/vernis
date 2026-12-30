import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { sessionQuery } from "../auth/session";
import { linkClass } from "./Page";

/** 未確認の投稿者に、保護する画面の上部で確認を促す */
export function VerificationNotice() {
  const { data: session } = useQuery(sessionQuery);
  const pathname = useLocation({ select: (location) => location.pathname });
  // 設定画面には、再送のボタンが付いた案内がある
  if (!session || session.user.emailVerified || pathname === "/settings")
    return null;
  return (
    <aside
      aria-label="メールアドレスの確認"
      className="mb-6 rounded-md border border-line bg-surface px-4 py-3 leading-relaxed"
    >
      メールアドレスの確認が済んでいません。済むまでは、パスワードを忘れても再設定できません。{" "}
      <Link to="/settings" className={linkClass}>
        設定を開く
      </Link>
    </aside>
  );
}
