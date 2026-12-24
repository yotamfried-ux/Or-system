// Read runtime configuration through a parameter. Next substitutes literal
// process.env.NEXT_PUBLIC_* accesses when building the image. A single image
// serves isolated test, candidate and live origins. Never use the Host header.
export function appOrigin(env:Record<string,string|undefined>=process.env):string|null {
  return parse(env.APP_ORIGIN??env.NEXT_PUBLIC_APP_URL);
}
/** The current origin first, then the one it replaced (APP_ORIGIN_PREVIOUS), whose links people still hold. */
export function appOrigins(env:Record<string,string|undefined>=process.env):string[] {
  return [...new Set([appOrigin(env),parse(env.APP_ORIGIN_PREVIOUS)].filter(origin=>origin!==null))];
}
/** A stored link to the replaced origin, moved to the current one, where the reader is signed in. */
export function currentLink(link:string,env:Record<string,string|undefined>=process.env):string {
  const [origin,previous]=appOrigins(env);
  return previous&&link.startsWith(previous+"/") ? origin+link.slice(previous.length) : link;
}
/** People type the registered domain without "app.". The target is always the configured origin: the Host header only
 *  tells whether the request came to its parent domain (with or without www). Null for every other address. */
export function bareDomainTarget(host:string|null,path:string,env:Record<string,string|undefined>=process.env):string|null {
  const origin=appOrigin(env);
  const parent=host?.toLowerCase().replace(/:\d+$/,"").replace(/^www\./,"");
  if(!origin||!parent?.includes(".")||!new URL(origin).hostname.endsWith("."+parent)) return null;
  return origin+"/"+path.replace(/^[/\\]+/,"");
}
function parse(value:string|undefined):string|null {
  const raw=value?.trim();
  if(!raw) return null;
  try {
    const url=new URL(raw);
    if(url.username||url.password||url.search||url.hash||url.pathname!=="/") return null;
    if(url.protocol==="https:") return url.origin;
    if(url.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(url.hostname)) return url.origin;
  } catch { return null; }
  return null;
}
