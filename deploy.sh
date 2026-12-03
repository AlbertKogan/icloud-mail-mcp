#!/usr/bin/env bash
# Repeatable deploy. Non-secret settings come from .prod.vars (see .prod.vars.example).
# Secrets are set separately by the owner (never by scripts/agents):
#   npx wrangler secret put ICLOUD_APP_PASSWORD
#   npx wrangler secret put OAUTH_CLIENT_SECRET
set -euo pipefail
cd "$(dirname "$0")"

args=()
if [ -f .prod.vars ]; then
  if grep -qE '^(export )?(ICLOUD_APP_PASSWORD|OAUTH_CLIENT_SECRET)=' .prod.vars; then
    echo "Remove secrets from .prod.vars; use 'wrangler secret put'." >&2
    exit 1
  fi
  args=(--secrets-file .prod.vars)
fi
npm ci
npm run typecheck
npm test
npm audit --audit-level=high
npm audit signatures
npx wrangler deploy ${args[@]+"${args[@]}"}
if [ -f .prod.vars ]; then
  ./scripts/smoke.sh "$(sed -n 's/^PUBLIC_ORIGIN=//p' .prod.vars)"
fi
