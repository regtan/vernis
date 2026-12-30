import { expect, test, vi } from "vitest";
import { InvalidInvitation, signup } from "../services/signup";

test("無効な招待では、重複の照会も利用者の作成もしない", async () => {
  const first = vi.fn(async () => null);
  const prepare = vi.fn((_: string) => ({ bind: () => ({ first }) }));
  const signUpEmail = vi.fn();
  await expect(
    signup(
      { prepare } as unknown as D1Database,
      { signUpEmail } as never,
      {
        invitationCode: "invalid",
        username: "taken",
        email: "taken@example.com",
        password: "password",
        displayName: "名前",
      },
      new Headers(),
    ),
  ).rejects.toBeInstanceOf(InvalidInvitation);
  expect(prepare).toHaveBeenCalledOnce();
  expect(prepare.mock.calls[0][0]).toContain("FROM invitation");
  expect(signUpEmail).not.toHaveBeenCalled();
});
