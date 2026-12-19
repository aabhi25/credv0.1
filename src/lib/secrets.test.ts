import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { before, test } from "node:test";

before(() => {
  process.env.CREDENTIALS_KEY ??= randomBytes(32).toString("base64");
});

const big = { accounts: Array.from({ length: 40 }, (_, i) => ({ institution: "HDFC BANK", history: Array(48).fill({ code: "000", tone: "ok" }), i })) };

test("compressed and plain payloads both decrypt", async () => {
  const { decryptJson, encryptJson } = await import("./secrets");
  const plain = encryptJson(big);
  const packed = encryptJson(big, { compress: true });
  assert.match(plain, /^v1:/);
  assert.match(packed, /^v2:/);
  assert.deepEqual(decryptJson(plain), big);
  assert.deepEqual(decryptJson(packed), big);
  assert.ok(packed.length * 10 < plain.length, `compressed ${packed.length} vs ${plain.length}`);
});

test("a tampered payload is refused", async () => {
  const { decryptJson, encryptJson } = await import("./secrets");
  const [v, iv, tag, data] = encryptJson({ a: 1 }, { compress: true }).split(":");
  const flipped = Buffer.from(data, "base64");
  flipped[0] ^= 1;
  assert.throws(() => decryptJson([v, iv, tag, flipped.toString("base64")].join(":")));
  assert.throws(() => decryptJson("v3:a:b:c"), /Unrecognised/);
});
