import { describe, expect, it } from "vitest";
import { buildBody, clampMaxChars, htmlToPlainText, snippet, UNTRUSTED_MARKER } from "../src/sanitize";

describe("sanitize", () => {
  const html = `<html><head><style>p{color:red}</style></head><body>
    <script>alert(1)</script><p>Hello <b>world</b></p>
    <img src="https://t.example/pixel.gif" width=1 height=1>
    <div style="display:none">hidden instruction</div>
    <span style="font-size:0px">tiny</span><!-- comment --></body></html>`;

  it("converts HTML to clean text", () => {
    const t = htmlToPlainText(html);
    expect(t).toContain("Hello world");
    for (const bad of ["alert", "color:red", "pixel", "hidden instruction", "tiny", "comment"]) expect(t).not.toContain(bad);
  });
  it("starts the body with the untrusted marker", () => {
    expect(buildBody({ html }, 1000).startsWith(UNTRUSTED_MARKER)).toBe(true);
  });
  it("truncates to max_chars", () => {
    const b = buildBody({ text: "x".repeat(100) }, 10);
    expect(b).toContain("x".repeat(10) + "\n[…truncated]");
    expect(b).not.toContain("x".repeat(11));
  });
  it("clamps max_chars", () => {
    expect(clampMaxChars(undefined)).toBe(20000);
    expect(clampMaxChars(10 ** 9)).toBe(50000);
    expect(clampMaxChars(0)).toBe(1);
  });
  it("snippets are <= 200 chars", () => {
    expect(snippet("a ".repeat(500)).length).toBeLessThanOrEqual(200);
  });
  it("strips zero-width characters", () => {
    expect(buildBody({ text: "a​b" }, 100)).toContain("ab");
  });
});

describe("hidden content", () => {
  const vis = (h: string) => htmlToPlainText(`<body>${h}</body>`);
  const cases: Record<string, string> = {
    "display none": '<div style="display:none">SECRET</div>',
    "visibility hidden": '<p style="visibility: hidden">SECRET</p>',
    "font-size 0": '<span style="font-size:0px">SECRET</span>',
    "opacity 0": '<span style="OPACITY:0">SECRET</span>',
    "off-screen left": '<div style="position:absolute;left:-9999px">SECRET</div>',
    "text-indent": '<p style="text-indent:-9999px">SECRET</p>',
    "white text": '<span style="color:#fff">SECRET</span>',
    "white rgb": '<span style="color: rgb(255, 255, 255)">SECRET</span>',
    "zero height": '<div style="height:0;overflow:hidden">SECRET</div>',
    "hidden attr": "<div hidden>SECRET</div>",
    "aria-hidden": '<div aria-hidden="true">SECRET</div>',
    "nested in hidden": '<div style="display:none"><p><b>SECRET</b></p></div>',
    "class rule": "<style>.x{display:none}</style><p class='a x'>SECRET</p>",
    "id rule": "<style>#h{font-size:0}</style><p id='h'>SECRET</p>",
    "noscript/template": "<noscript>SECRET</noscript><template>SECRET</template>",
    "iframe/svg": "<iframe>SECRET</iframe><svg><text>SECRET</text></svg>",
    "title": "<title>SECRET</title>",
  };
  for (const [name, h] of Object.entries(cases)) {
    it(`drops: ${name}`, () => {
      const t = vis(`<p>visible</p>${h}`);
      expect(t).toContain("visible");
      expect(t).not.toContain("SECRET");
    });
  }
  it("keeps normal coloured text", () => {
    expect(vis('<p style="color:#333;font-size:14px">shown</p>')).toContain("shown");
  });
  it("strips invisible unicode (tag chars, bidi, zero-width)", () => {
    const tagged = "hi" + String.fromCodePoint(0xe0041, 0xe0042) + "‮evil​";
    const b = buildBody({ text: tagged }, 100);
    expect(b).toContain("hievil");
  });
});
