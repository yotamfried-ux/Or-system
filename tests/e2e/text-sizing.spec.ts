import {test,expect} from "./test";

// A 320 CSS px viewport models the available width at 400% of 1280.
// Text-only scaling is simulated separately for px-sized labels as well as rem.
for(const route of ["/","/online","/login","/accessibility","/register","/join","/reset"]){
  test("reflow and doubled text on "+route,async({page})=>{
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.setViewportSize({width:320,height:256});
    await page.goto(route);
    const check=async(label:string)=>{
      const result=await page.evaluate(async()=>{
        await document.fonts.ready;
        const delta=document.documentElement.scrollWidth-innerWidth;
        const clipped=Array.from(document.querySelectorAll<HTMLElement>("button,main a,label,summary,h1,h2,h3"))
          .filter(e=>e.offsetWidth>0&&e.clientWidth>0&&e.innerText.trim()&&
            ((e.scrollWidth-e.clientWidth>2&&getComputedStyle(e).overflowX==="hidden")||
            (e.scrollHeight-e.clientHeight>2&&getComputedStyle(e).overflowY==="hidden")))
          .map(e=>e.tagName+"."+e.className);
        return {delta,clipped};
      });
      expect.soft(result.delta,label+" document width").toBeLessThanOrEqual(1);
      expect.soft(result.clipped,label+" clipped text").toEqual([]);
    };
    await check("400% equivalent width");
    await page.setViewportSize({width:1280,height:800});
    await page.evaluate(()=>{
      // Tells the check that runs beside every test that the text is enlarged, and may take a line for each word.
      document.documentElement.dataset.auditSize="";
      const nodes=Array.from(document.querySelectorAll<HTMLElement>("body,body *")).filter(el=>el instanceof HTMLElement);
      const sizes=nodes.map(n=>parseFloat(getComputedStyle(n).fontSize)*2);
      nodes.forEach((n,i)=>n.style.setProperty("font-size",sizes[i]+"px","important"));
    });
    await check("200% text");
  });
}
