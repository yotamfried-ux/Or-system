import { authorizeScreen } from "../../scripts/verify/screen.mjs";
// Palette gate (Or's feedback, Dec 2026): Momentus neutrals, blue and lime, colours assigned by role.
// Walks every product screen (the shared review screen list) at its widths and reads the COMPUTED colours of every
// visible element: color, background-color, border colours, SVG fill and stroke. Fails on any hue outside the palette:
//   - neutrals and cream (low chroma)           -> always allowed
//   - blues (hue 190-235)                       -> always allowed
//   - status hues (red / green / amber)         -> only on status elements (urgent / ok / warn / error / danger / alert)
//   - anything else (pink, lilac, purple, yellow, orange, lime...) -> violation
// Photos are not inspected (CSS colours only). The review-only demo bar is skipped.
// Usage: BASE=http://127.0.0.1:3100 node tests/tools/color-audit.mjs   (synthetic review data only; uses fixture login)
import { chromium } from "playwright";
import { reviewScreens } from "../../src/lib/review-screens.ts";
const base = process.env.BASE ?? process.env.REVIEW_BASE_URL ?? "http://127.0.0.1:3100";
const b = await chromium.launch(); const violations = []; let checked = 0;

for (const g of reviewScreens) for (const s of g.items) for (const w of g.widths) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
  const p = await ctx.newPage();
  await authorizeScreen(p,base,g.as); await p.goto(base+s.path); await p.waitForLoadState("networkidle");
  const found = await p.evaluate(() => {
    const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return a < 0.05 ? null : { r, g, b }; };
    const hue = ({ r, g, b }) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; return h < 0 ? h + 360 : h; };
    const verdict = (c, status) => {
      // The exact limes and no others: the landing page keeps its own (§27), and the system has the pair the owner
      // approved on 28.12.2026 (--hi and --hi-2, docs/design/owner-feedback-2026-12-28.md).
      if (["216,233,94", "200,241,105", "230,248,196"].includes(`${c.r},${c.g},${c.b}`)) return null;
      const chroma = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b); if (chroma < 30) return null;
      const h = hue(c); if (h >= 190 && h <= 235) return null;
      const statusHue = h <= 18 || h >= 350 || (h >= 95 && h <= 165) || (h >= 25 && h <= 45);
      if (statusHue && status) return null;
      return `hue ${Math.round(h)} chroma ${chroma}`;
    };
    const out = [];
    for (const el of document.querySelectorAll("body *")) {
      if (el.closest(".review-bar, img, picture, video")) continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none") continue;
      const status = !!el.closest('[class*="urgent"], [class*="ok"], [class*="warn"], [class*="error"], [class*="danger"], [class*="alert"], [role="alert"], .chip--ok, .status-line');
      const props = ["color", "backgroundColor", "borderTopColor", "borderInlineStartColor", "fill", "stroke", "outlineColor"];
      for (const prop of props) {
        if (prop.startsWith("border") && parseFloat(cs.borderTopWidth) === 0 && parseFloat(cs.borderInlineStartWidth) === 0) continue;
        if (prop === "outlineColor" && cs.outlineStyle === "none") continue;
        if ((prop === "fill" || prop === "stroke") && !(el instanceof SVGElement)) continue;
        if (prop === "color" && !el.textContent?.trim() && !(el instanceof SVGElement)) continue;
        const c = parse(cs[prop]); if (!c) continue; const v = verdict(c, status);
        if (v) out.push({ el: `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : ""}`, prop, value: cs[prop], why: v });
      }
    }
    return out;
  });
  checked++;
  const seen = new Set();
  for (const f of found) { const k = f.el + f.prop + f.value; if (seen.has(k)) continue; seen.add(k); violations.push({ screen: `${g.as} ${s.path} @${w}`, ...f }); }
  await ctx.close();
}
await b.close();
for (const v of violations) console.log(`FAIL ${v.screen}  ${v.el}  ${v.prop}=${v.value}  (${v.why})`);
console.log(`colour audit: ${checked} screens, ${violations.length} violations`);
process.exit(violations.length ? 1 : 0);
