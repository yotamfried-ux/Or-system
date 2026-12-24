import "server-only";
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { withRequestContext } from "@/lib/cloudsql-client";
import { appOrigin, appOrigins } from "./app-origin";

const identity = { uid: null, role: "or_identity" } as const;
const db = <T extends object>(text: string, values: unknown[]) => withRequestContext(identity, async (c) => (await c.query<T>(text, values)).rows);
const rp = () => { const origin = appOrigin(); return origin ? new URL(origin).hostname : null; };
const LIMIT = 10;

async function remember(challenge: string, uid: string | null) {
  await withRequestContext(identity, async (c) => {
    await c.query("delete from auth.passkey_challenges where expires_at<now()");
    await c.query("insert into auth.passkey_challenges(challenge,user_id) values($1,$2)", [challenge, uid]);
  });
}
/** Each challenge answers once, for the account it was made for (none while signing in). */
const redeem = async (challenge: string, uid: string | null) => (await db(
  "delete from auth.passkey_challenges where challenge=$1 and user_id is not distinct from $2 and expires_at>now() returning 1 as ok", [challenge, uid])).length === 1;

const keysOf = (uid: string) => db<{ id: string; transports: string[]; created_at: Date }>(
  "select id,transports,created_at from auth.passkeys where user_id=$1 order by created_at", [uid]);

export async function creationOptions(user: { id: string; email: string }) {
  const rpID = rp();
  const known = await keysOf(user.id);
  if (!rpID || known.length >= LIMIT) return null;
  const options = await generateRegistrationOptions({
    rpName: "OR", rpID, userID: new TextEncoder().encode(user.id), userName: user.email, attestationType: "none",
    excludeCredentials: known.map((k) => ({ id: k.id, transports: k.transports as AuthenticatorTransport[] })),
    // The device itself (its fingerprint, face or lock), and a check of the person each time.
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" },
  });
  await remember(options.challenge, user.id);
  return options;
}

export async function savePasskey(user: { id: string }, response: RegistrationResponseJSON) {
  const rpID = rp();
  if (!rpID) return false;
  const result = await verifyRegistrationResponse({ response, expectedOrigin: appOrigins(), expectedRPID: rpID, requireUserVerification: true,
    expectedChallenge: (c) => redeem(c, user.id) }).catch(() => null);
  if (!result?.verified) return false;
  const { id, publicKey, counter, transports } = result.registrationInfo.credential;
  return (await db("insert into auth.passkeys(id,user_id,public_key,counter,transports) values($1,$2,$3,$4,$5) on conflict(id) do nothing returning 1 as ok",
    [id, user.id, Buffer.from(publicKey), counter, transports ?? []])).length === 1;
}

export async function signInOptions() {
  const rpID = rp();
  if (!rpID) return null;
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required", allowCredentials: [] });
  await remember(options.challenge, null);
  return options;
}

/** The account whose key signed this browser's challenge, or null. */
export async function passkeyOwner(response: AuthenticationResponseJSON): Promise<string | null> {
  const rpID = rp();
  if (!rpID || typeof response?.id !== "string" || response.id.length > 1400) return null;
  const key = (await db<{ user_id: string; public_key: Buffer; counter: string; transports: string[] }>(
    "select user_id,public_key,counter,transports from auth.passkeys where id=$1", [response.id]))[0];
  if (!key) return null;
  const result = await verifyAuthenticationResponse({ response, expectedOrigin: appOrigins(), expectedRPID: rpID, requireUserVerification: true,
    expectedChallenge: (c) => redeem(c, null),
    credential: { id: response.id, publicKey: new Uint8Array(key.public_key), counter: Number(key.counter), transports: key.transports as AuthenticatorTransport[] },
  }).catch(() => null);
  if (!result?.verified) return null;
  await db("update auth.passkeys set counter=$2,last_used_at=now() where id=$1", [response.id, result.authenticationInfo.newCounter]);
  return key.user_id;
}

export const countPasskeys = async (uid: string) => (await keysOf(uid)).length;
export const removePasskeys = async (uid: string) => { await db("delete from auth.passkeys where user_id=$1", [uid]); };
