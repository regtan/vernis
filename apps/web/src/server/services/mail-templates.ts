import type { MailPurpose } from "../logger";

const texts: Record<
  MailPurpose,
  { subject: string; lead: string; action: string; note: string }
> = {
  verify: {
    subject: "【Vernis】メールアドレスの確認",
    lead: "Vernisへの登録ありがとうございます。次のリンクを開いて、メールアドレスの確認を完了してください。",
    action: "メールアドレスを確認する",
    note: "心当たりがない場合は、このメールを破棄してください。",
  },
  change: {
    subject: "【Vernis】新しいメールアドレスの確認",
    lead: "Vernisのメールアドレスを、このアドレスに変更する申請を受け付けました。次のリンクを開くと、変更が完了します。",
    action: "このアドレスに変更する",
    note: "リンクを開くまで、変更前のアドレスのままです。心当たりがない場合は、このメールを破棄してください。",
  },
  reset: {
    subject: "【Vernis】パスワードの再設定",
    lead: "Vernisのパスワードを再設定する申請を受け付けました。次のリンクを開いて、新しいパスワードを設定してください。",
    action: "パスワードを再設定する",
    note: "心当たりがない場合は、このメールを破棄してください。パスワードは変わりません。",
  },
};
const expiry = "リンクの有効期限は1時間です。";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function mailContent(purpose: MailPurpose, url: string) {
  const { subject, lead, action, note } = texts[purpose];
  const href = escapeHtml(url);
  return {
    subject,
    text: `${lead}\n\n${url}\n\n${expiry}\n${note}\n\nVernis\n`,
    html: `<!doctype html>
<html lang="ja">
<body style="font-family:sans-serif;line-height:1.7;color:#1d1a1f">
<p>${lead}</p>
<p><a href="${href}">${action}</a></p>
<p>リンクを開けない場合は、次のURLをブラウザに貼り付けてください。<br>${href}</p>
<p>${expiry}<br>${note}</p>
<p>Vernis</p>
</body>
</html>
`,
  };
}
