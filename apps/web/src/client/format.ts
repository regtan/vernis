const dateTime = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium",
  timeStyle: "short",
});
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
