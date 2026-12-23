import type {BrowserContext,Page} from "@playwright/test";

/**
 * Text that still fits the screen and is not clipped can be unreadable anyway:
 *  - split: a flex/grid box holds bare text next to a name, date or link, so one
 *    sentence turns into several columns;
 *  - squeezed: a text is pressed into a column of about one word per line. Display
 *    headings and table cells are short on purpose, and enlarged text or a screen
 *    narrower than 375 px is allowed to wrap that much: there only the first check runs.
 * Runs inside the browser; keep it self-contained.
 */
export function brokenText(squeezed=true):string[] {
  const found:string[]=[];
  const name=(el:Element)=>el.tagName.toLowerCase()+(typeof el.className==="string"&&el.className?"."+el.className.trim().replace(/\s+/g,"."):"");
  const rows=(node:Node)=>{
    const range=document.createRange(); range.selectNodeContents(node);
    const tops:number[]=[];
    for(const r of Array.from(range.getClientRects())) if(r.width>1&&r.height>1&&!tops.some(t=>Math.abs(t-r.top)<r.height/2)) tops.push(r.top);
    return {count:tops.length,box:range.getBoundingClientRect()};
  };
  const inline=/^(A|B|BDI|BDO|EM|I|SPAN|STRONG|TIME|CODE|SMALL|MARK)$/;
  for(const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
    const texts=Array.from(el.childNodes).filter(n=>n.nodeType===3&&n.textContent?.trim());
    if(!texts.length||!el.getClientRects().length||el.offsetWidth<=1||el.closest("[aria-hidden=true],[inert],script,style,svg")) continue;
    const style=getComputedStyle(el);
    if(style.visibility==="hidden") continue;
    const sample=(el.textContent??"").replace(/\s+/g," ").trim().slice(0,60);
    if(/flex|grid/.test(style.display)) {
      const siblings=Array.from(el.children).filter(c=>inline.test(c.tagName)&&c.textContent?.trim()&&c.getClientRects().length).map(c=>c.getBoundingClientRect());
      const split=texts.some(n=>{
        const {count,box}=rows(n);
        return count>1&&siblings.some(s=>s.top<box.bottom&&s.bottom>box.top&&(s.left>=box.right-1||s.right<=box.left+1));
      });
      if(split) { found.push("split "+name(el)+": "+sample); continue; }
    }
    if(!squeezed||el.closest("h1,h2,h3,td,th")) continue;
    const own=texts.map(n=>n.textContent!.trim()).join(" ");
    const words=own.split(/\s+/).length;
    if(words>=5) {
      const lines=Math.max(...texts.map(n=>rows(n).count));
      if(lines>=4&&words/lines<1.5&&own.length/lines<9) found.push("squeezed "+name(el)+": "+sample);
    }
  }
  return found;
}

/** Records every broken state any test passes through, not only the ones it stops to audit. */
export async function watchText(context:BrowserContext,report:(line:string)=>void) {
  await context.exposeBinding("__brokenText",(source,lines:string[])=>{
    for(const line of lines) report(new URL(source.page.url()).pathname.replace(/[a-f0-9-]{36}/g,"[id]")+" "+line);
  });
  await context.addInitScript(`(()=>{
    const check=${brokenText.toString()};
    let timer=0;
    const run=()=>{timer=0;const lines=check(innerWidth>=375&&!document.querySelector("[data-audit-size]"));if(lines.length)window.__brokenText(lines);};
    const plan=()=>{if(!timer)timer=setTimeout(run,120);};
    addEventListener("DOMContentLoaded",()=>{
      new MutationObserver(plan).observe(document.documentElement,{childList:true,subtree:true,characterData:true});
      plan();
    });
  })()`);
}

export const readBrokenText=(page:Page,squeezed=true)=>page.evaluate(`(${brokenText.toString()})(${squeezed})`) as Promise<string[]>;
