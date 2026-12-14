import { randomBytes } from "node:crypto";

/** The address a user emails their notebooks to: `<token>@<domain>`. */
export function inboundAddress(token: string, domain: string): string {
  return `${token}@${domain}`;
}

/** 32 lowercase hex chars (128 random bits), like the signup trigger makes. */
export function generateInboundToken(): string {
  return randomBytes(16).toString("hex");
}
