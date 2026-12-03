// Thin read-only wrapper over ImapFlow. The client never leaves this module:
// only the three operations below are exported (plan §5.2).
import { ImapFlow } from "imapflow";
import PostalMime from "postal-mime";
import { buildBody, clampMaxChars, snippet } from "./sanitize";
import type { GetEmailInput, SearchInput } from "./validate";

export interface ImapConfig {
  user: string;
  pass: string;
}

export class MailError extends Error {}

export interface FolderInfo {
  path: string;
  specialUse?: string;
}
export interface SearchHit {
  uid: number;
  folder: string;
  from: string;
  subject: string;
  date: string | null;
  snippet: string;
}
export interface EmailDetail {
  uid: number;
  folder: string;
  from: string;
  to: string;
  cc: string;
  subject: string;
  date: string | null;
  body: string;
  attachments: { filename: string; type: string; size: number }[];
}

const SNIPPET_SOURCE_BYTES = 8192;

async function withClient<T>(cfg: ImapConfig, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
  const client = new ImapFlow({
    host: "imap.mail.me.com",
    port: 993,
    secure: true,
    auth: { user: cfg.user, pass: cfg.pass },
    logger: false, // never log IMAP traffic (plan §6)
    disableAutoIdle: true,
  });
  // Unhandled 'error' events would otherwise surface details in logs.
  client.on("error", () => {});
  try {
    await client.connect();
    return await fn(client);
  } catch (e) {
    if (e instanceof MailError) throw e;
    // Deliberately generic: no login, host or stack details.
    throw new MailError("IMAP request failed");
  } finally {
    try {
      await client.logout();
    } catch {
      client.close();
    }
  }
}

function fmtAddr(a?: { name?: string; address?: string } | { name?: string; address?: string }[]): string {
  const list = Array.isArray(a) ? a : a ? [a] : [];
  return list.map((x) => (x.name ? `${x.name} <${x.address ?? ""}>` : (x.address ?? ""))).join(", ");
}

async function assertFolderExists(client: ImapFlow, folder: string): Promise<void> {
  const boxes = await client.list();
  if (!boxes.some((b) => b.path === folder)) throw new MailError("Unknown folder");
}

export function listFolders(cfg: ImapConfig): Promise<FolderInfo[]> {
  return withClient(cfg, async (c) => {
    const boxes = await c.list();
    return boxes.map((b) => ({ path: b.path, specialUse: b.specialUse }));
  });
}

export function searchEmails(cfg: ImapConfig, input: SearchInput): Promise<SearchHit[]> {
  return withClient(cfg, async (c) => {
    await assertFolderExists(c, input.folder);
    const lock = await c.getMailboxLock(input.folder, { readOnly: true });
    try {
      const query: Record<string, unknown> = {};
      if (input.from) query.from = input.from;
      if (input.to) query.to = input.to;
      if (input.subject) query.subject = input.subject;
      if (input.text) query.body = input.text;
      if (input.since) query.since = new Date(input.since);
      if (input.before) query.before = new Date(input.before);
      if (input.unseen_only) query.seen = false;
      const found = await c.search(Object.keys(query).length ? query : { all: true }, { uid: true });
      if (!found) return [];
      const uids = found.sort((a, b) => b - a).slice(0, input.limit); // newest first
      if (!uids.length) return [];
      const hits: SearchHit[] = [];
      for await (const m of c.fetch(
        uids,
        { uid: true, envelope: true, internalDate: true, source: { maxLength: SNIPPET_SOURCE_BYTES } },
        { uid: true },
      )) {
        let text = "";
        try {
          const parsed = await PostalMime.parse(m.source ?? "");
          text = parsed.text ?? (parsed.html ? buildBody({ html: parsed.html }, 1000) : "");
        } catch {
          /* snippet is best-effort */
        }
        const d = m.envelope?.date ?? m.internalDate;
        hits.push({
          uid: m.uid,
          folder: input.folder,
          from: fmtAddr(m.envelope?.from),
          subject: m.envelope?.subject ?? "",
          date: d ? new Date(d).toISOString() : null,
          snippet: snippet(text),
        });
      }
      return hits.sort((a, b) => b.uid - a.uid);
    } finally {
      lock.release();
    }
  });
}

export function getEmail(cfg: ImapConfig, input: GetEmailInput): Promise<EmailDetail> {
  return withClient(cfg, async (c) => {
    await assertFolderExists(c, input.folder);
    const lock = await c.getMailboxLock(input.folder, { readOnly: true }); // EXAMINE: \Seen is never set
    try {
      const m = await c.fetchOne(input.uid, { uid: true, source: true }, { uid: true });
      if (!m || !m.source) throw new MailError("Message not found");
      const p = await PostalMime.parse(m.source);
      const maxChars = clampMaxChars(input.max_chars);
      return {
        uid: input.uid,
        folder: input.folder,
        from: fmtAddr(p.from),
        to: fmtAddr(p.to),
        cc: fmtAddr(p.cc),
        subject: p.subject ?? "",
        date: p.date ? new Date(p.date).toISOString() : null,
        body: buildBody({ text: p.text, html: p.html }, maxChars),
        attachments: (p.attachments ?? []).map((a) => ({
          filename: a.filename ?? "(unnamed)",
          type: a.mimeType,
          size: typeof a.content === "string" ? a.content.length : a.content.byteLength,
        })),
      };
    } finally {
      lock.release();
    }
  });
}
