import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commentSchema,
  createCommentRequestSchema,
  guestCommentRequestSchema,
  LIMITS,
} from "@vernis/shared";
import { useState } from "react";
import { ApiFailure, request } from "../api";
import { refreshSession, sessionQuery } from "../auth/session";
import { commentsPath, commentsQuery, writeFeed } from "../feedback";
import { fieldErrors } from "../messages";
import { refreshShared } from "../shared";
import { orUncertain } from "../works";
import { Field } from "./Field";
import { Form } from "./Form";

const memberSchema = createCommentRequestSchema.pick({ body: true });
const guestSchema = guestCommentRequestSchema.pick({
  guestName: true,
  body: true,
});

const NAME_KEY = "vernis.guestName";
function storedName() {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}
function storeName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // 次回の入力を省くだけのもので、保存できなくても投稿は成功している
  }
}

export function CommentForm({
  shareId,
  versionNo,
  versionDeleted,
}: {
  shareId: string;
  versionNo: number;
  versionDeleted: boolean;
}) {
  const client = useQueryClient();
  const session = useQuery(sessionQuery);
  const user = session.data?.user;
  const [name, setName] = useState(storedName);
  const [body, setBody] = useState("");
  const [posted, setPosted] = useState(false);

  async function submit(input: { body: string; guestName?: string }) {
    const sent = body;
    setPosted(false);
    try {
      await writeFeed(client, shareId, async () => {
        const comment = await orUncertain(
          request(commentsPath(shareId), commentSchema, {
            method: "POST",
            body: { ...input, versionNo },
          }),
          "投稿できたか確認できませんでした。一覧にコメントがなければ、もう一度投稿してください。",
        );
        client.setQueryData(commentsQuery(shareId).queryKey, (data) => {
          const page = data?.pages.at(-1);
          return (
            data &&
            page && {
              ...data,
              pages: [
                ...data.pages.slice(0, -1),
                { ...page, items: [...page.items, comment] },
              ],
            }
          );
        });
      });
    } catch (error) {
      // 作品か版がなくなっていれば、画面全体に反映する
      if (error instanceof ApiFailure && [404, 409].includes(error.status))
        void refreshShared(client, shareId);
      // ログインが切れていれば、名前の欄を出す
      if (user && fieldErrors(error).guestName) await refreshSession(client);
      throw error;
    }
    if (input.guestName) storeName(input.guestName);
    // 送信中に書き足した内容は消さない
    setBody((current) => (current === sent ? "" : current));
    setPosted(true);
  }

  return (
    <div className="grid grid-cols-1 gap-2">
      <Form
        className="comment-form flex flex-wrap items-start gap-2 [&>[role=alert]]:order-last [&>[role=alert]]:w-full [&>button]:mt-5 [&>button]:shrink-0 [&>button]:whitespace-nowrap max-sm:[&>button]:px-2"
        schema={user ? memberSchema : guestSchema}
        submit={submit}
        disabled={session.isPending || versionDeleted}
        submitLabel="コメントする"
        pendingLabel="送信中"
      >
        {(errors) => (
          <>
            {!user && (
              <div className="w-full sm:w-48">
                <Field
                  compact
                  label="名前"
                  name="guestName"
                  autoComplete="nickname"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  error={errors.guestName}
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <Field
                compact
                multiline
                label="コメントの本文"
                name="body"
                rows={1}
                hint={`${user ? `${user.name} として、` : ""}rev${versionNo}にコメントします。${LIMITS.commentChars}文字まで。投稿すると利用規約が適用されます。`}
                value={body}
                onChange={(event) => {
                  setBody(event.target.value);
                  setPosted(false);
                }}
                error={errors.body}
              />
            </div>
          </>
        )}
      </Form>
      {versionDeleted && (
        <p className="text-sm text-danger">
          削除されたrevにはコメントできません。最新のrevに切り替えてください。
        </p>
      )}
      <p role="status" className="text-sm empty:sr-only">
        {posted && "コメントを投稿しました"}
      </p>
    </div>
  );
}
