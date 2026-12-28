import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import postcss, { type Container, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

// Reported by the owner: buttons moved when pressed, and on a phone kept their hover colour after the finger left.
const files = execSync("git ls-files 'src/**/*.css'", { encoding: "utf8" }).trim().split("\n");
const rules = files.flatMap(file => {
  const found: { file: string; rule: Rule }[] = [];
  postcss.parse(readFileSync(file, "utf8")).walkRules(rule => { found.push({ file, rule }); });
  return found;
});
const guarded = (rule: Rule) => {
  for (let p = rule.parent as Container | undefined; p; p = p.parent as Container | undefined)
    if (p.type === "atrule" && /hover:\s*hover/.test((p as unknown as { params: string }).params)) return true;
  return false;
};
const name = ({ file, rule }: { file: string; rule: Rule }) => `${file}: ${rule.selector}`;

describe("controls stay put", () => {
  it("reads the style sheets", () => expect(rules.length).toBeGreaterThan(1000));
  it("a pressed control never moves or changes size", () => {
    expect(rules.filter(({ rule }) => /:active/.test(rule.selector) &&
      rule.nodes.some(n => n.type === "decl" && /^(transform|scale|translate|margin|padding|top|height|width)/.test(n.prop) && n.value !== "none")).map(name)).toEqual([]);
  });
  it("a hover colour exists only where there is a pointer, so it cannot stick after a touch", () => {
    expect(rules.filter(({ rule }) => /:hover/.test(rule.selector) && !guarded(rule)).map(name)).toEqual([]);
  });
});
