import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

// AES-256-GCM for secrets stored in the database (bureau credentials, credit reports, bulk uploads).
// Format: v1:<iv>:<auth tag>:<ciphertext>, each base64. v2 is the same with the JSON gzipped before
// encrypting: encrypted data can't be compressed afterwards, and a credit report shrinks about 30 times.

function key(): Buffer {
  const raw = process.env.CREDENTIALS_KEY;
  const buf = raw ? Buffer.from(raw, "base64") : Buffer.alloc(0);
  if (buf.length !== 32) {
    throw new Error("CREDENTIALS_KEY must be set to 32 random bytes, base64-encoded (see .env.example)");
  }
  return buf;
}

export function encryptJson(value: unknown, { compress = false }: { compress?: boolean } = {}): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const json = Buffer.from(JSON.stringify(value), "utf8");
  const data = Buffer.concat([cipher.update(compress ? gzipSync(json) : json), cipher.final()]);
  return [compress ? "v2" : "v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

export function decryptJson<T>(payload: string): T {
  const [version, iv, tag, data] = payload.split(":");
  if ((version !== "v1" && version !== "v2") || !iv || !tag || !data) throw new Error("Unrecognised encrypted payload");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  const plain = Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]);
  return JSON.parse((version === "v2" ? gunzipSync(plain) : plain).toString("utf8")) as T;
}
