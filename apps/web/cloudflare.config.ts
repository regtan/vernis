import environments from "./environments.json" with { type: "json" };
import local from "./local.json" with { type: "json" };
import * as entrypoint from "./src/server/index.ts" with { type: "cf-worker" };

const [db] = local.d1_databases;
const [bucket] = local.r2_buckets;

/** 公開する環境。指定しなければ、手元の開発用の値を使う */
function select(mode: string | undefined) {
  if (mode !== "staging" && mode !== "live") return null;
  const { contentOrigin, database, ...rest } = environments[mode];
  if (!contentOrigin || !database.id)
    throw new Error(
      `${mode} の contentOrigin と database.id を environments.json に設定してください`,
    );
  return { ...rest, mode, contentOrigin, database: { ...database } };
}

export default ({ mode }: { mode?: string }) => {
  const target = select(mode);
  const limiters = Object.fromEntries(
    local.ratelimits.map(({ name, namespace_id, simple }) => [
      name,
      {
        type: "rate-limit" as const,
        // 回数はアカウント全体で番号ごとに数えるため、環境で分ける
        namespace: target
          ? `${target.rateLimitPrefix}${namespace_id.slice(1)}`
          : namespace_id,
        simple: { limit: simple.limit, period: simple.period as 60 },
      },
    ]),
  );
  const text = (value: string) => ({ type: "text" as const, value });
  return {
    worker: {
      name: target?.name ?? local.name,
      compatibilityDate: local.compatibility_date,
      compatibilityFlags: local.compatibility_flags,
      entrypoint,
      assets: {
        runWorkerFirst: true,
        notFoundHandling: "single-page-application" as const,
      },
      ...(target && {
        domains: [new URL(target.appOrigin).hostname],
        // 本体は独自ドメインだけで公開する
        workersDev: false,
        previewUrls: false,
        // 呼び出しの記録はURLを含み、確認リンクのトークンが残るため止める
        observability: {
          enabled: true,
          logs: { enabled: true, invocationLogs: false },
        },
      }),
      // 日本時間の4時台。利用の少ない時間に不要なデータを消す
      triggers: [{ type: "scheduled" as const, schedule: "17 19 * * *" }],
      exports: { ContentResolver: { type: "worker" as const } },
      env: {
        ASSETS: { type: "assets" as const },
        APP_ORIGIN: text(target?.appOrigin ?? local.vars.APP_ORIGIN),
        CONTENT_ORIGIN: text(
          target?.contentOrigin ?? local.vars.CONTENT_ORIGIN,
        ),
        MAIL_FROM: text(target?.mailFrom ?? local.vars.MAIL_FROM),
        BETTER_AUTH_SECRET: { type: "secret" as const },
        // 値を登録し忘れると、検証環境から誰にでも送れてしまうため必須にする
        ...(target?.mode === "staging" && {
          MAIL_ALLOWLIST: { type: "secret" as const },
        }),
        ...limiters,
        EMAIL: { type: "send-email" as const },
        [db.binding]: {
          type: "d1" as const,
          name: target?.database.name ?? db.database_name,
          id: target?.database.id ?? db.database_id,
        },
        [bucket.binding]: {
          type: "r2" as const,
          name: target?.bucket ?? bucket.bucket_name,
        },
      },
    },
  };
};
