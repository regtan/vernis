import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { passwordSchema } from "@vernis/shared";
import { useState } from "react";
import { z } from "zod";
import { AuthFailure, authPost } from "../api";
import { forgetSession } from "../auth/session";
import { buttonClass } from "../components/Button";
import { Field } from "../components/Field";
import { Form } from "../components/Form";
import { NarrowPage } from "../components/Page";
import { Success } from "../components/Status";

const schema = z.object({ newPassword: passwordSchema });

export function ResetPassword() {
  const client = useQueryClient();
  const hash = useLocation({ select: (location) => location.hash });
  const token = new URLSearchParams(hash).get("token");
  const [result, setResult] = useState<"done" | "invalid" | null>(null);

  if (result === "done")
    return (
      <NarrowPage title="新しいパスワードの設定">
        <Success>
          パスワードを変更しました。すべての端末からログアウトしたため、新しいパスワードでログインしてください。
        </Success>
        <Link to="/login" className={buttonClass()}>
          ログインする
        </Link>
      </NarrowPage>
    );
  if (!token || result === "invalid")
    return (
      <NarrowPage title="新しいパスワードの設定">
        <p role="alert" className="leading-relaxed">
          このリンクは使えません。使用済みか、有効期限が切れています。パスワードは変わっていません。
        </p>
        <Link to="/forgot-password" className={buttonClass()}>
          もう一度申請する
        </Link>
      </NarrowPage>
    );
  return (
    <NarrowPage title="新しいパスワードの設定">
      <Form
        schema={schema}
        submit={async ({ newPassword }) => {
          try {
            await authPost("/reset-password", { token, newPassword });
          } catch (error) {
            if (!(error instanceof AuthFailure)) throw error;
            setResult("invalid");
            return;
          }
          await forgetSession(client);
          setResult("done");
        }}
        submitLabel="変更する"
        pendingLabel="変更しています"
      >
        {(errors) => (
          <Field
            label="新しいパスワード"
            name="newPassword"
            type="password"
            hint="8〜128文字"
            autoComplete="new-password"
            error={errors.newPassword}
          />
        )}
      </Form>
    </NarrowPage>
  );
}
