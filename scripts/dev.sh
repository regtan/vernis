set -eu

# Vite と Wrangler は既定の接続先レジストリが異なる。
export CLOUDFLARE_DEV_REGISTRY_PATH="$PWD/.wrangler/${VERNIS_REGISTRY:-dev-registry}"
export WRANGLER_REGISTRY_PATH="$CLOUDFLARE_DEV_REGISTRY_PATH"
export WRANGLER_LOG_PATH="$PWD/.wrangler/logs"
case "${VERNIS_STATE:=state}" in
  .wrangler/*) export VERNIS_STATE="$PWD/$VERNIS_STATE" ;;
  *) export VERNIS_STATE="$PWD/.wrangler/$VERNIS_STATE" ;;
esac

target=$1
shift
case "$target" in
  web) exec pnpm --filter @vernis/web dev "$@" ;;
  content)
    port=$(node -p 'new URL(require("./apps/web/local.json").vars.CONTENT_ORIGIN).port')
    exec wrangler dev --config apps/content/wrangler.jsonc --port "$port" \
      --persist-to "$VERNIS_STATE" --local "$@"
    ;;
  migrate)
    exec wrangler d1 migrations apply vernis --config apps/web/local.json \
      --persist-to "$VERNIS_STATE" --local "$@"
    ;;
esac
