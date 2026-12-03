// From docs/frontend/research/visual-research-v2.md §2 (research agent); used to verify each variant moves its target metrics.
// In-page visual measurement. Exported as a string-evaluable function: measure(opts) -> object
// All geometry in CSS px, document coordinates. Grid mask cell = 8px for union areas.
module.exports = function measure() {
  const VW = document.documentElement.clientWidth, VH = window.innerHeight;
  const DH = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
  const CELL = 8, GW = Math.ceil(VW / CELL), GH = Math.ceil(DH / CELL);
  const sx = window.scrollX, sy = window.scrollY;
  const mkMask = () => new Uint8Array(GW * GH);
  const paint = (mask, r) => {
    const x0 = Math.max(0, Math.floor((r.left + sx) / CELL)), x1 = Math.min(GW, Math.ceil((r.right + sx) / CELL));
    const y0 = Math.max(0, Math.floor((r.top + sy) / CELL)), y1 = Math.min(GH, Math.ceil((r.bottom + sy) / CELL));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mask[y * GW + x] = 1;
  };
  const cover = (mask, yMaxPx) => { // share of cells covered (all, and first viewport)
    let all = 0, fv = 0; const fvRows = Math.min(GH, Math.ceil(VH / CELL));
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) if (mask[y * GW + x]) { all++; if (y < fvRows) fv++; }
    return { full: all / (GW * GH), firstViewport: fv / (GW * fvRows) };
  };
  const visible = (el, st) => {
    if (st.display === "none" || st.visibility === "hidden" || parseFloat(st.opacity) === 0) return false;
    const r = el.getBoundingClientRect(); return r.width >= 1 && r.height >= 1;
  };
  const parseRGBA = (c) => { const m = c && c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const hsl = ({ r, g, b }) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; const d = mx - mn; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)); let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return { h, s, l }; };
  const hex = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

  const all = [...document.querySelectorAll("body *")];
  const textMask = mkMask(), mediaMask = mkMask(), photoMask = mkMask(), svgMask = mkMask(), contentMask = mkMask(), cardMask = mkMask();
  const sizeChars = new Map(); const families = new Map(); const weights = new Map();
  let maxFont = 0, maxFontText = "";
  const lineLens = [];
  const colorsText = new Map(), colorsBg = new Map();
  const surfaces = new Map(); const surfaceEls = [];
  let svgIllus = 0, svgIcons = 0, imgs = 0, bgImgs = 0, videos = 0, canvases = 0;
  const leafCandidates = [];
  const fvRect = { top: 0, bottom: VH };
  const inFV = (r) => r.bottom + sy > 0 && r.top + sy < VH;

  for (const el of all) {
    const st = getComputedStyle(el);
    if (!visible(el, st)) continue;
    const r = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();
    if (el.closest("svg") && tag !== "svg") continue;
    // media
    const isImg = tag === "img" || tag === "picture" || tag === "video" || tag === "canvas" || tag === "iframe";
    const bgImg = st.backgroundImage && /url\(/.test(st.backgroundImage);
    if (tag === "img") imgs++; if (tag === "video") videos++; if (tag === "canvas") canvases++;
    if (isImg && tag !== "picture") { paint(mediaMask, r); paint(photoMask, r); paint(contentMask, r); leafCandidates.push({ kind: tag, r }); }
    if (bgImg) { bgImgs++; paint(mediaMask, r); paint(photoMask, r); paint(contentMask, r); leafCandidates.push({ kind: "bg-image", r }); }
    if (tag === "svg") {
      if (r.width >= 48 && r.height >= 48) { svgIllus++; paint(mediaMask, r); paint(svgMask, r); paint(contentMask, r); leafCandidates.push({ kind: "svg", r }); }
      else { svgIcons++; paint(contentMask, r); }
      continue;
    }
    // form controls count as content
    if (/^(input|select|textarea|button)$/.test(tag)) paint(contentMask, r);
    // text nodes directly inside
    let direct = "";
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) direct += n.textContent.replace(/\s+/g, " ");
    direct = direct.trim();
    if (direct) {
      const fs = Math.round(parseFloat(st.fontSize));
      sizeChars.set(fs, (sizeChars.get(fs) || 0) + direct.length);
      const fam = st.fontFamily.split(",")[0].replace(/["']/g, "").trim();
      families.set(fam, (families.get(fam) || 0) + direct.length);
      weights.set(st.fontWeight, (weights.get(st.fontWeight) || 0) + direct.length);
      if (fs > maxFont && direct.length >= 2) { maxFont = fs; maxFontText = direct.slice(0, 40); }
      const c = parseRGBA(st.color); if (c && c.a > 0.1) { const k = hex(c); colorsText.set(k, (colorsText.get(k) || 0) + direct.length); }
      // text rects
      const rects = [];
      for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); for (const rr of rg.getClientRects()) if (rr.width > 0 && rr.height > 0) rects.push(rr); }
      for (const rr of rects) { paint(textMask, rr); paint(contentMask, rr); }
      // line length for running text blocks
      const full = el.innerText ? el.innerText.replace(/\s+/g, " ").trim() : direct;
      if (full.length >= 60 && /^(p|li|dd|blockquote|div|span|h[1-6]|figcaption|label|td)$/.test(tag) && fs <= 22) {
        const tops = new Set(); const rg = document.createRange(); rg.selectNodeContents(el);
        for (const rr of rg.getClientRects()) if (rr.width > 2 && rr.height > 2) tops.add(Math.round(rr.top / 4));
        const lines = Math.max(1, tops.size);
        if (el.querySelector("p,li,div,h1,h2,h3,h4") === null) lineLens.push(full.length / lines);
      }
      const box = rects.reduce((a, b) => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) }), { left: 1e9, top: 1e9, right: -1e9, bottom: -1e9 });
      if (rects.length) leafCandidates.push({ kind: "text:" + tag, r: { ...box, width: box.right - box.left, height: box.bottom - box.top }, text: direct.slice(0, 30), fs });
    }
    // surfaces
    const bg = parseRGBA(st.backgroundColor);
    const hasBg = bg && bg.a > 0.05;
    const bw = ["Top", "Right", "Bottom", "Left"].map((s) => parseFloat(st["border" + s + "Width"]) && st["border" + s + "Style"] !== "none" ? 1 : 0);
    const hasBorder = bw.some(Boolean);
    const hasShadow = st.boxShadow && st.boxShadow !== "none";
    const area = r.width * r.height;
    if (hasBg) { const k = hex(bg); colorsBg.set(k, (colorsBg.get(k) || 0) + area); }
    if ((hasBg || hasBorder || hasShadow || bgImg) && area >= 2000 && tag !== "html" && tag !== "body") {
      const key = [hasBg ? hex(bg) + (bg.a < 1 ? "/" + bg.a.toFixed(2) : "") : "-", hasBorder ? bw.join("") + ":" + st.borderTopColor : "-", st.borderRadius, hasShadow ? "sh" : "-", bgImg ? "img" : ""].join("|");
      surfaces.set(key, (surfaces.get(key) || 0) + 1);
      surfaceEls.push({ el, key, r, hasBorder, hasShadow, hasBg, radius: parseFloat(st.borderTopLeftRadius) || 0 });
      if (hasBg && area < VW * VH * 0.9) leafCandidates.push({ kind: "surface", r, key });
    }
  }
  // card-in-grid repeats: sibling groups (>=3) sharing same surface key, with border or shadow or radius>=8, similar widths
  const byParent = new Map();
  for (const s of surfaceEls) { if (!(s.hasBorder || s.hasShadow || (s.hasBg && s.radius >= 8))) continue; const p = s.el.parentElement; if (!p) continue; const k = s.key; const g = byParent.get(p) || new Map(); if (!g.has(k)) g.set(k, []); g.get(k).push(s); byParent.set(p, g); }
  let cardGroups = 0, cardCount = 0;
  for (const [, g] of byParent) for (const [, list] of g) {
    if (list.length < 3) continue;
    const ws = list.map((s) => s.r.width); const mean = ws.reduce((a, b) => a + b, 0) / ws.length;
    const similar = ws.every((w) => Math.abs(w - mean) / mean < 0.15);
    // also allow equal heights rows (list rows) -> still counts as repeated surface module
    if (!similar) continue;
    cardGroups++; cardCount += list.length; for (const s of list) paint(cardMask, s.r);
  }
  // largest single element in first viewport: among content leaves (text block, media, svg, surface panel < 90% viewport)
  const fvArea = VW * VH;
  let best = null;
  for (const c of leafCandidates) {
    const r = c.r; const top = Math.max(0, r.top + sy), bottom = Math.min(VH, r.bottom + sy), left = Math.max(0, r.left), right = Math.min(VW, r.right);
    if (bottom <= top || right <= left) continue;
    const a = (bottom - top) * (right - left);
    if (!best || a > best.a) best = { a, kind: c.kind, text: c.text || c.key || "" };
  }
  let bestMedia = null;
  for (const c of leafCandidates) { if (!/^(img|video|canvas|iframe|bg-image|svg)$/.test(c.kind)) continue; const r = c.r; const top = Math.max(0, r.top + sy), bottom = Math.min(VH, r.bottom + sy), left = Math.max(0, r.left), right = Math.min(VW, r.right); if (bottom <= top || right <= left) continue; const a = (bottom - top) * (right - left); if (!bestMedia || a > bestMedia.a) bestMedia = { a, kind: c.kind }; }
  let bestText = null;
  for (const c of leafCandidates) { if (!/^text:/.test(c.kind)) continue; const r = c.r; const top = Math.max(0, r.top + sy), bottom = Math.min(VH, r.bottom + sy), left = Math.max(0, r.left), right = Math.min(VW, r.right); if (bottom <= top || right <= left) continue; const a = (bottom - top) * (right - left); if (!bestText || a > bestText.a) bestText = { a, text: c.text, fs: c.fs }; }

  // body size = font size with most characters
  let body = 16, bodyChars = -1; for (const [s, n] of sizeChars) if (n > bodyChars) { body = s; bodyChars = n; }
  const totalChars = [...sizeChars.values()].reduce((a, b) => a + b, 0);
  const sizesSig = [...sizeChars.entries()].filter(([, n]) => n / totalChars >= 0.005).map(([s]) => s).sort((a, b) => a - b);
  const famList = [...families.entries()].sort((a, b) => b[1] - a[1]).map(([f, n]) => ({ family: f, shareChars: +(n / totalChars).toFixed(3) }));
  const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const colorStats = (m, weightTotal) => { const arr = [...m.entries()].sort((a, b) => b[1] - a[1]); const sig = arr.filter(([, w]) => w / weightTotal >= 0.005); const sats = sig.map(([h]) => { const c = parseRGBA("rgb(" + parseInt(h.slice(1, 3), 16) + "," + parseInt(h.slice(3, 5), 16) + "," + parseInt(h.slice(5, 7), 16) + ")"); return hsl(c).s; }); return { distinct: arr.length, significant: sig.length, top: sig.slice(0, 8).map(([h, w]) => [h, +(w / weightTotal).toFixed(3)]), satMin: sats.length ? +Math.min(...sats).toFixed(2) : null, satMax: sats.length ? +Math.max(...sats).toFixed(2) : null }; };
  const bgTotal = [...colorsBg.values()].reduce((a, b) => a + b, 0) || 1;
  const textTotal = [...colorsText.values()].reduce((a, b) => a + b, 0) || 1;
  const sur = [...surfaces.entries()].sort((a, b) => b[1] - a[1]);
  const c = (m) => cover(m);
  const contentCov = c(contentMask);
  return {
    viewport: [VW, VH], docHeight: DH,
    type: {
      bodyPx: body, maxPx: maxFont, maxText: maxFontText, scaleRatio: +(maxFont / body).toFixed(2),
      distinctSizesAll: sizeChars.size, distinctSizesSignificant: sizesSig.length, sizesSignificant: sizesSig,
      distinctFamilies: families.size, families: famList.slice(0, 6),
      weights: [...weights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w, n]) => [w, +(n / totalChars).toFixed(3)]),
      totalChars,
    },
    firstViewport: {
      largestElementShare: best ? +(best.a / fvArea).toFixed(3) : 0, largestElementKind: best ? best.kind : null, largestElementLabel: best ? best.text : null,
      largestMediaShare: bestMedia ? +(bestMedia.a / fvArea).toFixed(3) : 0, largestMediaKind: bestMedia ? bestMedia.kind : null,
      largestTextBlockShare: bestText ? +(bestText.a / fvArea).toFixed(3) : 0, largestTextBlockFs: bestText ? bestText.fs : null,
    },
    imagery: {
      mediaShareFull: +c(mediaMask).full.toFixed(3), mediaShareFirstViewport: +c(mediaMask).firstViewport.toFixed(3),
      rasterShareFull: +c(photoMask).full.toFixed(3), rasterShareFirstViewport: +c(photoMask).firstViewport.toFixed(3),
      svgIllustrationShareFull: +c(svgMask).full.toFixed(3), svgIllustrationShareFirstViewport: +c(svgMask).firstViewport.toFixed(3),
      counts: { img: imgs, bgImage: bgImgs, video: videos, canvas: canvases, svgIllustrationGE48: svgIllus, svgIconLT48: svgIcons },
    },
    surfaces: { distinctTreatments: surfaces.size, instances: surfaceEls.length, top: sur.slice(0, 8) },
    cardGrid: { groups: cardGroups, cards: cardCount, shareFull: +c(cardMask).full.toFixed(3), shareFirstViewport: +c(cardMask).firstViewport.toFixed(3) },
    whitespace: { ratioFull: +(1 - contentCov.full).toFixed(3), ratioFirstViewport: +(1 - contentCov.firstViewport).toFixed(3), textCoverFull: +c(textMask).full.toFixed(3) },
    lineLength: { blocks: lineLens.length, medianChars: lineLens.length ? +med(lineLens).toFixed(1) : null, meanChars: lineLens.length ? +(lineLens.reduce((a, b) => a + b, 0) / lineLens.length).toFixed(1) : null },
    colorDom: { text: colorStats(colorsText, textTotal), background: colorStats(colorsBg, bgTotal) },
  };
};
