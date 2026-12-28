import type {Page} from "@playwright/test";
import sharp from "sharp";

// Resolve rendered text on gradients when axe cannot infer a background.
// CSS foreground versus the actual pixels behind the glyphs avoids treating
// antialiased edges as the intended text colour. Never persist either image.
function luminance(rgb:number[]) {
  const [r,g,b]=rgb.map(channel=>{
    const value=channel/255;
    return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
  });
  return .2126*r+.7152*g+.0722*b;
}
export function contrastRatio(color:number[],background:number[]) {
  const alpha=color[3]??1;
  const a=luminance(color.slice(0,3).map((v,i)=>v*alpha+background[i]*(1-alpha)));
  const b=luminance(background);
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}

async function sample(page:Page,targets:(string|null)[]) {
  // A picture of the whole page makes the window taller, and an open sheet moves with its edge: its texts would then be
  // looked for where they no longer are. With a dialog open, only the window itself is pictured.
  const modal=await page.evaluate(()=>!!document.querySelector('[role="dialog"][data-state="open"]'));
  const screen=async()=>sharp(await page.screenshot({
    fullPage:!modal,scale:"css",animations:"disabled",caret:"hide",
  })).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const visible=await screen();
  const areas=await page.evaluate(({selectors,left,top})=>selectors.map(selector=>{
    if(!selector) return null;
    const el=document.querySelector(selector);
    if(!(el instanceof HTMLElement)) return null;
    // A modal backdrop composites both foreground and background. Never
    // compare an undimmed text colour to a dimmed, inactive page.
    // Radix marks the background tree aria-hidden. Workout views do
    // not always use the dashboard shell. Still require both live dialog
    // and backdrop and always measure text inside the active dialog.
    if(el.closest('[aria-hidden="true"]') &&
       document.querySelector('.dialog-overlay[data-state="open"]') &&
       document.querySelector('[role="dialog"][data-state="open"]') &&
       !el.closest('[role="dialog"]')) return {behindModal:true} as const;
    for(let n:HTMLElement|null=el;n;n=n.parentElement) {
      const style=getComputedStyle(n);
      if(style.opacity!=="1"||style.filter!=="none"||style.mixBlendMode!=="normal") return null;
    }
    const control=el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
    const placeholder=control&&!el.value&&!!el.placeholder;
    const style=getComputedStyle(el,placeholder?"::placeholder":null);
    const match=style.color.match(/^rgba?\((.+)\)$/);
    if(!match||style.textShadow!=="none"||style.opacity!=="1") return null;
    const color=match[1].split(",").map(Number);
    const size=parseFloat(style.fontSize);
    const large=size>=24||(size>=14*96/72&&Number(style.fontWeight)>=700);
    const rects:DOMRect[]=[];
    if(control) rects.push(el.getBoundingClientRect());
    else for(const node of el.childNodes) {
      if(node.nodeType!==Node.TEXT_NODE||!node.textContent?.trim()) continue;
      const range=document.createRange();
      range.selectNodeContents(node);
      rects.push(...range.getClientRects());
    }
    if(!rects.length) return null;
    el.setAttribute("data-audit-contrast","");
    return {tag:el.tagName,color,min:large?3:4.5,rects:rects.map(r=>[
      r.left+left,r.top+top,r.right+left,r.bottom+top,
    ])};
  }),{selectors:targets,...await page.evaluate(still=>still?{left:0,top:0}:{left:scrollX,top:scrollY},modal)});
  const style=await page.addStyleTag({content:`
    [data-audit-contrast],[data-audit-contrast]::placeholder {
      -webkit-text-fill-color:transparent!important;
      text-shadow:none!important;
    }`});
  let backdrop;
  try {backdrop=await screen();}
  finally {
    await style.evaluate(el=>{el.parentNode?.removeChild(el);});
    await page.evaluate(()=>document.querySelectorAll("[data-audit-contrast]").forEach(el=>el.removeAttribute("data-audit-contrast")));
  }
  const {width,height,channels}=visible.info;
  const failures:{index:number;tag:string;ratio:number;required:number;share:number}[]=[];
  const measuredIndices=new Set<number>();
  if(width===backdrop.info.width && height===backdrop.info.height && channels===3 && backdrop.info.channels===3) {
    areas.forEach((area,index)=>{
      if(!area||area.behindModal) return;
      let pixels=0,low=0,worst=Infinity;
      const cache=new Map<number,number>();
      for(const [l,t,r,b] of area.rects) {
        for(let y=Math.max(0,Math.floor(t));y<Math.min(height,b);y++) {
          for(let x=Math.max(0,Math.floor(l));x<Math.min(width,r);x++) {
            const i=(y*width+x)*3;
            const bg=backdrop.data;
            if(Math.max(...[0,1,2].map(k=>Math.abs(bg[i+k]-visible.data[i+k])))<4) continue;
            const key=bg.readUIntBE(i,3);
            if(!cache.has(key)) cache.set(key,contrastRatio(area.color,[bg[i],bg[i+1],bg[i+2]]));
            worst=Math.min(worst,cache.get(key)!);
            if(cache.get(key)!<area.min) low++;
            pixels++;
          }
        }
      }
      if(pixels<4) return;
      measuredIndices.add(index);
      if(worst<area.min) failures.push({index,tag:area.tag,ratio:+worst.toFixed(3),required:area.min,share:low/pixels});
    });
  }
  const behindModal=areas.filter(a=>a?.behindModal).length;
  const pending=areas.flatMap((area,i)=>area?.behindModal||measuredIndices.has(i)?[]:[i]);
  return {measured:measuredIndices.size,behindModal,pending,failures};
}

// RTL financial tables have a second horizontal viewport. Measure any
// offscreen cells after revealing the far edge, then restore the scroll.
export async function measureContrast(page:Page,targets:(string|null)[]) {
  const first=await sample(page,targets);
  const {pending,...result}=first;
  if(!pending.length) return {...result,unresolved:0};
  // Each V5 card has a separate snap position on narrow screens. Moving
  // directly to the far edge would miss the middle card.
  const carousel=page.locator(".v5-svc-grid");
  if(await carousel.count()===1) {
    const state=await carousel.evaluate(el=>({
      left:el.scrollLeft,overflow:el.scrollWidth>el.clientWidth,count:el.children.length,
    }));
    if(state.overflow) {
      let remaining=pending;
      try {
        for(let i=0;i<state.count&&remaining.length;i++) {
          const moved=await carousel.evaluate((el,index)=>{
            const before=el.scrollLeft;
            const card=el.children[index].getBoundingClientRect();
            const box=el.getBoundingClientRect();
            const distance=card.left+card.width/2-box.left-box.width/2;
            el.scrollBy({left:distance,behavior:"instant"});
            return el.scrollLeft!==before;
          },i);
          if(!moved) continue;
          await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
          const shown=await sample(page,remaining.map(k=>targets[k]));
          result.measured+=shown.measured;
          result.behindModal+=shown.behindModal;
          result.failures.push(...shown.failures.map(f=>({...f,index:remaining[f.index]})));
          remaining=shown.pending.map(k=>remaining[k]);
        }
        return {...result,unresolved:remaining.length};
      } finally {
        await carousel.evaluate((el,left)=>el.scrollTo({left,behavior:"instant"}),state.left);
      }
    }
  }
  const regions=page.locator('.report-page [role="region"]:has(table)');
  const offsets=await regions.evaluateAll(els=>els.map(el=>el.scrollLeft));
  // Empty controls have no glyphs to sample. Only probe the known auth
  // controls, never dispatch input/change events or submit the values.
  if(!offsets.length) {
    const fields=await page.evaluate(selectors=>selectors.flatMap((selector,i)=>{
      if(!selector) return [];
      const el=document.querySelector(selector);
      if(!(el instanceof HTMLInputElement)||el.value||el.placeholder) return [];
      if(!el.matches('input#otp,input#email[type="email"],input#password[type="password"]')) return [];
      return [{selector,i}];
    }),pending.map(i=>targets[i]));
    if(!fields.length) return {...result,unresolved:pending.length};
    const selectors=fields.map(f=>f.selector);
    try {
      await page.evaluate(list=>list.forEach(selector=>{
        const field=document.querySelector<HTMLInputElement>(selector)!;
        field.value=field.id==="email"?"contrast@example.invalid":"123456";
      }),selectors);
      const filled=await sample(page,selectors);
      return {
        measured:result.measured+filled.measured,
        behindModal:result.behindModal,
        emptyProbes:filled.measured,
        unresolved:pending.length-filled.measured,
        failures:result.failures.concat(filled.failures.map(f=>({...f,index:pending[fields[f.index].i]}))),
      };
    } finally {
      await page.evaluate(list=>list.forEach(selector=>{
        const field=document.querySelector<HTMLInputElement>(selector);
        if(field) field.value="";
      }),selectors);
    }
  }
  try {
    await regions.evaluateAll(els=>els.forEach(el=>el.scrollLeft=-el.scrollWidth));
    const second=await sample(page,pending.map(i=>targets[i]));
    return {
      measured:first.measured+second.measured,
      behindModal:first.behindModal+second.behindModal,
      unresolved:second.pending.length,
      failures:first.failures.concat(second.failures.map(f=>({...f,index:pending[f.index]}))),
    };
  } finally {
    await regions.evaluateAll((els,x)=>els.forEach((el,i)=>el.scrollLeft=x[i]),offsets);
  }
}
