import assert from "node:assert/strict";
import { test } from "node:test";
import { codeFor, makePayload, parsePayload, QR_STEP_SECONDS, verify } from "../src/lib/qr.ts";

// Reference values computed by the database function qr_code_for() (PostgreSQL pgcrypto).
test("phone codes match the server", () => {
  assert.equal(codeFor("secret-e1", 59241234), "45dcc021");
  assert.equal(codeFor("0f3a9c", 1), "2174958d");
});

test("payload round trip and offline verify", () => {
  const now = 1_800_000_000_000;
  const p = parsePayload(makePayload("emp-1", "s3cret", now));
  assert.ok(p);
  assert.equal(p.employeeId, "emp-1");
  assert.ok(verify(p.code, "s3cret", now));
  assert.ok(verify(p.code, "s3cret", now + QR_STEP_SECONDS * 1000), "one step of clock drift is accepted");
  assert.ok(!verify(p.code, "s3cret", now + 5 * QR_STEP_SECONDS * 1000), "a screenshot stops working after about a minute");
  assert.ok(!verify(p.code, "other", now), "wrong secret is rejected");
});

test("rejects foreign QR codes", () => {
  assert.equal(parsePayload("https://example.com"), null);
  assert.equal(parsePayload("ST1:abc:XYZ"), null);
});
