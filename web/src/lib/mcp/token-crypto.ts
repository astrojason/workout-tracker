import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Every credential the MCP server hands out (client ids, auth codes, access and refresh tokens)
// is a payload encrypted and authenticated with MCP_TOKEN_SECRET (AES-256-GCM). The server keeps
// no state: whatever it needs is inside the token, and nobody without the secret can read or
// forge one. Changing the secret invalidates every token at once (a "disconnect everything").

const MIN_SECRET_LENGTH = 32;

function keyFor(secret: string): Buffer {
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`MCP_TOKEN_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters`);
  }
  return createHash("sha256").update(secret).digest();
}

export function seal(payload: unknown, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

// The payload, or null when the token is malformed, forged, or sealed with another secret.
export function unseal<T = unknown>(token: string, secret: string): T | null {
  const key = keyFor(secret);
  const raw = Buffer.from(token ?? "", "base64url");
  if (raw.length < 12 + 16 + 1) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const json = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    return JSON.parse(json) as T;
  } catch {
    // Not an error to surface: a bad token is an expected input, answered as "invalid" (null).
    return null;
  }
}
