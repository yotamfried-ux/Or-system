import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Each derivation costs ~64 MiB and ~250 ms on one libuv worker thread. Unbounded parallel sign-in attempts would
// occupy every worker and stall unrelated file, DNS and crypto work for all users of the instance, so derivations
// run in a few slots with a short bounded queue; beyond it new work is refused ("credential_busy") instead of
// queueing without limit. The refusal is independent of whether an account exists (no enumeration signal).
const waiting = [];
export const credentialWork = {
  limit: Math.max(1, Math.min(4, Number(process.env.OR_CREDENTIAL_CONCURRENCY) || 2)),
  queue: 32,
  active: 0,
};
async function slot(fn) {
  if (credentialWork.active >= credentialWork.limit) {
    if (waiting.length >= credentialWork.queue) throw new Error("credential_busy");
    await new Promise((resolve) => waiting.push(resolve)); // the releasing task hands its slot over
  } else credentialWork.active++;
  try { return await fn(); }
  finally { const next = waiting.shift(); if (next) next(); else credentialWork.active--; }
}
const derive = (password, salt) => slot(() => new Promise((resolve,reject) =>
  scrypt(password, salt, 64, { N: 65536, r: 8, p: 2, maxmem: 96*1024*1024 },
    (err,key) => err ? reject(err) : resolve(key))));

/** True for a verified credential stored in the pre-`s1` format (`<salt>:<hash>`, scrypt default cost), which
 *  must be replaced with the current format after the next successful sign-in. */
export function needsRehash(hash) {
  return typeof hash === "string" && /^[0-9a-f]{32}:[0-9a-f]{128}$/i.test(hash);
}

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

/** Proof that an invitation was opened from the invited mailbox: only the message itself carries it. */
export const invitationProof = (email, token) => mac("invitation-mail", email+"\0"+token);
export function provesInvitation(email, token, proof) {
  return /^[a-f0-9]{64}$/.test(token) && /^[a-f0-9]{64}$/.test(proof) &&
    timingSafeEqual(Buffer.from(proof), Buffer.from(invitationProof(email,token)));
}

/** Runs other password-derivation work (e.g. legacy-format verification) under the same bound. */
export const boundedCredentialWork = (fn) => slot(fn);
