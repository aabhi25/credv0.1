import assert from "node:assert/strict";
import { test } from "node:test";
import { checkAccess } from "./check-access";

const program = (employeesOnly: boolean) => ({ id: "p1", organizationId: "org1", employeesOnly });
const user = (over: Record<string, unknown>) =>
  ({
    id: "u1",
    name: "Ravi",
    role: "EMPLOYEE",
    organizationId: "org1",
    programId: "p1",
    mustChangePassword: false,
    viewingOrganizationId: null,
    ...over,
  }) as unknown as Parameters<typeof checkAccess>[1];

test("open links work for anyone, and credit only the employee whose program it is", () => {
  assert.deepEqual(checkAccess(program(false), null), { ok: true, checker: null });
  assert.deepEqual(checkAccess(program(false), user({})), { ok: true, checker: { id: "u1", name: "Ravi" } });
  assert.deepEqual(checkAccess(program(false), user({ programId: "p2" })), { ok: true, checker: null });
  assert.deepEqual(checkAccess(program(false), user({ role: "ADMIN", programId: null })), { ok: true, checker: null });
});

test("employee-only links open just for that program's employees and the organization's admins", () => {
  assert.deepEqual(checkAccess(program(true), null), { ok: false, reason: "SIGN_IN" });
  assert.deepEqual(checkAccess(program(true), user({})), { ok: true, checker: { id: "u1", name: "Ravi" } });
  assert.deepEqual(checkAccess(program(true), user({ programId: "p2" })), { ok: false, reason: "NOT_YOURS" });
  assert.deepEqual(checkAccess(program(true), user({ programId: null })), { ok: false, reason: "NOT_YOURS" });
  assert.deepEqual(checkAccess(program(true), user({ organizationId: "org2" })), { ok: false, reason: "NOT_YOURS" });
  assert.equal(checkAccess(program(true), user({ role: "ADMIN", programId: null })).ok, true);
  assert.equal(checkAccess(program(true), user({ role: "ADMIN", organizationId: "org2" })).ok, false);
  const viewing = user({ role: "SUPERADMIN", organizationId: null, programId: null, viewingOrganizationId: "org1" });
  assert.equal(checkAccess(program(true), viewing).ok, true);
  assert.equal(checkAccess(program(true), user({ role: "SUPERADMIN", organizationId: null, programId: null })).ok, false);
});

test("an employee still on a temporary password must change it first", () => {
  assert.deepEqual(checkAccess(program(true), user({ mustChangePassword: true })), { ok: false, reason: "CHANGE_PASSWORD" });
  assert.deepEqual(checkAccess(program(false), user({ mustChangePassword: true })), { ok: false, reason: "CHANGE_PASSWORD" });
});
