import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import { decryptSecret, encryptSecret } from "@/lib/crypto/secret-box";

const key = randomBytes(32);

describe("secret-box", () => {
  it("round-trips a secret", () => {
    const token = "rw_token_0123456789";
    expect(decryptSecret(encryptSecret(token, key), key)).toBe(token);
  });

  it("does not contain the plaintext and differs on every call", () => {
    const token = "rw_token_0123456789";
    const a = encryptSecret(token, key);
    const b = encryptSecret(token, key);
    expect(a).not.toContain(token);
    expect(a).not.toBe(b);
  });

  it("rejects a tampered payload or the wrong key", () => {
    const payload = encryptSecret("secret", key);
    const parts = payload.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join("."), key)).toThrow();
    expect(() => decryptSecret(payload, randomBytes(32))).toThrow();
  });

  it("rejects an unrecognized format", () => {
    expect(() => decryptSecret("nope", key)).toThrow(/Unrecognized/);
  });
});
