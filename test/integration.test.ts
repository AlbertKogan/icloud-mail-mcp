// Real-mailbox tests. Run: ICLOUD_EMAIL=... ICLOUD_APP_PASSWORD=... npm run test:integration
// (never commit credentials; use `read -s` or .dev.vars exported into the shell).
import { ImapFlow } from "imapflow";
import { describe, expect, it } from "vitest";
import { getEmail, listFolders, searchEmails } from "../src/imap";
import { searchSchema } from "../src/validate";

const user = process.env.ICLOUD_EMAIL;
const pass = process.env.ICLOUD_APP_PASSWORD;
const cfg = { user: user ?? "", pass: pass ?? "" };

describe.skipIf(!user || !pass)("integration (real iCloud mailbox)", () => {
  it("lists folders", async () => {
    const f = await listFolders(cfg);
    expect(f.some((x) => x.path === "INBOX")).toBe(true);
  });

  it("reads an unseen message without setting \\Seen", async () => {
    const hits = await searchEmails(cfg, searchSchema.parse({ unseen_only: true, limit: 1 }));
    if (!hits.length) return; // nothing unseen: cannot assert
    const { uid } = hits[0];
    const mail = await getEmail(cfg, { folder: "INBOX", uid, max_chars: 2000 });
    expect(mail.body.startsWith("[")).toBe(true);
    // Verify flags with a separate read-only connection.
    const c = new ImapFlow({ host: "imap.mail.me.com", port: 993, secure: true, auth: { user: cfg.user, pass: cfg.pass }, logger: false });
    await c.connect();
    const lock = await c.getMailboxLock("INBOX", { readOnly: true });
    try {
      const m = await c.fetchOne(uid, { flags: true }, { uid: true });
      expect(m && m.flags && m.flags.has("\\Seen")).toBe(false);
    } finally {
      lock.release();
      await c.logout();
    }
  }, 60000);
});
