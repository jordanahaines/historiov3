import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM for secrets stored in the database (third-party access tokens).
 * Format: `v1.<iv>.<tag>.<ciphertext>`, each part base64url. The key is a
 * 32-byte value, base64-encoded, in READWISE_TOKEN_ENCRYPTION_KEY
 * (generate one with `openssl rand -base64 32`).
 */
const KEY_ENV = "READWISE_TOKEN_ENCRYPTION_KEY";

function loadKey(raw: string | undefined = process.env[KEY_ENV]): Buffer {
  if (!raw) throw new Error(`${KEY_ENV} is not set`);
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error(`${KEY_ENV} must be 32 bytes, base64-encoded`);
  }
  return key;
}

export function encryptSecret(plaintext: string, key = loadKey()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptSecret(payload: string, key = loadKey()): string {
  const [version, iv, tag, ciphertext] = payload.split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext) {
    throw new Error("Unrecognized encrypted secret");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
