import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { AuthHandler, isAllowedUser } from "./auth";
import { parseOrigin } from "./config";
import { registerTools } from "./mcp";

type Props = { userId: string };

export class MailMCP extends McpAgent<Env, Record<string, never>, Props> {
  server = new McpServer({ name: "icloud-mail", version: "0.1.0" });

  async init() {
    // Defence in depth: re-check the owner even though /callback already did.
    if (!this.props || !isAllowedUser(this.props.userId, this.env.ALLOWED_USER)) return; // no tools registered
    registerTools(this.server, { user: this.env.ICLOUD_EMAIL, pass: this.env.ICLOUD_APP_PASSWORD });
  }
}

const createProvider = (origin: string) =>
  new OAuthProvider({
    apiRoute: "/mcp",
    apiHandler: MailMCP.serve("/mcp") as any,
    defaultHandler: AuthHandler as any,
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/token",
    clientRegistrationEndpoint: "/register",
    scopesSupported: ["mail:read"],
    requiredScopes: ["mail:read"],
    resourceMetadata: { resource: `${origin}/mcp`, authorization_servers: [origin] },
  });

// Rate limit every request (single owner: a global key is enough and also caps abuse of /register, /token).
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { success } = await env.RATE_LIMITER.limit({ key: "global" });
    if (!success) return new Response("Too Many Requests", { status: 429 });
    const origin = parseOrigin(env.PUBLIC_ORIGIN);
    if (!origin) return new Response("Server not configured", { status: 500 });
    return createProvider(origin).fetch(request, env, ctx);
  },
};
