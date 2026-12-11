import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  launchBrowser,
  loginAsOwner,
  readOwnerCredentials,
  settlePage,
  startHtmlServer,
  VIEWPORT_HEIGHT,
  WIDTHS,
} from "./shared.mjs";

const REF_HTML_PATH = "design/references/or-momentus-2026-12-11.html";

/** Capture full-page screenshots across all required widths and record horizontal overflow metrics. */
async function sweepTarget(page, { name, url, screenshotDir, prepare }) {
  const entries = [];
  await page.setViewportSize({ width: 1440, height: VIEWPORT_HEIGHT });
  const res = await page.goto(url, { waitUntil: "networkidle" });
  if (!res || res.status() >= 400) {
    throw new Error(`Screenshot target ${name} (${url}) returned HTTP ${res?.status() ?? "none"}.`);
  }

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
    if (prepare) await prepare(page);
    await settlePage(page);

    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
    }));

    const fileName = `${name}-w${width}.png`;
    await page.screenshot({ path: join(screenshotDir, fileName), fullPage: true });
    entries.push({
      target: name,
      width,
      file: fileName,
      overflowPx: Math.max(0, metrics.scrollWidth - metrics.innerWidth),
      scrollHeight: metrics.scrollHeight,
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
  const refServer = await startHtmlServer(REF_HTML_PATH);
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
    const refPage = await refCtx.newPage();
    allCaptures.push(...await sweepTarget(refPage, {
      name: "ref-momentus-coach",
      url: refServer.url,
      screenshotDir,
      prepare: async (p) => {
        await p.locator("#tab-btn-coach").click();
        await p.locator("#live-website-section").waitFor({ state: "visible" });
      },
    }));
    allCaptures.push(...await sweepTarget(refPage, {
      name: "ref-momentus-landing",
      url: refServer.url,
      screenshotDir,
      prepare: async (p) => {
        await p.locator("#tab-btn-landing").click();
        await p.locator("#public-landing-card").waitFor({ state: "visible" });
      },
    }));
    await refCtx.close();
  } finally {
    await browser.close();
    await refServer.close();
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    widths: WIDTHS,
    captureCount: allCaptures.length,
    captures: allCaptures,
  };
  writeFileSync(resolve(screenshotDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Captured ${allCaptures.length} width-sweep screenshots in ${screenshotDir}.`);
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exitCode = 1;
});
