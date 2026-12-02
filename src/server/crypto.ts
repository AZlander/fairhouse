// Section 3: random secrets from a cryptographic source, stored only as
// SHA-256 hashes. Tokens are 32 random bytes, base64url-encoded for URLs.
import { createHash, randomBytes } from "node:crypto";

export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
