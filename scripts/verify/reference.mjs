import {readFileSync} from "node:fs";
// Read only inert markup, CSS and inline SVG. Don't execute the design host or
// contact font/image services with the original preview's request metadata.
export async function reference(page,screen) {
  const html=readFileSync("design/references/or-momentus-2026-12-11.html","utf8")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"")
    .replace(/<link\b[^>]*>/gi,"")
    .replace(/\son\w+=(?:"[^"]*"|'[^']*')/gi,"");
  await page.route("**/*",route=>route.abort());
  await page.setContent(html,{waitUntil:"domcontentloaded"});
  await page.evaluate(id=>{
    const target=document.getElementById(id);
    if(!target) throw Error("Missing reference frame");
    document.body.replaceChildren(target);
    document.body.style.cssText="margin:0;padding:0;background:#f5f5f5";
    Object.assign(target.style,{display:"block",width:"100%",margin:"0 auto",maxWidth:"1440px"});
    document.querySelectorAll("img").forEach(img=>img.removeAttribute("src"));
  },screen==="coach"?"landing-preview":"public-landing-card");
}
