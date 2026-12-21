import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as axePkg from "@axe-core/playwright";
import { launchBrowser, loginAsOwner, readOwnerCredentials, settlePage, VIEWPORT_HEIGHT } from "./shared.mjs";

const AxeBuilder = axePkg.AxeBuilder ?? axePkg.default?.AxeBuilder ?? axePkg.default ?? axePkg;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const AUDIT_WIDTHS = [390, 1440];

/** Audit a single page at the given viewport width and return structured axe findings. */
async function auditTarget(page, target, url, width) {
  await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
  const res = await page.goto(url, { waitUntil: "networkidle" });
  if (!res || res.status() >= 400) {
    throw new Error(`Axe audit target ${target} (${url}) returned HTTP ${res?.status() ?? "none"}.`);
  }
  await settlePage(page);

  const axe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const violations = axe.violations.map((v) => ({
    id: v.id,
    impact: v.impact ?? "unknown",
    description: v.description,
    help: v.help,
    helpUrl: v.helpUrl,
    nodeCount: v.nodes.length,
    nodes: v.nodes.slice(0, 5).map((n) => ({
      target: n.target,
      failureSummary: n.failureSummary,
    })),
  }));
  return {
    target,
    url: page.url(),
    width,
    passesCount: axe.passes.length,
    incompleteCount: axe.incomplete.length,
    violationCount: violations.length,
    violations,
  };
}

async function main() {
  const baseUrl = process.env.REVIEW_BASE_URL || "http://127.0.0.1:3100";
  const outDir = resolve(process.env.VERIFY_OUT_DIR || "verify-evidence");
  mkdirSync(outDir, { recursive: true });

  const owner = readOwnerCredentials();
  const browser = await launchBrowser();
  const results = [];

  try {
    const publicCtx = await browser.newContext({ locale: "he-IL", timezoneId: "Asia/Jerusalem" });
    const publicPage = await publicCtx.newPage();
    for (const width of AUDIT_WIDTHS) {
      results.push(await auditTarget(publicPage, "landing", `${baseUrl}/`, width));
    }
    await publicCtx.close();

    const coachCtx = await browser.newContext({ locale: "he-IL", timezoneId: "Asia/Jerusalem" });
    const coachPage = await coachCtx.newPage();
    await loginAsOwner(coachPage, baseUrl, owner);
    for (const width of AUDIT_WIDTHS) {
      results.push(await auditTarget(coachPage, "coach-today", `${baseUrl}/coach`, width));
    }
    await coachCtx.close();
  } finally {
    await browser.close();
  }

  const totalViolations = results.reduce((sum, r) => sum + r.violationCount, 0);
  const criticalOrSerious = results.flatMap((r) =>
    r.violations
      .filter((v) => v.impact === "critical" || v.impact === "serious")
      .map((v) => `${r.target}@${r.width}:${v.id}(${v.impact})`),
  );

  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    tags: WCAG_TAGS,
    summary: {
      pagesChecked: results.length,
      totalViolations,
      criticalOrSeriousCount: criticalOrSerious.length,
      criticalOrSerious,
    },
    results,
  };

  const outFile = resolve(outDir, "axe-results.json");
  writeFileSync(outFile, JSON.stringify(report, null, 2) + "\n");
  console.log(`Axe audit wrote ${outFile} (pages=${results.length}, violations=${totalViolations}, criticalOrSerious=${criticalOrSerious.length}).`);

  if (totalViolations > 0) {
    console.error(`WCAG violations detected: ${totalViolations}. See axe-results.json for all impacts.`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exitCode = 1;
});
