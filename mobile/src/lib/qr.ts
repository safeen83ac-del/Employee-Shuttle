// Rotating QR codes. Must match qr_code_for() in supabase/migrations/..._functions.sql:
//   code = first 8 hex chars of HMAC-SHA256(key = secret, message = 30-second step as decimal text)
// The employee phone makes codes offline; the driver phone checks them offline with the
// passenger secrets it downloaded at trip start. The server checks again on upload.
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

export const QR_STEP_SECONDS = 30;
const PREFIX = "ST1";

export const stepAt = (ms: number) => Math.floor(ms / 1000 / QR_STEP_SECONDS);

export function codeFor(secret: string, step: number): string {
  return bytesToHex(hmac(sha256, utf8ToBytes(secret), utf8ToBytes(String(step)))).slice(0, 8);
}

export function makePayload(employeeId: string, secret: string, nowMs = Date.now()): string {
  return `${PREFIX}:${employeeId}:${codeFor(secret, stepAt(nowMs))}`;
}

export function parsePayload(data: string): { employeeId: string; code: string } | null {
  const parts = data.split(":");
  if (parts.length !== 3 || parts[0] !== PREFIX || !/^[0-9a-f]{8}$/.test(parts[2])) return null;
  return { employeeId: parts[1], code: parts[2] };
}

// Accepts the current step and one either side, to allow for clock drift between phones.
export function verify(code: string, secret: string, nowMs = Date.now()): boolean {
  const s = stepAt(nowMs);
  return [s - 1, s, s + 1].some((x) => codeFor(secret, x) === code);
}
