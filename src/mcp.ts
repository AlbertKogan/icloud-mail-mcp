import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getEmail, listFolders, MailError, searchEmails, type ImapConfig } from "./imap";
import { getEmailSchema, searchSchema } from "./validate";

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

type Result = { content: { type: "text"; text: string }[]; isError?: boolean };
const ok = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 2) }] });
const fail = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });

// Only time, tool, folder, count and status are logged (plan §6). Never content.
function log(tool: string, folder: string | undefined, count: number | undefined, status: string) {
  console.log(JSON.stringify({ t: new Date().toISOString(), tool, folder, count, status }));
}

async function run<T>(tool: string, folder: string | undefined, fn: () => Promise<T>, count?: (v: T) => number): Promise<Result> {
  try {
    const v = await fn();
    log(tool, folder, count?.(v), "ok");
    return ok(v);
  } catch (e) {
    const msg = e instanceof MailError ? e.message : "Request failed";
    log(tool, folder, undefined, "error");
    return fail(msg);
  }
}

export function registerTools(server: McpServer, cfg: ImapConfig): void {
  server.registerTool(
    "list_folders",
    { description: "List IMAP folders in the iCloud mailbox.", inputSchema: {}, annotations: { title: "List folders", ...READ_ONLY } },
    () => run("list_folders", undefined, () => listFolders(cfg), (v) => v.length),
  );

  server.registerTool(
    "search_emails",
    {
      description:
        "Search emails (read-only). Newest first. Dates are ISO (YYYY-MM-DD). Full-text search on large folders may be slow; combine with a date range.",
      inputSchema: searchSchema.shape,
      annotations: { title: "Search emails", ...READ_ONLY },
    },
    (args) => {
      const parsed = searchSchema.safeParse(args);
      if (!parsed.success) return fail("Invalid arguments");
      return run("search_emails", parsed.data.folder, () => searchEmails(cfg, parsed.data), (v) => v.length);
    },
  );

  server.registerTool(
    "get_email",
    {
      description: "Read one email by folder and uid (read-only; does not mark as read). Attachments are listed, not read.",
      inputSchema: getEmailSchema.shape,
      annotations: { title: "Get email", ...READ_ONLY },
    },
    (args) => {
      const parsed = getEmailSchema.safeParse(args);
      if (!parsed.success) return fail("Invalid arguments");
      return run("get_email", parsed.data.folder, () => getEmail(cfg, parsed.data), () => 1);
    },
  );
}
