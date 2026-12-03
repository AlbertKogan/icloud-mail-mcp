// GitHub OAuth as the identity step, using the library's consent/upstream helpers.
// Only one account (numeric GitHub id in ALLOWED_USER) ever gets an authorization code.
import type { OAuthHelpers, ConsentDescription } from "@cloudflare/workers-oauth-provider";
import { ALLOWED_REDIRECT_URIS } from "./config";

export interface AuthEnv extends Env {
  OAUTH_PROVIDER: OAuthHelpers;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const forbidden = () => new Response("Forbidden", { status: 403 });

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

/** Empty/placeholder config denies everyone. */
export function isAllowedUser(id: number | string, allowed: string | undefined): boolean {
  if (!allowed || !/^\d+$/.test(allowed.trim())) return false;
  return safeEqual(String(id), allowed.trim());
}

async function s256(verifier: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return btoa(String.fromCharCode(...d)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function consentPage(d: ConsentDescription, handle: string): string {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Authorize connector</title>
<body style="font-family:system-ui;max-width:30rem;margin:4rem auto;padding:0 1rem">
<h1>Allow ${esc(d.clientName)} to read your iCloud mail?</h1>
<p>Read-only: folders, search, reading messages. Access is sent to <strong>${esc(d.redirectHost)}</strong>.</p>
<form method="post"><input type="hidden" name="handle" value="${esc(handle)}">
<button name="decision" value="approve">Allow</button> <button name="decision" value="deny">Deny</button></form></body>`;
}

export const AuthHandler = {
  async fetch(req: Request, env: AuthEnv): Promise<Response> {
    const url = new URL(req.url);
    const oauth = env.OAUTH_PROVIDER;
    try {
      if (url.pathname === "/authorize" && req.method === "GET") {
        const request = await oauth.parseAuthRequest(req);
        if (!ALLOWED_REDIRECT_URIS.has(request.redirectUri)) return forbidden();
        const details = await oauth.describeConsent(request);
        const consent = await oauth.beginConsent(request);
        consent.headers.set("Content-Type", "text/html; charset=utf-8");
        return new Response(consentPage(details, consent.handle), { headers: consent.headers });
      }

      if (url.pathname === "/authorize" && req.method === "POST") {
        const form = await req.formData();
        const handle = String(form.get("handle") ?? "");
        if (form.get("decision") !== "approve") {
          const denied = await oauth.denyConsent(req, handle);
          return new Response(null, { status: 302, headers: denied.headers });
        }
        const approved = await oauth.approveConsent(req, handle);
        if (!ALLOWED_REDIRECT_URIS.has(approved.request.redirectUri)) return forbidden();
        const verifier = crypto.randomUUID() + crypto.randomUUID();
        const { state, headers } = await oauth.beginUpstream(approved.request, {
          data: { verifier },
          headers: approved.headers,
        });
        const gh = new URL("https://github.com/login/oauth/authorize");
        gh.search = new URLSearchParams({
          client_id: env.OAUTH_CLIENT_ID,
          redirect_uri: new URL("/callback", req.url).href,
          scope: "read:user",
          state,
          code_challenge: await s256(verifier),
          code_challenge_method: "S256",
        }).toString();
        headers.set("Location", gh.href);
        return new Response(null, { status: 302, headers });
      }

      if (url.pathname === "/callback" && req.method === "GET") {
        const { request: original, data, headers } = await oauth.finishUpstream<{ verifier: string }>(req);
        const code = url.searchParams.get("code");
        if (url.searchParams.get("error") || !code) return forbidden();

        const tokRes = await fetch("https://github.com/login/oauth/access_token", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            client_id: env.OAUTH_CLIENT_ID,
            client_secret: env.OAUTH_CLIENT_SECRET,
            code,
            redirect_uri: new URL("/callback", req.url).href,
            code_verifier: data.verifier,
          }),
        });
        const tok = (await tokRes.json().catch(() => ({}))) as { access_token?: string };
        if (!tokRes.ok || !tok.access_token) return new Response("Authentication failed", { status: 400 });

        const userRes = await fetch("https://api.github.com/user", {
          headers: {
            Authorization: `Bearer ${tok.access_token}`,
            "User-Agent": "icloud-mail-mcp",
            Accept: "application/vnd.github+json",
          },
        });
        const user = (await userRes.json().catch(() => ({}))) as { id?: number };
        if (!userRes.ok || typeof user.id !== "number") return new Response("Authentication failed", { status: 400 });

        // Allowlist: anyone else gets 403 and no authorization code is issued.
        if (!isAllowedUser(user.id, env.ALLOWED_USER)) return forbidden();

        const { redirectTo } = await oauth.completeAuthorization({
          request: original,
          userId: String(user.id),
          metadata: {},
          scope: original.scope,
          props: { userId: String(user.id) }, // GitHub token deliberately not retained
        });
        headers.set("Location", redirectTo);
        return new Response(null, { status: 302, headers });
      }
    } catch {
      return new Response("Request failed", { status: 400 });
    }
    return new Response("Not found", { status: 404 });
  },
};
