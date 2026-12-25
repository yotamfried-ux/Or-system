import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

export const b64 = (b: Buffer) => b.toString("base64url");
const head = (major: number, n: number) => n < 24 ? Buffer.from([major << 5 | n]) : n < 256 ? Buffer.from([major << 5 | 24, n]) : Buffer.from([major << 5 | 25, n >> 8, n & 255]);
const bytes = (b: Buffer) => Buffer.concat([head(2, b.length), b]);
const text = (s: string) => Buffer.concat([head(3, Buffer.byteLength(s)), Buffer.from(s)]);

/** A phone's sign-in key in software: it answers a WebAuthn request of the site at `home` with real signatures. */
export function softwareKey(home: string) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" }), id = randomBytes(32);
  let counter = 0;
  const client = (type: string, challenge: string, origin: string) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  // Flags: person present 1, person verified 4, key included 64.
  const auth = (flags: number, rest = Buffer.alloc(0)) => {
    const count = Buffer.alloc(4); count.writeUInt32BE(++counter);
    return Buffer.concat([createHash("sha256").update(new URL(home).hostname).digest(), Buffer.from([flags]), count, rest]);
  };
  return {
    create(challenge: string, origin = home) {
      const cose = Buffer.concat([head(5, 5), Buffer.from([0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]), bytes(Buffer.from(jwk.x!, "base64url")), Buffer.from([0x22]), bytes(Buffer.from(jwk.y!, "base64url"))]);
      const data = auth(1 | 4 | 64, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]));
      const attestation = Buffer.concat([head(5, 3), text("fmt"), text("none"), text("attStmt"), head(5, 0), text("authData"), bytes(data)]);
      return { id: b64(id), rawId: b64(id), type: "public-key" as const, clientExtensionResults: {}, response: { clientDataJSON: b64(client("webauthn.create", challenge, origin)), attestationObject: b64(attestation), transports: ["internal" as const] } };
    },
    get(challenge: string, { origin = home, flags = 5 } = {}) {
      const data = auth(flags), clientData = client("webauthn.get", challenge, origin);
      const signature = sign("sha256", Buffer.concat([data, createHash("sha256").update(clientData).digest()]), privateKey);
      return { id: b64(id), rawId: b64(id), type: "public-key" as const, clientExtensionResults: {}, response: { clientDataJSON: b64(clientData), authenticatorData: b64(data), signature: b64(signature) } };
    },
  };
}
