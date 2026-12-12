import { createHmac, timingSafeEqual } from "node:crypto";

// RFC 6238 with a 160-bit, per-owner Base32 seed in Secret Manager.
export function matchedCounter(secret, code, now=Date.now()) {
  if (!/^[A-Z2-7]{32}$/.test(secret??"") || !/^[0-9]{6}$/.test(code)) return null;
  const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits=[...secret].map(c=>alphabet.indexOf(c).toString(2).padStart(5,"0")).join("");
  const key=Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2)));
  const current=Math.floor(now/30000);
  for(const step of [current,current-1,current+1]) {
    if(step<0) continue;
    const counter=Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const digest=createHmac("sha1",key).update(counter).digest();
    const binary=digest.readUInt32BE(digest[19]&15)&0x7fffffff;
    if(timingSafeEqual(Buffer.from(String(binary%1000000).padStart(6,"0")),Buffer.from(code))) return step;
  }
  return null;
}
