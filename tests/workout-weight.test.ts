import {expect,it} from "vitest";
import {unusualWeight} from "../src/lib/workout/weight";

it("asks about a weight that is far from the last workout",()=>{
  for(const [w,before,today] of [[635,[62.5],[]],[130,[60],[]],[400,[],[40]],[500,[],[]],[320,[200],[]]] as [number,number[],number[]][]) expect(unusualWeight(w,before,today),`${w} after ${before}/${today}`).toBe(true);
});
it("lets ordinary logging pass",()=>{
  // A step up, a light exercise that doubled, a warm-up followed by the working sets, a strong trainee, and a weight already confirmed today.
  for(const [w,before,today] of [[70,[62.5],[]],[10,[4],[]],[60,[],[20]],[100,[],[]],[250,[],[]],[320,[300],[]],[130,[60],[125]],[0,[60],[]]] as [number,number[],number[]][]) expect(unusualWeight(w,before,today),`${w} after ${before}/${today}`).toBe(false);
});
