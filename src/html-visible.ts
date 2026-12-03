// Allowlist-style HTML cleaning: keep only content a human reader would see.
// Anything not provably visible is dropped. Runs before html-to-text.
import render from "dom-serializer";
import { type AnyNode, type Element, isTag } from "domhandler";
import { getChildren, removeElement } from "domutils";
import { parseDocument } from "htmlparser2";

// Elements whose content is never shown as message text.
const DROP_TAGS = new Set([
  "script", "style", "template", "noscript", "head", "title", "meta", "link", "base",
  "iframe", "frame", "frameset", "object", "embed", "applet", "svg", "math", "canvas",
  "img", "picture", "video", "audio", "source", "track", "map", "area",
  "input", "button", "select", "textarea", "datalist", "option", "form", "dialog", "slot",
]);

// Inline-style declarations that hide text or move it out of view.
function styleHides(style: string): boolean {
  const decls = new Map<string, string>();
  for (const part of style.toLowerCase().replace(/\/\*[\s\S]*?\*\//g, "").split(";")) {
    const i = part.indexOf(":");
    if (i > 0) decls.set(part.slice(0, i).trim(), part.slice(i + 1).replace(/!important/g, "").trim());
  }
  return declsHide(decls);
}

const num = (v: string | undefined): number | null => {
  const m = v?.match(/^(-?\d*\.?\d+)/);
  return m ? parseFloat(m[1]) : null;
};
const WHITE = /^(#f{3}|#f{6}|#f{8}|white|transparent|rgba?\(\s*255\s*,\s*255\s*,\s*255\b.*|rgba\(.*,\s*0(\.0+)?\s*\))$/;

function declsHide(d: Map<string, string>): boolean {
  if (d.get("display") === "none") return true;
  const vis = d.get("visibility");
  if (vis === "hidden" || vis === "collapse") return true;
  const op = num(d.get("opacity"));
  if (op !== null && op < 0.1) return true;
  const fs = num(d.get("font-size"));
  if (fs !== null && fs < 4) return true; // 0-3px/pt/em text
  for (const k of ["width", "height", "max-width", "max-height"]) {
    if (num(d.get(k)) === 0 && d.get("overflow") !== "visible") return true;
  }
  if (d.get("overflow") === "hidden" && (num(d.get("height")) === 0 || num(d.get("max-height")) === 0)) return true;
  const ti = num(d.get("text-indent"));
  if (ti !== null && Math.abs(ti) >= 500) return true;
  for (const k of ["left", "right", "top", "bottom", "margin-left", "margin-top"]) {
    const n = num(d.get(k));
    if (n !== null && n <= -200) return true;
  }
  if ((d.get("position") === "absolute" || d.get("position") === "fixed") && ["left", "top", "right", "bottom"].some((k) => (num(d.get(k)) ?? 0) <= -200)) return true;
  const clip = d.get("clip") ?? "";
  if (/rect\(\s*0/.test(clip) || d.get("clip-path")?.startsWith("inset(100%")) return true;
  const color = d.get("color");
  if (color && WHITE.test(color.replace(/\s+/g, " "))) return true; // white-on-white / transparent text
  const ls = d.get("line-height");
  if (num(ls) === 0) return true;
  return false;
}

/** Collect simple selectors (.class, #id, tag) from <style> rules that hide content. */
function hidingSelectors(root: AnyNode[]): { classes: Set<string>; ids: Set<string> } {
  const classes = new Set<string>();
  const ids = new Set<string>();
  const css: string[] = [];
  const walk = (nodes: AnyNode[]) => {
    for (const n of nodes) {
      if (isTag(n)) {
        if (n.name === "style") css.push(getChildren(n).map((c) => ("data" in c ? String(c.data) : "")).join(""));
        walk(n.children);
      }
    }
  };
  walk(root);
  const text = css.join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of text.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const decls = new Map<string, string>();
    for (const part of m[2].toLowerCase().split(";")) {
      const i = part.indexOf(":");
      if (i > 0) decls.set(part.slice(0, i).trim(), part.slice(i + 1).replace(/!important/g, "").trim());
    }
    if (!declsHide(decls)) continue;
    for (const sel of m[1].split(",")) {
      const s = sel.trim();
      const c = s.match(/^(?:[a-z0-9]+)?\.([\w-]+)$/i);
      const i = s.match(/^(?:[a-z0-9]+)?#([\w-]+)$/i);
      if (c) classes.add(c[1]);
      if (i) ids.add(i[1]);
    }
  }
  return { classes, ids };
}

function isHidden(el: Element, hide: { classes: Set<string>; ids: Set<string> }): boolean {
  if (DROP_TAGS.has(el.name)) return true;
  const a = el.attribs;
  if ("hidden" in a) return true;
  if (a["aria-hidden"]?.toLowerCase() === "true") return true;
  if (a.type?.toLowerCase() === "hidden") return true;
  if (a.style && styleHides(a.style)) return true;
  if (a.id && hide.ids.has(a.id)) return true;
  if (a.class && a.class.split(/\s+/).some((c) => hide.classes.has(c))) return true;
  return false;
}

export function keepVisibleHtml(html: string): string {
  const doc = parseDocument(html, { decodeEntities: true });
  const hide = hidingSelectors(doc.children);
  const prune = (nodes: AnyNode[]) => {
    for (const n of [...nodes]) {
      if (isTag(n)) {
        if (isHidden(n, hide)) removeElement(n);
        else prune(n.children);
      } else if (n.type === "comment" || n.type === "directive" || n.type === "cdata") {
        removeElement(n as never);
      }
    }
  };
  prune(doc.children);
  return render(doc);
}
