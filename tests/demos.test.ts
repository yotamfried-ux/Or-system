import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { demoFor } from "../src/lib/demos";

const dir = "public/exercises/";
const read = (file: string) => [...readFileSync("supabase/migrations/" + file, "utf8").matchAll(/^ {4}\('((?:[^']|'')+)','((?:[^']|'')+)'/gm)].map(m => [m[1], m[2]].map(s => s.replaceAll("''", "'")));
const library = read("20270105120000_exercise_wording.sql"), before = read("20261223190000_starter_exercises.sql");

test("every exercise of the starting library has its own looping GIF and still image", () => {
  expect(library).toHaveLength(121);
  const slugs = library.map(([en, he]) => {
    const slug = demoFor(en, "");
    expect(slug, en).toBeTruthy();
    expect(demoFor("", he), he).toBe(slug);
    return slug!;
  });
  // A program that was sent before the wording changed carries the earlier name.
  expect(before.map(([, he]) => demoFor("", he))).toEqual(slugs);
  expect(new Set(slugs).size).toBe(121);
  expect(readdirSync(dir).sort()).toEqual(slugs.flatMap(s => [s + ".gif", s + ".png"]).sort());
  for (const slug of slugs) {
    const gif = readFileSync(dir + slug + ".gif");
    expect(gif.subarray(0, 6).toString("latin1"), slug).toBe("GIF89a");
    expect(gif.includes("NETSCAPE2.0"), slug + " loops").toBe(true);
    expect(gif.length, slug).toBeLessThan(350 * 1024);
  }
});

test("matching ignores case and spacing, and an unknown exercise has no demonstration", () => {
  expect(demoFor("  goblet   SQUAT ", "")).toBe("goblet-squat");
  expect(demoFor(null, "סקוואט גביע")).toBe("goblet-squat");
  expect(demoFor("Goblet Squat Pulse", "משהו אחר")).toBeNull();
});
