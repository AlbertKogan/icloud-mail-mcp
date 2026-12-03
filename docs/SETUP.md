# Setup and usage

## 1. Prerequisites
- Node 22+, a Cloudflare account, `./node_modules/.bin/wrangler login`.
- Apple ID with two-factor auth. All your iCloud aliases deliver to one mailbox, so one login covers them. Filter a single alias with the `to` parameter of `search_emails`.

## 2. iCloud app-specific password
appleid.apple.com → Sign-In and Security → App-Specific Passwords → "+" → name `claude-mcp`. Apple shows it once. This is not your Apple ID password. IMAP login = your `@icloud.com`/`@me.com` address.

## 3. GitHub OAuth App (identity only)
github.com/settings/developers → New OAuth App.
- Homepage: `<origin>`; Callback: `<origin>/callback` (origin = deployed Worker URL, e.g. `https://icloud-mail-mcp.<subdomain>.workers.dev`).
- Note the Client ID; generate a client secret.
- Your numeric id: `curl -s https://api.github.com/users/<login> | grep '"id"'`.

## 4. Configure
All per-deployment settings live in the Worker, not in the repository.

1. `cp .prod.vars.example .prod.vars` and fill it in (the file is gitignored):
   - `ICLOUD_EMAIL`: IMAP login.
   - `OAUTH_CLIENT_ID`: from step 3.
   - `ALLOWED_USER`: your numeric GitHub id.
   - `PUBLIC_ORIGIN`: `https://icloud-mail-mcp.<subdomain>.workers.dev`, lowercase, no trailing slash. `<subdomain>` is shown under Workers & Pages in the Cloudflare dashboard.
2. Secrets (typed at the prompt, never pasted into chats or files):
   ```
   ./node_modules/.bin/wrangler secret put ICLOUD_APP_PASSWORD
   ./node_modules/.bin/wrangler secret put OAUTH_CLIENT_SECRET
   ```
   On a new Worker, wrangler offers to create it; accept.

The KV namespace is created automatically on the first deploy.

## 5. Deploy and verify
```
./deploy.sh                       # typecheck, tests, audit, deploy, smoke test
./scripts/smoke.sh <origin>       # expects 401/401/400
```
`deploy.sh` uploads `.prod.vars` together with the code. Without that file the values already stored in the Worker are kept.

## 6. Connect Claude
Settings → Connectors → Add custom connector → `<origin>/mcp` → sign in with GitHub as the allowed account (any other account gets 403). Works in web and mobile once added.

## 7. Using it
Ask in plain language: "What folders do I have?", "Find the last 5 emails from X", "Unread emails since 2026-09-01", "Read email 1234 from INBOX".
- `search_emails`: `folder`, `from`, `to`, `subject`, `text`, `since`, `before` (ISO dates), `unseen_only`, `limit` (≤25).
- `get_email`: `folder`, `uid`, `max_chars` (≤50000). Attachments are listed, not read.
- Full-text (`text`) search can be slow on large folders; add a date range.

## 8. Troubleshooting
- 403 after consent: the Claude redirect URI differs from `ALLOWED_REDIRECT_URIS` in `src/config.ts`, or the GitHub account is not `ALLOWED_USER`.
- "IMAP request failed": wrong login/app password, or an ImapFlow/Workers issue. Run `wrangler tail` while retrying (logs contain no content or credentials).
- `Server not configured` (500): `PUBLIC_ORIGIN` is missing or not a lowercase https origin without a trailing slash. It must match the Worker URL.

## 9. Revoke access
1. Revoke the app password at appleid.apple.com (instant).
2. Remove the connector in Claude.
3. `wrangler delete` and delete the secrets.
Rotate the app password every 90 days.
