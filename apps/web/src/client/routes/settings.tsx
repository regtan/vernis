import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { passwordSchema } from "@vernis/shared";
import { useState } from "react";
import { z } from "zod";
import { AuthFailure, authPost } from "../api";
import { refreshSession, sessionQuery } from "../auth/session";
import {
  passwordErrors,
  requestEmailChange,
  sendVerification,
} from "../auth/verification";
import { Button } from "../components/Button";
import { Field } from "../components/Field";
import { Form } from "../components/Form";
import { NarrowPage } from "../components/Page";
import { ErrorNotice, Success } from "../components/Status";
import { emailField } from "./forgot-password";

const passwordForm = z.object({
  currentPassword: z.string().min(1, "現在のパスワードを入力してください"),
  newPassword: passwordSchema,
});

export function Settings() {
  const { verified } = useSearch({ from: "/protected/settings" });
  // 別の画面や端末で確認が済んでいることがあるため、開くたびに取得する
  const { data: session } = useQuery({
    ...sessionQuery,
    refetchOnMount: "always",
  });
  if (!session) return null;
  const { email, emailVerified } = session.user;
  return (
    <NarrowPage title="設定">
      {verified === "verified" && emailVerified && (
        <Success>メールアドレスを確認しました。</Success>
      )}
      {verified === "failed" && (
        <p
          role="alert"
          className="rounded-md border border-danger px-4 py-3 leading-relaxed"
        >
          確認できませんでした。リンクが間違っているか、有効期限が切れています。
          {emailVerified
            ? "メールアドレスを変更する場合は、もう一度申請してください。"
            : "確認メールをもう一度送ってください。"}
        </p>
      )}
      <EmailSection email={email} emailVerified={emailVerified} />
      <PasswordSection />
    </NarrowPage>
  );
}

function EmailSection({
  email,
  emailVerified,
}: {
  email: string;
  emailVerified: boolean;
}) {
  const client = useQueryClient();
  const [requestedEmail, setRequestedEmail] = useState<string | null>(null);
  const resend = useMutation({
    mutationFn: async () => {
      try {
        await sendVerification(email);
      } catch (error) {
        // 別の画面で確認が済んだ場合は、最新の状態を見せる
        if (!(error instanceof AuthFailure)) throw error;
        await refreshSession(client);
      }
    },
  });
  const schema = z.object({
    currentPassword: passwordForm.shape.currentPassword,
    newEmail: emailField.refine(
      (value) => value.toLowerCase() !== email,
      "現在と同じメールアドレスです",
    ),
  });
  return (
    <section
      aria-labelledby="email"
      className="space-y-5 border-t border-line pt-6"
    >
      <h2 id="email" className="text-xl font-bold">
        メールアドレス
      </h2>
      <p className="break-all">
        <span>{email}</span>
        <span className="ml-3 text-sm text-muted">
          {emailVerified ? "確認済み" : "未確認"}
        </span>
      </p>
      {!emailVerified && (
        <div className="space-y-3">
          <p className="leading-relaxed">
            届いた確認メールのリンクを開いてください。確認が済むまでは、パスワードを忘れても再設定できません。
          </p>
          {resend.isSuccess && (
            <Success>
              確認メールを送りました。届いたリンクは1時間使えます。
            </Success>
          )}
          {resend.isError && <ErrorNotice error={resend.error} />}
          <Button
            variant="secondary"
            disabled={resend.isPending}
            onClick={() => resend.mutate()}
          >
            {resend.isPending ? "送信しています" : "確認メールを再送する"}
          </Button>
        </div>
      )}
      {requestedEmail && requestedEmail !== email && (
        <Success>
          {requestedEmail}{" "}
          に確認メールを送信できる場合は、メールが届きます。リンクを開くまで現在のアドレスは変わりません。届かない場合は、下の欄にアドレスを再入力して「メールアドレスを変更する」を押してください。
        </Success>
      )}
      <Form
        schema={schema}
        submit={async ({ newEmail, currentPassword }) => {
          await requestEmailChange(newEmail, currentPassword);
          setRequestedEmail(newEmail.toLowerCase());
        }}
        toFieldErrors={passwordErrors}
        onSuccess={(form) => {
          const password = form.elements.namedItem("currentPassword");
          if (password instanceof HTMLInputElement) password.value = "";
        }}
        submitLabel="メールアドレスを変更する"
        pendingLabel="申請しています"
      >
        {(errors) => (
          <>
            <Field
              label="新しいメールアドレス"
              name="newEmail"
              type="email"
              autoComplete="email"
              error={errors.newEmail}
            />
            <Field
              label="現在のパスワード（メールアドレス変更用）"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              error={errors.currentPassword}
            />
          </>
        )}
      </Form>
    </section>
  );
}

function PasswordSection() {
  const [changed, setChanged] = useState(false);
  return (
    <section
      aria-labelledby="password"
      className="space-y-5 border-t border-line pt-6"
    >
      <h2 id="password" className="text-xl font-bold">
        パスワード
      </h2>
      {changed && (
        <Success>
          パスワードを変更しました。ほかの端末からログアウトしました。
        </Success>
      )}
      <Form
        schema={passwordForm}
        submit={(body) => {
          setChanged(false);
          return authPost("/change-password", body);
        }}
        onSuccess={(form) => {
          form.reset();
          setChanged(true);
        }}
        toFieldErrors={passwordErrors}
        submitLabel="パスワードを変更する"
        pendingLabel="変更しています"
      >
        {(errors) => (
          <>
            <Field
              label="現在のパスワード（パスワード変更用）"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              error={errors.currentPassword}
            />
            <Field
              label="新しいパスワード"
              name="newPassword"
              type="password"
              hint="8〜128文字"
              autoComplete="new-password"
              error={errors.newPassword}
            />
          </>
        )}
      </Form>
    </section>
  );
}
