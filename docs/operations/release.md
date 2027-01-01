# TASK-0046 公開前の総点検

2027-01-01時点。本番は未公開。公開条件の確認が残っている。公開の可否はオーナーが決める。

## 判定集計

[受け入れ基準](../spec/vernis-mvp/acceptance-criteria.md)の全94件をIDごとに照合した。TC-11-04は機能要件に含めた。

| 区分 | 合格 | 一部未確認 | 未実施 | 合計 |
|---|---:|---:|---:|---:|
| 機能 | 68 | 0 | 0 | 68 |
| 非機能 | 15 | 1 | 0 | 16 |
| Edge | 10 | 0 | 0 | 10 |
| 合計 | 93 | 1 | 0 | 94 |

手元で単体・結合テストを実行し、既存の運用記録と照合した。追加したE2Eも実行した。同等の入力や複数の試験で条件と結果を確認できれば合格、条件や結果の一部に根拠がなければ一部未確認、根拠がなければ未実施とした。

## 公開判断

| 項目 | 状況 |
|---|---|
| 利用規約 | 文面作成済み（`/terms`）。オーナーの確認待ち |
| プライバシーポリシー | 文面作成済み（`/privacy`）。オーナーの確認待ち |
| 問題作品の連絡先 | contact@vernis.cc に決定。2027-01-01に運営者への転送を設定し、到着を確認した。転送は受信だけで、返信すると運営者の個人のアドレスが相手に見える |
| 名称の重複 | 2027-01-01、オーナーが「Vernis」の継続を決定。vernis.app、vernis.dev、vernis.art、vernis.jp に同名サイトあり。同じ用途のものは見つからなかった。特許庁のデータベースは未確認 |
| 同時利用 | 2027-01-01、オーナーが最初の公開は50人と決定 |
| 月額 | [月約5〜11米ドルの見積もり](environments.md#費用の見積もり)で2026-12-31にオーナーが検証環境を承認。本番の承認は未決 |
| 判断の記録 | 2027-01-01 総点検のみ。オーナーの公開可否・判断日・理由は未決。本番配備なし |

## 未達と再確認の提案

「公開後」は残る制約をオーナーが許容する場合。「公開前」は公開判断までに確認する。追加の負荷試験は対象人数の承認を得て行う。

| ID | 時期 | 理由 |
|---|---|---|
| TC-18-02 | 公開前 | Edge全般とChrome・Safari・Firefox実製品での登録、版切替、Cookie送信先が未確認 |

手元のWebKitは[隔離試験の手順](browser-check.md#手元のwebkit隔離試験)で実行した。

## 個別判定

根拠はテストのファイル名と、このディレクトリの運用記録。招待の同名テストはディレクトリで区別した。

| ID | 判定 | 根拠 | 確認内容 | 不足 |
|---|---|---|---|---|
| TC-01-01 | 合格 | `login.spec.ts` | 登録後の一覧・Cookieと確認メール1通 | — |
| TC-01-02 | 合格 | `settings.spec.ts`、`browser-check.md` | 再送リンクで確認済みに遷移、実配送も確認 | — |
| TC-01-E01 | 合格 | `signup.integration.test.ts` | 重複メールで409、招待未使用 | — |
| TC-01-E02 | 合格 | `signup.integration.test.ts` | 不明・使用済み・取消済み・期限切れを拒否 | — |
| TC-01-E03 | 合格 | `signup.integration.test.ts` | 大小文字だけ違うIDで409、招待未使用 | — |
| TC-01-B01 | 合格 | `validation.test.ts` | 2・31文字と日本語を拒否、3・30文字を許可 | — |
| TC-01-B02 | 合格 | `validation.test.ts` | 7・129文字を拒否、8・128文字を許可 | — |
| TC-01-B03 | 合格 | `validation.test.ts` | 0・31文字を拒否、1・30文字を許可 | — |
| TC-02-01 | 合格 | `login.spec.ts` | 再ログイン後に一覧を表示 | — |
| TC-02-02 | 合格 | `login.spec.ts` | ログアウト後の一覧アクセスでログインへ転送 | — |
| TC-02-E01 | 合格 | `login.spec.ts` | 誤入力時はエラー、Cookieなし | — |
| TC-03-01 | 合格 | `reset-password.spec.ts`、`browser-check.md` | 実メールで変更、新旧パスワードの成否を比較 | — |
| TC-03-02 | 合格 | `reset-password.spec.ts`、`config.integration.test.ts` | 別セッションで一覧に入れず、全端末401 | — |
| TC-03-03 | 合格 | `works.spec.ts`、`config.integration.test.ts` | 未確認でログイン・投稿、確認案内を表示 | — |
| TC-03-E01 | 合格 | `reset-password.spec.ts`、`config.integration.test.ts` | 再利用と3600秒以降を拒否 | — |
| TC-03-E02 | 合格 | `reset-password.spec.ts`、`config.integration.test.ts` | 画面応答は同じ、確認済み宛てだけに配送 | — |
| TC-04-01 | 合格 | `settings.spec.ts` | 正しい現パスワードで変更、新パスワードでログイン | — |
| TC-04-02 | 合格 | `settings.spec.ts` | 再送後の新着リンクを取得 | — |
| TC-04-03 | 合格 | `settings.spec.ts`、`config.integration.test.ts` | 申請応答・欄の保持と消去、未確認者を含むリンク前後の宛先 | — |
| TC-04-E01 | 合格 | `settings.spec.ts`、`config.integration.test.ts` | 誤りの欄表示、欠落・型違い・長すぎる値の拒否、変更・配送なし、4回目429 | — |
| TC-05-01 | 合格 | `invitations.spec.ts` | 発行値と一覧の未使用表示 | — |
| TC-05-02 | 合格 | `invite-create.test.ts`、`account.spec.ts`、`signup.integration.test.ts` | 空のDBで発行、コマンド出力で登録、初回セッションを分けて確認 | — |
| TC-05-03 | 合格 | `invitations.spec.ts` | 取消済み表示と別ブラウザの登録拒否 | — |
| TC-05-E01 | 合格 | `signup.integration.test.ts` | 2人目を拒否、利用者は1人 | — |
| TC-05-B01 | 合格 | `routes/invitations.integration.test.ts` | 5件成功後に409 | — |
| TC-05-B02 | 合格 | `services/invitations.integration.test.ts`、`signup.integration.test.ts` | 発行30日後の1ms前に登録・招待消費・セッション確立、期限ちょうどに別の未使用コードを拒否 | — |
| TC-06-01 | 合格 | `upload.spec.ts` | 選択投稿後の表示URLとクリップボードが一致 | — |
| TC-06-02 | 合格 | `upload.spec.ts` | ドロップでも同じ表示・コピーを確認 | — |
| TC-06-03 | 合格 | `html.test.ts` | titleありとファイル名への代替 | — |
| TC-06-04 | 合格 | `works-new.test.tsx` | 未選択時にlocalStorageとCookieの注意を表示 | — |
| TC-06-E01 | 合格 | `html.test.ts` | PNGと拡張子偽装で拒否理由を区別 | — |
| TC-06-E02 | 合格 | `create-work.integration.test.ts` | 未認証の投稿は401 | — |
| TC-06-B01 | 合格 | `validation.test.ts` | 100文字を許可、101文字を拒否 | — |
| TC-07-01 | 合格 | `owned-works.integration.test.ts`、`versions.integration.test.ts`、`works.spec.ts`、`works.test.tsx` | 2人の一覧分離、追加・削除時の配信先、非公開の空枠、ダイアログ抑止と編集遷移 | — |
| TC-07-02 | 合格 | `shared-work.spec.ts` | 変更後の一覧リンクと共有画面の見出し | — |
| TC-07-03 | 合格 | `delete-work.integration.test.ts` | 関連行・全版のHTMLを消し、別作品を維持 | — |
| TC-08-01 | 合格 | `shared-work.spec.ts` | 元のURLを開き直してrev2を表示 | — |
| TC-08-02 | 合格 | `shared-work.spec.ts` | rev1表示と反応1件を維持 | — |
| TC-08-B01 | 合格 | `versions.integration.test.ts` | 20版目成功、21版目は409と削除案内 | — |
| TC-09-01 | 合格 | `work-frame.spec.ts` | ゲストの初期表示はrev2 | — |
| TC-09-02 | 合格 | `work-frame.spec.ts` | rev1の本文と過去表示、最新へ復帰 | — |
| TC-10-01 | 合格 | `comments.spec.ts`、`content-delivery.integration.test.ts` | rev2を選択肢から除外、削除済み表示と削除版の配信拒否 | — |
| TC-10-02 | 合格 | `work-frame.spec.ts` | rev3削除後にrev2を初期表示 | — |
| TC-10-03 | 合格 | `versions.integration.test.ts` | rev3削除後にrev4を追加 | — |
| TC-10-E01 | 合格 | `versions.integration.test.ts` | 最終版は409、作品削除を案内 | — |
| TC-11-01 | 合格 | `work-frame.spec.ts`、`comments.spec.ts`、`feed-refresh.spec.ts` | 画面高・長文・開閉・状態保持・入力配置と伸縮、5行での停止、手動拡張の指定、削除ボタンの高さと折り返し | — |
| TC-11-02 | 合格 | `feed-refresh.spec.ts`、`use-feed-refresh.test.tsx`、`shared-work.test.tsx` | 30秒更新、閉じたパネルの件数、非表示タブで停止し復帰時に再取得 | — |
| TC-11-03 | 合格 | `headers.spec.ts`、`shared.integration.test.ts`、`content-delivery.integration.test.ts` | 共有画面・API・配信でnoindex | — |
| TC-11-04 | 合格 | `shared-work.spec.ts`、`ShareButton.test.tsx` | ゲストの正規URL、狭幅の配置とaxe、2秒の再計時、失敗時の選択とフォーカス、ログイン中のコピーとチェック表示 | — |
| TC-11-E01 | 合格 | `shared-work.spec.ts` | 削除後は共有画面に作品なし、両版の配信404 | — |
| TC-11-E02 | 合格 | `work-visibility.spec.ts` | 非公開操作後に共有画面と両版の配信を拒否 | — |
| TC-12-01 | 合格 | `comments.spec.ts` | 名前と本文が再読込後も残る | — |
| TC-12-02 | 合格 | `comments.spec.ts` | 名前欄なしで投稿し表示名を確認 | — |
| TC-12-03 | 合格 | `comments.spec.ts` | 2回目は本文のみで送信、再読込後も名前を保持 | — |
| TC-12-04 | 合格 | `comments.spec.ts` | 改行を含む2件の順序・本文と返信ボタンなし | — |
| TC-12-05 | 合格 | `migrations.test.ts` | 既存行を変更せず位置の有無を別表結合で確認 | — |
| TC-13-01 | 合格 | `comments.spec.ts` | 投稿者がゲストの投稿を削除 | — |
| TC-13-02 | 合格 | `comments.spec.ts` | 同一ブラウザで本人が削除 | — |
| TC-13-E01 | 合格 | `comments.integration.test.ts` | 別ゲストの削除は404、行を維持 | — |
| TC-14-01 | 合格 | `reactions.spec.ts` | 6種の増加と選択状態 | — |
| TC-14-02 | 合格 | `reactions.spec.ts` | 再押下で2件から1件に減少 | — |
| TC-14-E01 | 合格 | `reactions.integration.test.ts` | 指定外の絵文字は400、保存なし | — |
| TC-15-01 | 合格 | `work-frame.spec.ts` | 作品内のボタン操作で文言が変化 | — |
| TC-15-02 | 合格 | `content.spec.ts` | 作品配信だけにHTMLの目印あり | — |
| TC-15-03 | 合格 | `content.spec.ts`、`content-delivery.integration.test.ts`、`browser-check.md` | Workersで本体から投稿し別サイトで本文を取得 | — |
| TC-15-E01 | 合格 | `isolation.spec.ts`、`browser-check.md` | 埋め込みと直接表示の検査が、手元のChromium、Firefox、WebKitで合格 | — |
| TC-15-E02 | 合格 | `isolation.spec.ts`、`browser-check.md` | 作品と別窓から元の画面を移動できないことを、手元のChromium、Firefox、WebKitで確認 | — |
| TC-15-E03 | 合格 | `isolation.spec.ts`、`browser-check.md` | 埋め込みと直接表示の検査が、手元のChromium、Firefox、WebKitで合格 | — |
| TC-16-01 | 合格 | `performance.md` | 4G相当・1MBで入力まで5回とも3秒以内、最大2299ms | — |
| TC-16-02 | 合格 | `performance.md` | 5000作品・同時50人・5分で失敗0/1848 | 最初の公開は同時50人。100人は利用が増えたら計測する |
| TC-17-01 | 合格 | `config.integration.test.ts` | 登録後のハッシュ形式とDB内の平文不在 | — |
| TC-17-02 | 合格 | `security.integration.test.ts`、`shared.integration.test.ts` | 共有・コメント・反応・エラー・カーソルに投稿者メールなし | — |
| TC-17-03 | 合格 | `security.integration.test.ts` | 乱数源を固定し共有・配信キー、招待コード、再設定トークンの全体を照合 | — |
| TC-17-04 | 合格 | `staging.spec.ts`、`browser-check.md` | ログイン中の本体のみ認証Cookieあり、両版の配信にはなし | — |
| TC-17-E01 | 合格 | `text.spec.ts` | 名前・本文・タイトルでタグを文字表示、実行なし | — |
| TC-17-E02 | 合格 | `config.integration.test.ts` | ログイン失敗・未登録宛ての再設定申請を制限し時間経過後に解除 | — |
| TC-17-E03 | 合格 | `config.integration.test.ts` | IDと宛先の登録有無で失敗・申請応答を比較 | — |
| TC-17-E04 | 合格 | `security.integration.test.ts` | 他人の作品変更・削除、版追加・削除、招待取消は404、保存状態不変 | — |
| TC-17-B01 | 合格 | `comments.integration.test.ts` | 1分内の5件目201、6件目429 | — |
| TC-18-01 | 合格 | `accessibility.spec.ts` | 375pxで閲覧・コメント・反応と横幅を検査 | — |
| TC-18-02 | 一部未確認 | `browser-check.md` | 3製品でログイン・投稿・閲覧・反応・削除 | Edge全般とChrome・Safari・Firefox実製品での登録、版切替、Cookie送信先が未確認 |
| TC-18-03 | 合格 | `accessibility.spec.ts`、`messages.test.ts` | オーナー決定に沿い、Drops・New Drop・Edit Dropと日本語の説明・エラー・削除操作を確認 | — |
| TC-18-04 | 合格 | `accessibility.spec.ts` | axe違反とキーボードでの登録・投稿・編集・閲覧・反応を検査 | — |
| TC-18-05 | 合格 | `environments.md` | 想定規模の月額見積もりを提示し検証環境の承認を取得 | — |
| TC-19-E01 | 合格 | `create-work.integration.test.ts`、`versions.integration.test.ts` | 新規投稿と版追加でR2・D1を個別に失敗させ、追加時は投稿者・ゲストとも元の版だけを表示、保存キーも不変 | — |
| TC-19-E02 | 合格 | `signup.integration.test.ts` | 同一コードの並行登録で201と400が各1件 | — |
| TC-19-E03 | 合格 | `comments.spec.ts` | オフラインで入力を保持し復旧後に再送 | — |
| TC-19-E04 | 合格 | `feed-refresh.spec.ts` | 版は削除案内、作品は表示不可の見出しと枠の消失、削除後の案内文 | — |
| TC-19-E05 | 合格 | `signup.integration.test.ts`、`config.integration.test.ts`、`settings.test.tsx` | 配送失敗後も登録成立。同一利用者の再送・確認リンク・セッション更新を結合、設定画面の宛先・戻り先・確認済み表示を単体で確認 | — |
| TC-19-E06 | 合格 | `reactions.integration.test.ts` | 同一ゲストの10並列付与で保存1件 | — |
| TC-20-B01 | 合格 | `html.test.ts` | 0と5242881バイトを拒否、5242880バイトを許可 | — |
| TC-20-B02 | 合格 | `validation.test.ts` | 1・1000文字を許可、1001文字を拒否 | — |
| TC-20-B03 | 合格 | `validation.test.ts` | 1・30文字を許可、31文字を拒否 | — |
| TC-20-B04 | 合格 | `validation.test.ts` | 名前・本文とも半角・全角空白だけなら拒否 | — |

## 公開直後の確認（未実施）

本番の配備手順は[環境と配備](environments.md)、運営手順は[README](../../README.md#運営)を参照。

- [ ] 初回招待の発行履歴を確認し、登録・メール確認・再ログインを試す。
- [ ] 投稿し、ゲストで共有URLと作品配信URLの表示、版切替、コメントとリアクションを確認する。
- [ ] 本体の認証Cookieが作品配信に送られず、隔離と検索登録拒否の指定が有効であることを確認する。
- [ ] 試験作品を非公開にし、共有URLと各版の配信URLから内容が見えないことを確認する。
- [ ] エラーログと機密情報の混入有無を確認し、日時・配備版・結果・異常時の対応と再確認結果を記録する。
