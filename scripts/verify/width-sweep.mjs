import {reference} from "./reference.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  launchBrowser,
  loginAsOwner,
  readOwnerCredentials,
  settlePage,

  VIEWPORT_HEIGHT,
  WIDTHS,
} from "./shared.mjs";

const REF_HTML_PATH = "design/references/or-momentus-2026-12-11.html";

/** Capture full-page screenshots across all required widths and record horizontal overflow metrics. */
async function sweepTarget(page, { name, url, screenshotDir, prepare }) {
  const entries = [];
  await page.setViewportSize({ width: 1440, height: VIEWPORT_HEIGHT });
  if(!url) await reference(page,name.endsWith("coach")?"coach":"landing");
  const res = url?await page.goto(url, { waitUntil: "networkidle" }):null;
  if (url && (!res || res.status() >= 400)) {
    throw new Error(`Screenshot target ${name} (${url}) returned HTTP ${res?.status() ?? "none"}.`);
  }

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
    if (prepare) await prepare(page);
    await settlePage(page);

    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      direction:getComputedStyle(document.body).direction,
      styles:[...document.querySelectorAll("h1,h2,header,section,button,a,figure,table")].map(node=>{
        const css=getComputedStyle(node);
        const {x,y,width,height}=node.getBoundingClientRect();
        return {tag:node.tagName,x,y,width,height,font:css.fontFamily,fontSize:css.fontSize,weight:css.fontWeight,
          padding:css.padding,color:css.color,background:css.backgroundColor,radius:css.borderRadius};
      }),
      scrollHeight: document.documentElement.scrollHeight,
    }));

    const fileName = `${name}-w${width}.png`;
    await page.screenshot({ path: join(screenshotDir, fileName), fullPage: true });
    entries.push({
      target: name,
      width,
      file: fileName,
      overflowPx: Math.max(0, metrics.scrollWidth - metrics.innerWidth),
      scrollHeight: metrics.scrollHeight, direction:metrics.direction,styles:metrics.styles,
    });
  }
  return entries;
}

async function main() {
  const baseUrl = process.env.REVIEW_BASE_URL || "http://127.0.0.1:3100";
  const outDir = resolve(process.env.VERIFY_OUT_DIR || "verify-evidence");
  const screenshotDir = resolve(outDir, "screenshots");
  mkdirSync(screenshotDir, { recursive: true });

  const owner = readOwnerCredentials();

  const browser = await launchBrowser();
  const allCaptures = [];

  try {
    const publicCtx = await browser.newContext({ locale: "he-IL", timezoneId: "Asia/Jerusalem" });
    const publicPage = await publicCtx.newPage();
    allCaptures.push(...await sweepTarget(publicPage, {
      name: "app-landing",
      url: `${baseUrl}/`,
      screenshotDir,
    }));
    await publicCtx.close();

    const coachCtx = await browser.newContext({ locale: "he-IL", timezoneId: "Asia/Jerusalem" });
    const coachPage = await coachCtx.newPage();
    await loginAsOwner(coachPage, baseUrl, owner);
    allCaptures.push(...await sweepTarget(coachPage, {
      name: "app-coach-today",
      url: `${baseUrl}/coach`,
      screenshotDir,
    }));
    await coachCtx.close();

    const refCtx = await browser.newContext({ locale: "he-IL", timezoneId: "Asia/Jerusalem" });
    for(const screen of ["coach","landing"]) {
      allCaptures.push(...await sweepTarget(await refCtx.newPage(),{name:"ref-momentus-"+screen,screenshotDir}));
    }
    await refCtx.close();
  } finally {
    await browser.close();

  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    widths: WIDTHS,
    captureCount: allCaptures.length,
    captures: allCaptures,
  };
  writeFileSync(resolve(screenshotDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  const pairs=["coach","landing"].flatMap(screen=>WIDTHS.map(w=>{
    const app=screen==="coach"?"coach-today":"landing";
    return `<h2>${screen} · ${w}px</h2><div><figure><figcaption>Reference</figcaption><img src="ref-momentus-${screen}-w${w}.png"></figure><figure><figcaption>Application</figcaption><img src="app-${app}-w${w}.png"></figure></div>`;
  }));
  writeFileSync(join(screenshotDir,"index.html"),'<!doctype html><meta charset="utf-8"><title>Momentus</title><style>body{font:16px system-ui}div{display:flex;gap:1rem}figure{margin:0;flex:1}img{width:100%}</style>'+pairs.join(""));
  if(allCaptures.length!==32||allCaptures.some(x=>x.direction!=="rtl"||(x.target.startsWith("app-")&&x.overflowPx>0))) throw Error("RTL, width or capture count failed");
  console.log(`Captured ${allCaptures.length} width-sweep screenshots in ${screenshotDir}.`);
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exitCode = 1;
});
