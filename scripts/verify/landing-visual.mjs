// Run against the disposable, seeded production-mode build. Retain only
// digests and public layout measurements. Never upload the supplied portraits.
import {chromium} from "@playwright/test";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {isolatedDatabase} from "./guard.mjs";
isolatedDatabase();
const app=new URL(process.env.REVIEW_BASE_URL);
assert.equal(app.protocol,"http:");
assert.equal(app.hostname,"127.0.0.1");
const {origin}=app;
const browser=await chromium.launch({executablePath:process.env.TEST_CHROMIUM});
const index={};
try {
  for(const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce",locale:"he-IL"});
    await page.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    for(const route of ["/","/online"]) {
      await page.goto(origin+route,{waitUntil:"networkidle"});
      await page.evaluate(()=>document.fonts.ready);
      const sections=await page.locator("main > section").all();
      assert.equal(sections.length,route==="/"?9:4);
      for(const section of sections) {
        const id=(await section.getAttribute("class")).split(" ")[0]+"-"+width+(route==="/"?"":"-on");
        await section.scrollIntoViewIfNeeded();
        await section.evaluate(async e=>{
          for(const img of e.querySelectorAll("img")) {img.loading="eager";await img.decode();}
        });
        const bytes=await section.screenshot({animations:"disabled"});
        index[id]={sha:createHash("sha256").update(bytes).digest("hex"),
          ...await section.evaluate(e=>({width:e.offsetWidth,height:e.offsetHeight,font:getComputedStyle(e).fontFamily,
            images:[...e.querySelectorAll("img")].map(i=>new URL(i.currentSrc).pathname)}))};
      }
    }
    await page.close();
  }
  console.log(JSON.stringify(index,null,2));
} finally {await browser.close();}
