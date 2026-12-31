import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { LIMITS, type OwnedWorkDetail, titleSchema } from "@vernis/shared";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { Button } from "../components/Button";
import { CopyUrl } from "../components/CopyUrl";
import { Field } from "../components/Field";
import { Form } from "../components/Form";
import {
  fileField,
  HtmlUpload,
  type SelectedHtml,
} from "../components/HtmlUpload";
import { linkClass, NarrowPage } from "../components/Page";
import { createWork, refreshWorks, uploadErrors } from "../works";

const schema = z.object({ file: fileField, title: titleSchema });

export function NewWork() {
  const [created, setCreated] = useState<OwnedWorkDetail | null>(null);
  return (
    <NarrowPage title="New Drop" titleLang="en">
      {created ? (
        <Created work={created} onAgain={() => setCreated(null)} />
      ) : (
        <UploadForm onCreated={setCreated} />
      )}
    </NarrowPage>
  );
}

function UploadForm({
  onCreated,
}: {
  onCreated: (work: OwnedWorkDetail) => void;
}) {
  const client = useQueryClient();
  const [selected, setSelected] = useState<SelectedHtml | null>(null);
  const [title, setTitle] = useState("");
  const suggested = useRef("");
  return (
    <Form
      schema={schema}
      submitLabel="Dropする"
      pendingLabel="送信中"
      toFieldErrors={uploadErrors}
      submit={async (input) => {
        if (!selected) return;
        try {
          onCreated(await createWork(selected.file, input.title));
        } finally {
          void refreshWorks(client);
        }
      }}
    >
      {(errors, pending) => (
        <>
          <HtmlUpload
            selected={selected}
            disabled={pending}
            error={errors.file}
            onSelect={(next) => {
              setSelected(next);
              // 自分で書き換えたタイトルは、選び直しても残す
              if (next && title === suggested.current) setTitle(next.title);
              if (next) suggested.current = next.title;
            }}
          />
          <Field
            label="タイトル"
            name="title"
            hint={`${LIMITS.titleChars}文字まで。ファイルを選ぶと候補が入ります。`}
            value={title}
            readOnly={pending}
            onChange={(event) => setTitle(event.target.value)}
            error={errors.title}
          />
          <p role="status" className="sr-only">
            {pending && "送信中"}
          </p>
        </>
      )}
    </Form>
  );
}

function Created({
  work,
  onAgain,
}: {
  work: OwnedWorkDetail;
  onAgain: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // 入力欄が消えるため、結果の位置から操作を続けられるようにする
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="space-y-6">
      <h2 ref={heading} tabIndex={-1} className="text-xl font-bold break-words">
        「{work.title}」を投稿しました
      </h2>
      <p>このURLを共有すると、相手はログインせずにDropを見られます。</p>
      <CopyUrl url={work.shareUrl} title={work.title} showUrl />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link
          lang="en"
          to="/works/$id"
          params={{ id: work.id }}
          className={linkClass}
        >
          Edit Drop
        </Link>
        <Link to="/works" className={linkClass}>
          Dropsへ
        </Link>
        <Button lang="en" variant="secondary" onClick={onAgain}>
          New Drop
        </Button>
      </div>
    </div>
  );
}
