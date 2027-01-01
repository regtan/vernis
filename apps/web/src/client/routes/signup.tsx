import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { signupRequestSchema } from "@vernis/shared";
import { ApiFailure, requestVoid } from "../api";
import { refreshSession } from "../auth/session";
import { Field } from "../components/Field";
import { Form } from "../components/Form";
import { legalLinkClass } from "../components/LegalLinks";
import { linkClass, NarrowPage } from "../components/Page";
import { errorMessage, fieldErrors } from "../messages";

const fieldOf: Partial<Record<string, string>> = {
  INVITATION_INVALID: "invitationCode",
  USERNAME_TAKEN: "username",
  EMAIL_TAKEN: "email",
};
function signupErrors(error: unknown) {
  const field = error instanceof ApiFailure && fieldOf[error.code];
  return field ? { [field]: errorMessage(error) } : fieldErrors(error);
}

export function Signup() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return (
    <NarrowPage title="アカウント登録">
      <Form
        schema={signupRequestSchema}
        submit={(body) =>
          requestVoid("/api/v1/signup", { method: "POST", body }, 201)
        }
        onSuccess={async () => {
          await refreshSession(client);
          await navigate({ to: "/works" });
        }}
        toFieldErrors={signupErrors}
        submitLabel="登録する"
        pendingLabel="登録しています"
      >
        {(errors) => (
          <>
            <Field
              label="招待コード"
              name="invitationCode"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              error={errors.invitationCode}
            />
            <Field
              label="ID"
              name="username"
              hint="ログインに使います。半角英数字、ハイフン、下線の3〜30文字"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              error={errors.username}
            />
            <Field
              label="パスワード"
              name="password"
              type="password"
              hint="8〜128文字"
              autoComplete="new-password"
              error={errors.password}
            />
            <Field
              label="表示名"
              name="displayName"
              hint="Dropやコメントに表示します。30文字まで"
              autoComplete="nickname"
              error={errors.displayName}
            />
            <Field
              label="メールアドレス"
              name="email"
              type="email"
              hint="パスワードの再設定に使います。ほかの人には表示しません"
              autoComplete="email"
              error={errors.email}
            />
            <p className="text-sm text-muted">
              登録すると、
              <a
                className={legalLinkClass}
                href="/terms"
                target="_blank"
                rel="noopener"
              >
                利用規約
              </a>
              と
              <a
                className={legalLinkClass}
                href="/privacy"
                target="_blank"
                rel="noopener"
              >
                プライバシーポリシー
              </a>
              に同意したことになります。
            </p>
          </>
        )}
      </Form>
      <p>
        登録済みの方は{" "}
        <Link to="/login" className={linkClass}>
          ログイン
        </Link>
      </p>
    </NarrowPage>
  );
}
