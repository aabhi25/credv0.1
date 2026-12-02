import assert from "node:assert/strict";
import { test } from "node:test";
import { bureauStatus } from "./bureaus";
import { RETENTION_DAYS, retentionCutoff } from "./retention";

test("applicants are due for deletion an hour before they turn 7 days old", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  assert.equal(RETENTION_DAYS, 7);
  assert.equal(retentionCutoff(now).toISOString(), "2026-12-03T13:00:00.000Z");
});

test("a bureau switched off by the organization is OFF only once it could run", () => {
  assert.equal(bureauStatus("EQUIFAX", true, true), "OFF");
  assert.equal(bureauStatus("EQUIFAX", true, false), "READY");
  assert.equal(bureauStatus("EQUIFAX", false, true), "NEEDS_CREDENTIALS");
  assert.equal(bureauStatus("CIBIL", true, true), "NOT_INTEGRATED");
});
