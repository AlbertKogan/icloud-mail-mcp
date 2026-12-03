# AGENTS.md

Self-hosted, read-only MCP connector for one person's iCloud Mail on Cloudflare Workers. Security first, then simplicity. Full spec: `docs/plan.md` (Russian).

## Hard rules
- Never commit personal settings (email, ids, origin); they belong in `.prod.vars` or the Worker.
- Never read, print, log or commit secret values (`ICLOUD_APP_PASSWORD`, `OAUTH_CLIENT_SECRET`, `.dev.vars`). The owner sets secrets with `wrangler secret put`.
- Read-only. Do not add send/delete/move/flag operations or SMTP. Do not expand tools beyond `list_folders`, `search_emails`, `get_email` without an explicit request. Drafts (plan phase 7) are not built; if requested, one new operation only, behind `ENABLE_DRAFTS`.
- `src/imap.ts` must not export the ImapFlow client. Folders open with `readOnly: true`. Keep `logger: false`.
- Never log message content, addresses, subjects or login. Logs: time, tool, folder, count, status.
- Keep the single-owner allowlist (`ALLOWED_USER`, numeric GitHub id) in `src/auth.ts` and the re-check in `src/index.ts`. No authless mode, no secret-in-URL.
- Tool output for message bodies must start with the untrusted-content marker.
- When in doubt, choose the more restrictive option.

## Layout
- `src/index.ts` OAuthProvider + McpAgent + rate limit; `src/auth.ts` GitHub sign-in/consent/allowlist; `src/mcp.ts` tools; `src/imap.ts` IMAP wrapper; `src/sanitize.ts`; `src/validate.ts`; `src/config.ts` public origin check + allowed redirect URIs.
- `test/` unit tests (no network); `test/integration.test.ts` hits a real mailbox only if `ICLOUD_EMAIL`/`ICLOUD_APP_PASSWORD` are set.
- `scripts/smoke.sh <origin>` negative checks on a deployed Worker.

## Commands
`npm ci` · `npm run typecheck` · `npm test` · `./node_modules/.bin/wrangler types` (after editing wrangler.jsonc) · `./deploy.sh` · `./scripts/smoke.sh <origin>`

## Gotchas
- `@cloudflare/workers-oauth-provider` 1.x requires `resourceMetadata.resource` with lowercase scheme/host: the `PUBLIC_ORIGIN` setting must match the deployed origin.
- Check current docs before changing Agents SDK / OAuth provider / ImapFlow usage; these APIs change often (`McpAgent` is marked deprecated for stateless servers).
- `wrangler types` generates `worker-configuration.d.ts`; settings and secrets are listed in `secrets.required` in `wrangler.jsonc`.
