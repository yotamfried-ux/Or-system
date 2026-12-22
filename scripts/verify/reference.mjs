import {readFileSync} from "node:fs";
import {join} from "node:path";

// Offline, reproducible rendering of Or's authoritative HTML (design/references/or-momentus-2026-12-11.html).
//
// What is exact:
//   * CSS: the file already embeds the Tailwind v3.4.17 JIT output (the <style> block after <head>), so the
//     Tailwind CDN script is not needed; responsive breakpoints (sm/md/lg/xl), spacing, radii and shadows come
//     from that embedded stylesheet and the file's own <style> blocks, unchanged.
//   * Fonts: Heebo (300–900) and Inter (400–700) — the families and weights the file requests from Google Fonts —
//     are served from the OFL-licensed @fontsource packages (same upstream font files), with their unicode ranges.
//   * The saved palette on <html style="--bg-color…">, markup and inline SVG icons.
// What is substituted (documented, not presented as Or's imagery):
//   * Repository assets the file references by path (the hero <source srcset="/or/hero-squat.webp">, Or's
//     authorized photo) are served from public/ on a local origin, as the file's author intended.
//   * The six <img> tags point to placehold.co. Each request is answered with a local SVG of the URL's own
//     size, background colour, text colour and caption. Displayed size and cropping are set by the CSS classes
//     (h-[340px] / h-28 / h-32, object-cover), so element geometry is unaffected; only the placeholder glyph
//     rendering differs from placehold.co's.
// What is never executed: any <script> (Tailwind CDN, the palette/prototype logic, injected host scripts) or
// inline event handler. All other network requests are aborted.

const FONT_FILES = {heebo:"node_modules/@fontsource/heebo", inter:"node_modules/@fontsource/inter"};
const WEIGHTS = {heebo:[300,400,500,600,700,800,900], inter:[400,500,600,700]};

function fontFaces() {
  return Object.entries(WEIGHTS).flatMap(([family,weights])=>weights.map(w=>
    readFileSync(join(FONT_FILES[family],`${w}.css`),"utf8")
      .replace(/url\(\.\/files\/([^)]+)\)/g,(_,file)=>`url(https://fonts.local/${family}/${file})`)
      .replace(/font-family:\s*'[^']+'/g,`font-family:'${family==="heebo"?"Heebo":"Inter"}'`))).join("\n");
}

function placeholderSvg(url) {
  const u=new URL(url);
  const [size="600x400",bg="DCE8F8",fg="222222"]=u.pathname.split("/").filter(Boolean);
  const [w,h]=size.split("x").map(Number);
  const text=(u.searchParams.get("text")||`${w} × ${h}`).replaceAll("+"," ").replace(/[<&>]/g,"");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`+
    `<rect width="100%" height="100%" fill="#${bg}"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" `+
    `font-family="Heebo,Inter,sans-serif" font-weight="700" font-size="${Math.round(Math.min(w,h)/8)}" fill="#${fg}">${text}</text></svg>`;
}

export function referenceHtml() {
  return readFileSync("design/references/or-momentus-2026-12-11.html","utf8")
    .replace(/<link\b[^>]*>/gi,"")
    .replace("</head>",`<style id="offline-fonts">${fontFaces()}</style></head>`);
}

/** Render one reference screen ("coach" = Today dashboard frame, "landing" = public landing frame) into page. */
export async function reference(page,screen) {
  await page.route("**/*",async route=>{
    const url=route.request().url();
    if(url.startsWith("https://fonts.local/")) {
      const [,family,file]=new URL(url).pathname.split("/");
      if(!FONT_FILES[family]||!/^[a-z0-9-]+\.woff2?$/.test(file)) return route.abort();
      return route.fulfill({body:readFileSync(join(FONT_FILES[family],"files",file)),contentType:file.endsWith("woff2")?"font/woff2":"font/woff"});
    }
    if(url==="https://reference.local/") return route.fulfill({body:referenceHtml(),contentType:"text/html; charset=utf-8",
      // The browser itself refuses the file's scripts and inline handlers.
      headers:{"content-security-policy":"script-src 'none'"}});
    if(url.startsWith("https://reference.local/or/")) {
      const path=new URL(url).pathname;
      if(!/^\/or\/[a-z0-9-]+\.(webp|jpg|png)$/.test(path)) return route.abort();
      return route.fulfill({body:readFileSync(join("public",path)),contentType:"image/"+(path.endsWith("jpg")?"jpeg":path.split(".").pop())});
    }
    if(url.startsWith("https://placehold.co/")) return route.fulfill({body:placeholderSvg(url),contentType:"image/svg+xml"});
    return route.abort();
  });
  await page.goto("https://reference.local/",{waitUntil:"load"});
  await page.evaluate(async id=>{
    const target=document.getElementById(id);
    if(!target) throw Error("Missing reference frame");
    document.body.replaceChildren(target);
    document.body.style.cssText="margin:0;padding:0;background:#f5f5f5";
    Object.assign(target.style,{display:"block",width:"100%",margin:"0 auto",maxWidth:"1440px"});
    await Promise.all([...document.images].map(img=>img.complete?null:new Promise(r=>{img.onload=img.onerror=r;})));
    await document.fonts.ready;
  },screen==="coach"?"landing-preview":"public-landing-card");
  const loaded=await page.evaluate(()=>["Heebo","Inter"].map(f=>[f,document.fonts.check(`700 16px ${f}`,"אב")||document.fonts.check(`700 16px ${f}`)]));
  if(loaded.some(([,ok])=>!ok)) throw Error("Reference fonts did not load offline: "+JSON.stringify(loaded));
}
