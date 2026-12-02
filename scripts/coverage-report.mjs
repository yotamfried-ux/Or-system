// Renders docs/frontend/coverage.json to docs/frontend/coverage-matrix.md with counts per status.
import { readFileSync, writeFileSync } from "node:fs";
const c = JSON.parse(readFileSync("docs/frontend/coverage.json", "utf8"));
const counts = {}; for (const r of c.rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
const lines = [`# Requirement → route → RPC → test coverage (generated ${new Date().toISOString().slice(0, 10)})`, "", c.note, "",
  "| Status | Count |", "|---|---:|", ...Object.entries(counts).map(([k, v]) => `| ${k} | ${v} |`), "",
  "| ID | Requirement | Route(s) | RPC/contract | Slice | Status | Tests |", "|---|---|---|---|---|---|---|",
  ...c.rows.map((r) => `| ${r.id} | ${r.title} | ${r.routes} | ${r.rpcs} | ${r.slice} | ${r.status} | ${(r.tests ?? []).join("<br>") || "—"} |`)];
writeFileSync("docs/frontend/coverage-matrix.md", lines.join("\n") + "\n");
console.log(counts);
