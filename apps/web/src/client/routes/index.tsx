import { Link } from "@tanstack/react-router";
import { linkClass } from "../components/Page";
import { usePageTitle } from "../title";

const steps = [
  {
    title: "HTMLを投稿する",
    body: "AIツールなどで作ったHTMLファイルを1つ選ぶと、共有URLができます。Vernisでは、公開したHTMLを「Drop」と呼びます。",
  },
  {
    title: "URLを送る",
    body: "Dropを見られるのは、URLを知っている人だけです。公開一覧や検索には載りません。",
  },
  {
    title: "反応をもらう",
    body: "見た人は、名前を入れるだけでコメントできます。絵文字なら1回押すだけです。",
  },
];

export function Home() {
  usePageTitle();
  return (
    <div className="space-y-14 py-6 sm:py-12">
      <section className="max-w-3xl space-y-5">
        <h1 className="text-3xl leading-snug font-bold break-keep sm:text-5xl sm:leading-tight">
          作ったHTMLを、
          <wbr />
          URLひとつで
          <wbr />
          見てもらう
        </h1>
        <p className="text-lg leading-relaxed text-muted">
          見る人の会員登録は要りません。コメントとリアクションが、Dropと一緒に残ります。
        </p>
      </section>
      <section aria-labelledby="steps" className="space-y-6">
        <h2 id="steps" className="text-xl font-bold">
          使い方
        </h2>
        <ol className="grid gap-6 md:grid-cols-3">
          {steps.map((step) => (
            <li
              key={step.title}
              className="space-y-2 border-t-2 border-lacquer pt-4"
            >
              <h3 className="font-bold">{step.title}</h3>
              <p className="leading-relaxed text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="invite" className="max-w-3xl space-y-3">
        <h2 id="invite" className="text-xl font-bold">
          投稿は招待制です
        </h2>
        <p className="leading-relaxed">
          Dropを投稿するには、投稿者から受け取った招待コードでアカウントを登録します。閲覧、コメント、リアクションに登録は要りません。
        </p>
        <ul className="flex flex-wrap gap-x-6">
          <li>
            <Link
              to="/signup"
              className={`${linkClass} inline-flex min-h-11 items-center`}
            >
              招待コードで登録する
            </Link>
          </li>
          <li>
            <Link
              to="/invitations"
              className={`${linkClass} inline-flex min-h-11 items-center`}
            >
              招待コードを発行する（投稿者向け）
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
