// E01 gate: every table and public RPC created by migrations must appear in
// docs/legal/data-inventory.md (in backticks). Exit 1 lists anything unmapped.
import { readFileSync, readdirSync } from "node:fs";

const dir = "supabase/migrations";
const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(`${dir}/${f}`, "utf8")).join("\n");
const doc = readFileSync("docs/legal/data-inventory.md", "utf8");
const tables = [...sql.matchAll(/create table (public|or_private)\.([a-z_]+)/g)].map((m) => `${m[1]}.${m[2]}`);
const rpcs = [...sql.matchAll(/create (?:or replace )?function public\.([a-z0-9_]+)/g)].map((m) => m[1]);
const missing = [...new Set([...tables, ...rpcs])].filter((name) => !doc.includes("`" + name + "`"));
if (missing.length) {
  console.error(`Unmapped in data inventory: ${missing.join(", ")}`);
  process.exit(1);
}
console.log(`Data inventory covers ${new Set(tables).size} tables and ${new Set(rpcs).size} public functions.`);
