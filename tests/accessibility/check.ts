import {expect,type Page} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {measureContrast} from "./contrast";
import {tags,widths} from "./inventory";
import {readBrokenText} from "./layout";

export async function auditState(page:Page,label:string) {
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  // The title follows the content of a new page by a moment. A page that never gets one is still reported below.
  await page.waitForFunction(()=>document.title!=="",undefined,{timeout:5000}).catch(()=>{});
  // A pressed choice changes its colours over a moment. What is judged is the state it reaches, not a frame on the way.
  await page.evaluate(()=>Promise.race([new Promise(r=>setTimeout(r,5000)),
    Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getComputedTiming().endTime!==Infinity).map(a=>a.finished))]).then(()=>true));
  const result=await new AxeBuilder({page:page as never}).withTags(tags).analyze();
  const issues=result.violations.map(v=>[v.id,v.impact,v.nodes.map(n=>[n.target,n.failureSummary])]);
  const pending=result.incomplete.map(v=>[v.id,v.nodes.length]);
  console.log("AUDIT",label,JSON.stringify({issues,pending,passes:result.passes.length}));
  expect.soft(issues,label).toEqual([]);
  const candidates=result.incomplete.find(v=>v.id==="color-contrast")?.nodes;
  if(candidates?.length) {
    const pixels=await measureContrast(page,candidates.map(n=>n.target.length===1&&typeof n.target[0]==="string"?n.target[0]:null));
    console.log("CONTRAST",label,JSON.stringify(pixels));
    expect.soft(pixels.failures,label+" text contrast").toEqual([]);
  }
  expect.soft(await page.locator("main#main").count(),label).toBe(1);
  expect.soft(await page.locator("html[dir=rtl][lang=he]").count(),label).toBe(1);
}

async function checkOverflow(page:Page,label:string,squeezed=false) {
  const {delta,clipped,outside}=await page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    // Visually clipped single-pixel labels still need a nonempty name and
    // an associated control. Never exempt ordinary clipped text or axe rules.
    function accessibleOnly(el:HTMLElement) {
      if(!el.matches("label.sr-only,h1.sr-only")||el.offsetWidth!==1||el.offsetHeight!==1||
         !el.textContent?.trim()||getComputedStyle(el).clip==="auto") return false;
      return el instanceof HTMLLabelElement?!!el.control:el.tagName==="H1";
    }
    const clipped=Array.from(document.querySelectorAll<HTMLElement>("button,main a,label,summary,h1,h2,h3"))
      .filter(el=>el.clientWidth>0 && el.innerText.trim() && !accessibleOnly(el) && !el.closest('[aria-hidden=true],[inert]') &&
        ((el.scrollWidth-el.clientWidth>2 && ["hidden","clip"].includes(getComputedStyle(el).overflowX)) ||
         (el.scrollHeight-el.clientHeight>2 && ["hidden","clip"].includes(getComputedStyle(el).overflowY))))
      .map(el=>el.tagName+"."+el.className);
    const delta=document.documentElement.scrollWidth-innerWidth;
    const outside=delta>1?Array.from(document.querySelectorAll<HTMLElement>("main *")).filter(el=>{
      const box=el.getBoundingClientRect();
      return box.width>0 && (box.left< -1 || box.right>innerWidth+1);
    }).slice(-10).map(el=>[el.parentElement?.className,el.tagName,el.className,el.id.replace(/[0-9a-f-]{20,}/g,"[id]"),Math.round(el.getBoundingClientRect().left)]):[];
    return {delta,clipped,outside};
  });
  if(clipped.length) console.log("CLIPPED",label,JSON.stringify(clipped));
  expect.soft(clipped,label+" clipped text").toEqual([]);
  expect.soft(await readBrokenText(page,squeezed),label+" split or squeezed text").toEqual([]);
  if(delta>1) console.log("OVERFLOW",label,delta,JSON.stringify(outside));
  expect.soft(delta,label).toBeLessThanOrEqual(1);
}

/** Icons and round buttons keep their size when a row is short of room. */
const squashed=(page:Page)=>page.evaluate(()=>[...document.querySelectorAll<HTMLElement|SVGElement>(".btn > svg[width], .iconbtn")].flatMap(el=>{
  const r=el.getBoundingClientRect(); if(!r.width&&!r.height) return [];
  const want=el instanceof SVGElement?Number(el.getAttribute("width")):r.height;
  return r.width<want-1?[`${el.closest(".btn,.iconbtn")!.getAttribute("aria-label")??el.closest(".btn,.iconbtn")!.textContent}: ${Math.round(r.width)} of ${Math.round(want)}`]:[];
}));

export async function reflow(page:Page,label:string) {
  const original=page.viewportSize();
  for(const width of widths) {
    await page.setViewportSize({width,height:844});
    await checkOverflow(page,label+" "+width,width>=375);
    expect.soft(await squashed(page),label+" "+width+" squashed icons").toEqual([]);
  }
  await page.setViewportSize({width:320,height:256});
  await checkOverflow(page,label+" 400%-equivalent");
  // Simulate enlarged text independently of root-relative units. Capture
  // sizes before changing any parent so descendants do not compound them.
  await page.setViewportSize({width:1280,height:844});
  await page.evaluate(()=>{
    const text=Array.from(document.body.querySelectorAll<HTMLElement>("*")).filter(el=>
      el instanceof HTMLElement && el.getClientRects().length &&
      (el.matches("input,textarea,select")||Array.from(el.childNodes).some(n=>n.nodeType===3&&n.textContent?.trim())));
    const sizes=text.map(el=>parseFloat(getComputedStyle(el).fontSize));
    text.forEach((el,i)=>{
      el.dataset.auditSize=el.style.fontSize;
      el.dataset.auditPriority=el.style.getPropertyPriority("font-size");
      el.style.setProperty("font-size",sizes[i]*2+"px","important");
    });
  });
  await checkOverflow(page,label+" text-200");
  await page.evaluate(()=>document.querySelectorAll<HTMLElement>("[data-audit-size]").forEach(el=>{
    el.style.setProperty("font-size",el.dataset.auditSize!,el.dataset.auditPriority);
    delete el.dataset.auditSize;
    delete el.dataset.auditPriority;
  }));
  // CSS spacing override, independent of the text size simulation.
  await page.setViewportSize({width:375,height:844});
  const spacing=await page.addStyleTag({content:"html body * {line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}html body p{margin-block-end:2em!important}"});
  await spacing.evaluate(el=>{(el as HTMLElement).dataset.auditSize="";});
  await checkOverflow(page,label+" spacing");
  await spacing.evaluate(el=>el.parentNode?.removeChild(el));
  if(original) await page.setViewportSize(original);
}
