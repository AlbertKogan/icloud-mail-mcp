# icloud-mail-mcp

Self-hosted, **read-only** MCP connector for iCloud Mail on Cloudflare Workers. Each deployment serves a single owner.
Tools: `list_folders`, `search_emails`, `get_email`. No sending, deleting, moving or flagging.


## Setup and usage
See [docs/SETUP.md](docs/SETUP.md). Agent rules: [AGENTS.md](AGENTS.md). Original plan: [docs/plan.md](docs/plan.md).

## Security properties
- OAuth 2.1 (`@cloudflare/workers-oauth-provider`) + GitHub sign-in; only the GitHub user id in `ALLOWED_USER` gets a code. Redirect URIs limited to `src/config.ts`. No personal settings are committed; they are read from the Worker environment.
- Mailboxes opened with `readOnly: true` (EXAMINE); `\Seen` is never set. `src/imap.ts` exports only the three read operations.
- ImapFlow `logger: false`; own logs contain only time, tool, folder, count, status.
- Message bodies start with an untrusted-content marker. `text/plain` is preferred; HTML goes through an allowlist-style cleaner (`src/html-visible.ts`) that drops hidden, off-screen, zero-size and white-on-white content, `<style>`-class-hidden elements and non-text elements, and invisible Unicode is stripped. Limitation: CSS it cannot resolve (complex selectors, external stylesheets) is not evaluated.
- No message content is stored anywhere. KV holds only OAuth state.

## Revoking access
See the last section of [docs/SETUP.md](docs/SETUP.md): revoke the app password, remove the connector, `wrangler delete`.

## Notes
- iCloud IMAP SEARCH can be slow on big folders; combine `text` with a date range.
- Rotate the app password every 90 days.
- `npm run test:integration` runs against a real mailbox (needs `ICLOUD_EMAIL`, `ICLOUD_APP_PASSWORD` in env).

## License
[MIT](LICENSE)
