import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

// The iPhone draws a list by itself, about 30px high, unless it has the style that takes the drawing off (styles/ds.css).
// Some lists show only once something was chosen, so the source is read and not only the screens.
test("every list on a screen has the style of a list", () => {
  const files = globSync("src/**/*.tsx");
  const lists = files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/<select\b[\s\S]{0,300}?className=(?:"([^"]*)"|\{`([^`]*)`\})|<select\b/g)].map((m) => ({ f, style: m[1] ?? m[2] ?? "none" })));
  expect(lists.length).toBeGreaterThan(10);
  expect(lists.filter((l) => !/\bselect\b/.test(l.style))).toEqual([]);
});
