import {test as base,expect} from "@playwright/test";
import {watchText} from "../accessibility/layout";

/**
 * The shared `test` of the signed-in suites. Whatever a test is about, every
 * screen state it passes through must also show its sentences in one piece.
 */
export const test=base.extend<{readable:void}>({
  readable:[async({context},use)=>{
    const seen=new Set<string>();
    await watchText(context,line=>seen.add(line));
    await use();
    expect([...seen],"sentences split into columns or squeezed to a word per line").toEqual([]);
  },{auto:true}],
});
export {expect};
export type {Locator,Page} from "@playwright/test";
