export function Comments(_: {
  shareId: string;
  versionNo: number;
  versionDeleted: boolean;
}) {
  return (
    <section aria-labelledby="comments">
      <h2 id="comments" className="text-lg font-bold">
        コメント
      </h2>
    </section>
  );
}
