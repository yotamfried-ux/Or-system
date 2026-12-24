import {readFileSync} from "node:fs";
import {expect,it} from "vitest";
import intake from "../src/content/intake.json";
import welcome from "../src/content/welcome.json";
import terms from "../src/content/terms-v2.json";

// These tests check source fidelity of drafts. Runtime consent still needs
// an approved, immutable content version for the particular kind and tier.
const source=(file:string)=>readFileSync("docs/specification/client-source/"+file+".md","utf8")
  .trim().split(/\r?\n/).map(line=>line.trim().replace(/^## /,""));
const original=source("onboarding-questionnaire");
const section=(letter:string)=>original.findIndex(line=>line.startsWith("חלק "+letter+"'"));
const messages=source("welcome-messages-v2");

it("retains every A–C prompt, choice and private limitation prompt in order",()=>{
  expect([...intake.identity,...intake.background,...intake.training,intake.limitations])
    .toEqual(original.slice(section("א"),section("ד")));
});
it("keeps the original five yes/no questions and conditional details from D",()=>{
  expect(intake.questions).toHaveLength(5);
  expect([...intake.health,...intake.questions.map(q=>"כן / [ ] לא — "+q),intake.details+" ____________"])
    .toEqual(original.slice(section("ד"),section("ה")));
});
it("uses all twelve updated clauses for the E draft and the source confirmation",()=>{
  expect(terms.sections).toHaveLength(12);
  expect([terms.source_title,...terms.sections.flatMap(s=>s.split("\n"))]).toEqual(source("updated-terms").slice(1));
  expect(terms.agreement).toEqual(original[original.indexOf("אישור וחתימה")+1]);
});
it("keeps F instructions except superseded response hours and the unsupported download promise",()=>{
  const next=original.slice(section("ו"));
  // The owner decided on 24.12.2026 that the application does not ask for a certificate: Or reads the declaration.
  const certificate=next.findIndex(line=>line.startsWith("אם סומנה תשובה"));
  expect(next[certificate]).toContain("אישור רפואי");
  next.splice(certificate,1);
  const install=next.indexOf("5. הורדת האפליקציה והתחברות");
  expect(next[install+1]).toContain("יישלח אליך קישור");
  const hours=next.findIndex(line=>line.startsWith("שעות מענה בוואטסאפ"));
  expect(next[hours]).toContain("09:00");
  next.splice(install,2,"5. כניסה לאפליקציה",expect.stringContaining("מהדפדפן"));
  next[hours]=welcome.hours+" אין מענה בשבתות ובחגים. הודעות שנשלחות מחוץ לשעות אלה ייענו ביום הפעילות הבא.";
  expect(intake.next).toEqual(next);
  expect(intake.next.join(" ")).not.toMatch(/יישלח אליך קישור|09:00/);
});
it("publishes the health declaration and the terms exactly as the owner sent them",()=>{
  const sent=source("health-and-terms-2026-12-24").slice(1);
  expect(sent).toEqual([
    "הצהרת בריאות",intake.health[1],...intake.questions.map(q=>"כן / [ ] לא — "+q),intake.details+" ____________",
    "חלק ה': "+terms.published_title,...terms.sections.flatMap(s=>s.split("\n")),
    "אישור וחתימה",terms.agreement,"שם מלא (חתימה): ____________","תאריך: ____________",
  ]);
  expect(terms.sections[7]).toContain(terms.disclaimer);
});
for(const tier of ["basic","premium"] as const) it(tier+" uses the full V2 welcome",()=>{
  const i=messages.findIndex(x=>x.includes("נוסח הודעת פתיחה")&&x.endsWith(tier.toUpperCase()));
  expect(i).toBeGreaterThan(0);
  expect([...welcome[tier],welcome.hours,welcome.links]).toEqual(messages.slice(i+1,i+6));
});
for(const [tier,title] of [["personal","PRIVATE"],["group","SHARED"]] as const)
  it(title+" lists only the corresponding in-person V2 benefits",()=>{
    const plans=source("plans-and-packages-v2");
    const i=plans.indexOf("מסלול "+title);
    expect(i).toBeGreaterThan(0);
    expect(welcome[tier][0]).toContain(title);
    expect(welcome[tier].slice(1)).toEqual(plans.slice(i+2,i+5));
  });
