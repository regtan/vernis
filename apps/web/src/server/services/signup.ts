import type { ErrorCode, SignupRequest } from "@vernis/shared";
import type { createAuth } from "../auth/config";
import { Conflict } from "../errors";
import {
  type Claim,
  claimInvitation,
  confirmClaim,
  isUsableCode,
  releaseClaim,
} from "./invitations";

export type SignUpAuth = Pick<
  ReturnType<typeof createAuth>["api"],
  "signUpEmail"
>;

export class InvalidInvitation extends Error {}

type Identity = Pick<SignupRequest, "username" | "email">;

/** 同じIDかメールアドレスを持つ利用者を探す */
async function findUsers(db: D1Database, { username, email }: Identity) {
  const { results } = await db
    .prepare(
      "SELECT id, username, email FROM user WHERE username = ? OR email = ?",
    )
    .bind(username, email)
    .all<{ id: string } & Identity>();
  const taken: Extract<ErrorCode, "USERNAME_TAKEN" | "EMAIL_TAKEN"> | null =
    results.some((user) => user.username === username)
      ? "USERNAME_TAKEN"
      : results.length > 0
        ? "EMAIL_TAKEN"
        : null;
  return {
    taken,
    self: results.find(
      (user) => user.username === username && user.email === email,
    ),
  };
}

/** 作成に失敗したとき、自分の利用者が残っていなければ招待コードを戻す */
async function recover(db: D1Database, claim: Claim, identity: Identity) {
  const { taken, self } = await findUsers(db, identity);
  if (self) return;
  await releaseClaim(db, claim);
  if (taken) throw new Conflict(taken);
}

/** 登録し、セッションCookieを含むヘッダーを返す */
export async function signup(
  db: D1Database,
  auth: SignUpAuth,
  input: SignupRequest,
  headers: Headers,
) {
  if (!(await isUsableCode(db, input.invitationCode)))
    throw new InvalidInvitation();
  const identity = {
    username: input.username,
    email: input.email.toLowerCase(),
  };
  const { taken } = await findUsers(db, identity);
  if (taken) throw new Conflict(taken);
  // 同時に登録されても1人だけが進めるよう、利用者を作る前に使用済みにする
  const claim = await claimInvitation(db, input.invitationCode);
  if (!claim) throw new InvalidInvitation();

  let created: { id: string; headers: Headers };
  try {
    const response = await auth.signUpEmail({
      body: {
        ...identity,
        password: input.password,
        name: input.displayName,
        callbackURL: "/settings?verified=1",
      },
      headers,
      asResponse: true,
    });
    if (!response.ok) throw new Error("利用者を作成できませんでした");
    const { user } = await response.json<{ user: { id: string } }>();
    created = { id: user.id, headers: response.headers };
  } catch (error) {
    await recover(db, claim, identity);
    throw error;
  }
  // 応答だけでは架空の利用者と区別できないため、D1の行で確かめる
  const { self } = await findUsers(db, identity);
  if (self?.id !== created.id || !(await confirmClaim(db, claim, created.id)))
    throw new Error("利用者と招待コードを記録できませんでした");
  return created.headers;
}
