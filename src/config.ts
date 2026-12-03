/** PUBLIC_ORIGIN must be a bare lowercase https origin; anything else is rejected (fail closed). */
export function parseOrigin(value: string | undefined): string | null {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && url.origin === value ? value : null;
}

// Redirect URIs Claude uses for custom connectors (plan §6; re-verify in Anthropic docs before deploy).
export const ALLOWED_REDIRECT_URIS = new Set(["https://claude.ai/api/mcp/auth_callback"]);
