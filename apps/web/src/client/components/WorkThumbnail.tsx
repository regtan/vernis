import { THUMBNAIL_SANDBOX } from "@vernis/shared";

export function WorkThumbnail({ contentUrl }: { contentUrl: string | null }) {
  return (
    <div
      inert
      aria-hidden="true"
      className="@container aspect-[16/10] w-full overflow-hidden rounded-md bg-white ring-1 ring-line"
    >
      {contentUrl && (
        <iframe
          // Chromiumで遅延読み込み中にsrcだけを変えると旧版が残るため、版ごとに作り直す。
          key={contentUrl}
          title="作品のサムネイル"
          src={contentUrl}
          sandbox={THUMBNAIL_SANDBOX}
          loading="lazy"
          referrerPolicy="no-referrer"
          tabIndex={-1}
          className="pointer-events-none block h-[800px] w-[1280px] max-w-none origin-top-left [transform:scale(calc(100cqw/1280px))]"
        />
      )}
    </div>
  );
}
