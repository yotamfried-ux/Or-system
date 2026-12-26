import {globSync} from "node:fs";
import {expect,it} from "vitest";
import {publicRoutes,coachRoutes,traineeRoutes,moved,onboarding,factor,transitions} from "./accessibility/inventory";

it("classifies every app page for a browser accessibility check",()=>{
  const discovered=globSync("src/app/**/page.{ts,tsx,js,jsx,mdx}").map(file=>{
    const parts=file.split(/[\\/]/).slice(2,-1).filter(x=>!/^\(.+\)$/.test(x));
    return "/"+parts.join("/");
  });
  // Internal review harness pages. Access is gated separately.
  const harness=["/review","/review/map","/review/shots"];
  const inventory=[...publicRoutes,...coachRoutes,...traineeRoutes.filter(path=>!path.includes("?")),...moved,onboarding,factor,...transitions.map(t=>t.path)];
  expect(discovered.filter(x=>!harness.includes(x)).sort()).toEqual(inventory.sort());
});
