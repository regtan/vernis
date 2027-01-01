import { contactEmail } from "../contact";
import { linkClass } from "./Page";
export const legalLinkClass = `${linkClass} inline-flex min-h-11 items-center`;

export function LegalLinks({ reportUrl }: { reportUrl?: string }) {
  const mail = `mailto:${contactEmail}`;
  return (
    <div className="flex flex-wrap justify-center gap-x-4 text-sm">
      <a
        className={legalLinkClass}
        href="/terms"
        target="_blank"
        rel="noopener"
      >
        利用規約
      </a>
      <a
        className={legalLinkClass}
        href="/privacy"
        target="_blank"
        rel="noopener"
      >
        プライバシーポリシー
      </a>
      {reportUrl ? (
        <a
          className={legalLinkClass}
          href={`${mail}?subject=${encodeURIComponent("Dropの報告")}&body=${encodeURIComponent(reportUrl)}`}
        >
          このDropを報告
        </a>
      ) : (
        <a className={legalLinkClass} href={mail}>
          お問い合わせ
        </a>
      )}
    </div>
  );
}
