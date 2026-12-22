import {expect,it} from "vitest";
import {contrastRatio} from "./accessibility/contrast";

it("uses linear luminance and composites transparent foreground before measuring",()=>{
  const white=[255,255,255],black=[0,0,0];
  expect(contrastRatio(black,white)).toBeCloseTo(21);
  expect(contrastRatio(white,black)).toBeCloseTo(21);
  expect(contrastRatio([...black,0],white)).toBe(1);
  expect(contrastRatio([...black,.5],white)).toBeCloseTo(3.9767,3);
  expect(contrastRatio([119,119,119],white)).toBeLessThan(4.5);
  expect(contrastRatio([118,118,118],white)).toBeGreaterThan(4.5);
});
