import assert from "node:assert/strict";
import { test } from "node:test";
import { bureauStatus } from "./bureaus";
import { retentionCutoff } from "./retention";
import { validRetentionDays } from "./retention-options";

test("applicants are due for deletion an hour before they reach the limit", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  assert.equal(retentionCutoff(7, now).toISOString(), "2026-12-03T13:00:00.000Z");
  assert.equal(retentionCutoff(1, now).toISOString(), "2026-12-09T13:00:00.000Z");
  assert.equal(retentionCutoff(90, now).toISOString(), "2026-09-11T13:00:00.000Z");
});

test("a limit is a whole number of days from 1 to 3650", () => {
  assert.equal(validRetentionDays("30"), 30);
  assert.equal(validRetentionDays(1), 1);
  assert.equal(validRetentionDays(3650), 3650);
  for (const bad of ["0", "-3", "2.5", "abc", "", null, 3651]) assert.equal(validRetentionDays(bad), null);
});

test("a bureau switched off by the organization is OFF only once it could run", () => {
  assert.equal(bureauStatus("EQUIFAX", true, true), "OFF");
  assert.equal(bureauStatus("EQUIFAX", true, false), "READY");
  assert.equal(bureauStatus("EQUIFAX", false, true), "NEEDS_CREDENTIALS");
  assert.equal(bureauStatus("CIBIL", true, true), "NOT_INTEGRATED");
});
