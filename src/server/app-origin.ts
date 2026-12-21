// Read runtime configuration through a parameter. Next substitutes literal
// process.env.NEXT_PUBLIC_* accesses when building the image. A single image
// serves isolated test, candidate and live origins. Never use the Host header.
export function appOrigin(env:Record<string,string|undefined>=process.env):string|null {
  const raw=(env.APP_ORIGIN??env.NEXT_PUBLIC_APP_URL)?.trim();
  if(!raw) return null;
  try {
    const url=new URL(raw);
    if(url.username||url.password||url.search||url.hash||url.pathname!=="/") return null;
    if(url.protocol==="https:") return url.origin;
    if(url.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(url.hostname)) return url.origin;
  } catch { return null; }
  return null;
}
