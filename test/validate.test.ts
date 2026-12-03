import { describe, expect, it } from "vitest";
import { isAllowedUser } from "../src/auth";
import { parseOrigin } from "../src/config";
import { getEmailSchema, searchSchema } from "../src/validate";

describe("validation", () => {
  it("applies defaults", () => {
    const r = searchSchema.parse({});
    expect(r).toMatchObject({ folder: "INBOX", limit: 10, unseen_only: false });
  });
  it("rejects limit > 25 and bad dates", () => {
    expect(searchSchema.safeParse({ limit: 26 }).success).toBe(false);
    expect(searchSchema.safeParse({ since: "yesterday" }).success).toBe(false);
    expect(searchSchema.safeParse({ since: "2026-02-31x" }).success).toBe(false);
    expect(searchSchema.safeParse({ since: "2026-01-15" }).success).toBe(true);
  });
  it("rejects non-integer / non-positive uid and big max_chars", () => {
    expect(getEmailSchema.safeParse({ folder: "INBOX", uid: 1.5 }).success).toBe(false);
    expect(getEmailSchema.safeParse({ folder: "INBOX", uid: 0 }).success).toBe(false);
    expect(getEmailSchema.safeParse({ folder: "INBOX", uid: 1, max_chars: 50001 }).success).toBe(false);
    expect(getEmailSchema.safeParse({ folder: "INBOX", uid: 7 }).success).toBe(true);
  });
  it("rejects control chars in folder", () => {
    expect(searchSchema.safeParse({ folder: "IN\r\nBOX" }).success).toBe(false);
  });
});

describe("allowlist", () => {
  it("allows only the configured id", () => {
    expect(isAllowedUser(123, "123")).toBe(true);
    expect(isAllowedUser("123", " 123 ")).toBe(true);
    expect(isAllowedUser(124, "123")).toBe(false);
  });
  it("denies everyone when unconfigured or placeholder", () => {
    expect(isAllowedUser(123, undefined)).toBe(false);
    expect(isAllowedUser(123, "")).toBe(false);
    expect(isAllowedUser(0, "REPLACE_WITH_NUMERIC_GITHUB_ID")).toBe(false);
  });
});

describe("public origin", () => {
  it("accepts only a bare lowercase https origin", () => {
    expect(parseOrigin("https://a.example.workers.dev")).toBe("https://a.example.workers.dev");
    for (const bad of [undefined, "", "not a url", "http://a.example", "https://A.example", "https://a.example/", "https://a.example/mcp"]) {
      expect(parseOrigin(bad)).toBeNull();
    }
  });
});
