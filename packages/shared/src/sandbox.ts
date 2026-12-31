/**
 * 作品のHTMLに許可する動作。iframeと、配信する応答のCSPの両方で使う。
 * allow-same-originを加えると隔離が崩れるため、加えない
 */
export const WORK_SANDBOX =
  "allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox";

/** 一覧では描画用のスクリプトだけを許可し、ダイアログ・フォーム送信・ポップアップを防ぐ。 */
export const THUMBNAIL_SANDBOX = "allow-scripts";
