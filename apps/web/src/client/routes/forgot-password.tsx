import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { authPost } from "../api";
import { Field } from "../components/Field";
import { Form } from "../components/Form";
import { linkClass, NarrowPage } from "../components/Page";
import { Success } from "../components/Status";

export const emailField = z
  .string()
  .trim()
  .pipe(z.email("メールアドレスを正しく入力してください"));
const schema = z.object({ email: emailField });

export function ForgotPassword() {
  const [requested, setRequested] = useState(false);
  return (
    <NarrowPage title="パスワードの再設定">
      <p className="leading-relaxed">
        登録したメールアドレスに、再設定用のリンクを送ります。リンクが届くのは、確認が済んでいるメールアドレスだけです。
      </p>
      {requested && (
        <Success>
          申請を受け付けました。届いたリンクは1時間使えます。届かない場合は、アドレスの誤りと迷惑メールを確認してください。
        </Success>
      )}
      <Form
        schema={schema}
        submit={(body) => {
          setRequested(false);
          return authPost("/request-password-reset", body);
        }}
        onSuccess={() => setRequested(true)}
        submitLabel="リンクを送る"
        pendingLabel="送信しています"
      >
        {(errors) => (
          <Field
            label="メールアドレス"
            name="email"
            type="email"
            autoComplete="email"
            error={errors.email}
          />
        )}
      </Form>
      <p>
        <Link to="/login" className={linkClass}>
          ログインへ戻る
        </Link>
      </p>
    </NarrowPage>
  );
}
