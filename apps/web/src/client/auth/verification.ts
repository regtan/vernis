import { AuthFailure, authPost } from "../api";
import { errorMessage } from "../messages";

/** 確認リンクを開いた後に戻る画面 */
const callbackURL = "/settings?verified=1";

export const sendVerification = (email: string) =>
  authPost("/send-verification-email", { email, callbackURL });
export const requestEmailChange = (newEmail: string, currentPassword: string) =>
  authPost("/change-email", { newEmail, currentPassword, callbackURL });

type LinkResult = "verified" | "failed";
interface LinkSearch {
  verified?: LinkResult;
}
/** 確認に失敗すると、戻り先にerrorが加わる */
export function parseLinkSearch(search: Record<string, unknown>): LinkSearch {
  if (search.verified === undefined) return {};
  return {
    verified:
      search.error !== undefined || search.verified === "failed"
        ? "failed"
        : "verified",
  };
}

export function passwordErrors(error: unknown): Record<string, string> {
  return error instanceof AuthFailure && error.code === "INVALID_PASSWORD"
    ? { currentPassword: errorMessage(error) }
    : {};
}
