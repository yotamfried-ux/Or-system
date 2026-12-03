// Deterministic structural audit for the OR Figma file, run via the Figma MCP
// `use_figma` tool (Plugin API). The SAME code is used for the V6 baseline and
// the redesign so numbers are comparable. Set SECTION_PREFIX_EXCLUDE to skip
// the catalog and temporary direction sections. Returns a compact JSON summary.
// Limitations: contrast uses the nearest opaque solid ancestor (no blending of
// semi-transparent layers or images); prototype links are NOT readable in this
// runtime (interactivity API unavailable), so navigation is not measured here.
const EXCLUDE = ['00 ·', '15 ·'];
const hex = (c) => c;
function lum(c) { const f = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); }
function ratio(a, b) { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }
function solid(node) { if (!('fills' in node) || node.fills === figma.mixed) return null; const f = (node.fills || []).filter((p) => p.visible !== false && p.type === 'SOLID' && (p.opacity === undefined || p.opacity > 0.95)); return f.length ? f[f.length - 1].color : null; }
function bg(node) { let p = node.parent; while (p && p.type !== 'PAGE') { if (p.type !== 'SECTION') { const c = solid(p); if (c) return c; } p = p.parent; } return { r: 1, g: 1, b: 1 }; }
const HEB = /[֐-׿]/;
const sections = figma.currentPage.children.filter((n) => n.type === 'SECTION' && !EXCLUDE.some((x) => n.name.startsWith(x)));
const frames = [];
for (const s of sections) for (const c of s.children) if (c.type === 'FRAME') frames.push(c);
const keys = {}; let dupKeys = 0;
const m = { frames: frames.length, texts: 0, textStyled: 0, fonts: {}, fontSizes: new Set(), radii: new Set(), contrastChecked: 0, contrastFail: 0, contrastFailSamples: [], rtlIssues: 0, rtlSamples: [], actions: 0, actionsUnder44: 0, actionUnderSamples: [], instances: 0, mainComponents: new Set(), solidFills: 0, boundFills: 0, overflow: 0, overflowSamples: [], effectsDistinct: new Set() };
for (const fr of frames) {
  const parts = fr.name.split(' / '); const key = parts.length >= 3 ? parts[1] + '/' + parts[2] : fr.name;
  if (keys[key]) dupKeys++; keys[key] = 1;
  for (const ch of fr.children) { if (!ch.visible) continue; const b = ch.absoluteBoundingBox, fb = fr.absoluteBoundingBox; if (b && fb && fr.clipsContent === false && (b.x < fb.x - 1 || b.y < fb.y - 1 || b.x + b.width > fb.x + fb.width + 1 || b.y + b.height > fb.y + fb.height + 1)) { m.overflow++; if (m.overflowSamples.length < 5) m.overflowSamples.push(fr.name + ' > ' + ch.name); } }
  const nodes = fr.findAll(() => true);
  for (const n of nodes) {
    if (!n.visible) continue;
    if ('cornerRadius' in n && typeof n.cornerRadius === 'number' && n.cornerRadius > 0) m.radii.add(Math.round(n.cornerRadius));
    if ('effects' in n && n.effects && n.effects.length) m.effectsDistinct.add(JSON.stringify(n.effects.map((e) => [e.type, e.radius])));
    if ('fills' in n && n.fills !== figma.mixed && n.type !== 'TEXT') for (const p of n.fills || []) if (p.type === 'SOLID' && p.visible !== false) { m.solidFills++; if (p.boundVariables && p.boundVariables.color) m.boundFills++; }
    if (n.type === 'INSTANCE') { m.instances++; const mc = n.mainComponent; if (mc) m.mainComponents.add((mc.parent && mc.parent.type === 'COMPONENT_SET' ? mc.parent.name : mc.name)); const nm = mc ? (mc.parent && mc.parent.type === 'COMPONENT_SET' ? mc.parent.name : mc.name) : ''; if (/Action|Button|Field|Nav/i.test(nm)) { m.actions++; if (n.width < 44 || n.height < 44) { m.actionsUnder44++; if (m.actionUnderSamples.length < 5) m.actionUnderSamples.push(fr.name + ' > ' + n.name + ' ' + Math.round(n.width) + 'x' + Math.round(n.height)); } } }
    if (n.type === 'TEXT') {
      m.texts++; if (n.textStyleId && n.textStyleId !== figma.mixed) m.textStyled++;
      const fn = n.fontName !== figma.mixed ? n.fontName.family : 'mixed'; m.fonts[fn] = (m.fonts[fn] || 0) + 1;
      if (n.fontSize !== figma.mixed) m.fontSizes.add(n.fontSize);
      const c = solid(n);
      if (c && n.characters.trim().length) { m.contrastChecked++; const large = n.fontSize !== figma.mixed && (n.fontSize >= 24 || (n.fontSize >= 18.66 && n.fontName !== figma.mixed && /Bold|Black|SemiBold/.test(n.fontName.style))); const r = ratio(c, bg(n)); if (r < (large ? 3 : 4.5)) { m.contrastFail++; if (m.contrastFailSamples.length < 8) m.contrastFailSamples.push(fr.name.split(' / ').slice(1, 3).join('/') + ' "' + n.characters.slice(0, 20) + '" ' + r.toFixed(2)); } }
      const multiline = n.height > n.fontSize * 1.9;
      if (HEB.test(n.characters) && n.textAlignHorizontal === 'LEFT' && (multiline || n.textAutoResize !== 'WIDTH_AND_HEIGHT')) { m.rtlIssues++; if (m.rtlSamples.length < 5) m.rtlSamples.push(fr.name.split(' / ').slice(1, 3).join('/') + ' "' + n.characters.slice(0, 20) + '"'); }
    }
  }
}
return {
  frames: m.frames, duplicateScreenKeys: dupKeys, texts: m.texts, textStylePct: +(100 * m.textStyled / Math.max(1, m.texts)).toFixed(1), fonts: m.fonts,
  distinctFontSizes: m.fontSizes.size, distinctRadii: m.radii.size, radii: [...m.radii].sort((a, b) => a - b), distinctEffects: m.effectsDistinct.size,
  contrast: { checked: m.contrastChecked, fail: m.contrastFail, samples: m.contrastFailSamples },
  rtl: { issues: m.rtlIssues, samples: m.rtlSamples },
  touch: { dsActions: m.actions, under44: m.actionsUnder44, samples: m.actionUnderSamples },
  designSystem: { instances: m.instances, distinctMainComponents: m.mainComponents.size, solidFills: m.solidFills, boundFillPct: +(100 * m.boundFills / Math.max(1, m.solidFills)).toFixed(1) },
  overflow: { count: m.overflow, samples: m.overflowSamples },
};
