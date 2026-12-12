import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const derive = (password, salt) => new Promise((resolve,reject) =>
  scrypt(password, salt, 64, { N: 65536, r: 8, p: 2, maxmem: 96*1024*1024 },
    (err,key) => err ? reject(err) : resolve(key)));

export async function passwordHash(password) {
  const salt = randomBytes(16).toString("hex");
  return ["s1",salt,(await derive(password,salt)).toString("hex")].join(".");
}

export async function verifyPassword(password, hash) {
  const valid = /^s1\.[0-9a-f]{32}\.[0-9a-f]{128}$/.test(hash);
  const [, salt, expected] = valid ? hash.split(".") : ["","0".repeat(32),"0".repeat(128)];
  const actual = await derive(password,salt);
  return timingSafeEqual(actual,Buffer.from(expected,"hex")) && valid;
}

export function mac(purpose, value) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret)<32) throw new Error("SESSION_SECRET required");
  return createHmac("sha256",secret).update(purpose+"\0"+value).digest("hex");
}
export const signed = (purpose,id) => id+"."+mac(purpose,id);
export function verified(purpose,raw) {
  if (!raw || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[a-f0-9]{64}$/.test(raw)) return null;
  const [id,tag] = raw.split(".");
  return timingSafeEqual(Buffer.from(tag), Buffer.from(mac(purpose,id))) ? id : null;
}
