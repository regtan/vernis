import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { redirect, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { authPost, request } from "../api";

const HOME = "/works";
const sessionSchema = z
  .object({
    user: z.object({
      name: z.string(),
      email: z.string(),
      emailVerified: z.boolean(),
    }),
  })
  .nullable();
export type Session = z.infer<typeof sessionSchema>;

const sessionPath = "/api/auth/get-session";
export const sessionQuery = queryOptions({
  queryKey: ["api", sessionPath],
  // ヘッダーが外れても beforeLoad は応答を待つため、signal を読まない
  queryFn: () => request(sessionPath, sessionSchema),
  staleTime: 60_000,
});

/** ログイン後の移動先。本体の中のパスだけを使い、外部のURLは捨てる */
export function safeNext(value: unknown) {
  if (typeof value !== "string" || !/^\/(?![/\\])/.test(value)) return HOME;
  const { origin } = window.location;
  if (!URL.canParse(value, origin)) return HOME;
  const url = new URL(value, origin);
  // "/.//example.com" のように、解決すると二重スラッシュになるものも捨てる
  if (url.origin !== origin || url.pathname.startsWith("//")) return HOME;
  return url.pathname + url.search + url.hash;
}

/** 保護する画面の描画前に呼ぶ */
export async function requireSession(client: QueryClient, href: string) {
  if (!(await client.fetchQuery(sessionQuery)))
    throw redirect({ to: "/login", search: { next: href }, replace: true });
}

/** ログイン画面と登録画面の描画前に呼ぶ */
export async function requireGuest(client: QueryClient, next: unknown) {
  if (await client.fetchQuery(sessionQuery))
    throw redirect({ href: safeNext(next), replace: true });
}

export async function refreshSession(client: QueryClient) {
  // 操作の前に始まった取得を待つと、古い状態を受け取ってしまう
  await client.cancelQueries({ queryKey: sessionQuery.queryKey });
  return client.fetchQuery({ ...sessionQuery, staleTime: 0 });
}

/** 前の利用者のデータを残さない */
export async function forgetSession(client: QueryClient) {
  await client.cancelQueries();
  client.setQueryData(sessionQuery.queryKey, null);
  // ログイン状態は消さずに書き換える。消すと、表示中のヘッダーに反映されない
  client.removeQueries({
    predicate: ({ queryKey }) => queryKey[1] !== sessionPath,
  });
}

export function useLogout() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => authPost("/sign-out"),
    onSuccess: async () => {
      await forgetSession(client);
      await navigate({ to: "/login" });
    },
  });
}
