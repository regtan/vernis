import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter, useSearch } from "@tanstack/react-router";
import { z } from "zod";
import { authPost } from "../api";
import { refreshSession, safeNext } from "../auth/session";
import { Field } from "../components/Field";
import { Form } from "../components/Form";
import { linkClass, NarrowPage } from "../components/Page";

const schema = z.object({
  username: z.string().trim().min(1, "IDを入力してください"),
  password: z.string().min(1, "パスワードを入力してください"),
});

export function Login() {
  const client = useQueryClient();
  const router = useRouter();
  const { next } = useSearch({ from: "/guest/login" });
  return (
    <NarrowPage title="ログイン">
      <Form
        schema={schema}
        submit={(body) => authPost("/sign-in/username", body)}
        onSuccess={async () => {
          await refreshSession(client);
          router.history.replace(safeNext(next));
        }}
        submitLabel="ログイン"
        pendingLabel="ログインしています"
      >
        {(errors) => (
          <>
            <Field
              label="ID"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              error={errors.username}
            />
            <Field
              label="パスワード"
              name="password"
              type="password"
              autoComplete="current-password"
              error={errors.password}
            />
          </>
        )}
      </Form>
      <p>
        <Link to="/forgot-password" className={linkClass}>
          パスワードを忘れた方
        </Link>
      </p>
      <p>
        招待コードをお持ちの方は{" "}
        <Link to="/signup" className={linkClass}>
          アカウント登録
        </Link>
      </p>
    </NarrowPage>
  );
}
