import assert from "node:assert/strict";
import { test } from "node:test";
import { checkAccess, reportPath } from "./check-access";

const program = (employeesOnly: boolean) => ({ id: "p1", organizationId: "org1", employeesOnly });
const user = (over: Record<string, unknown>) =>
  ({
    id: "u1",
    name: "Ravi",
    role: "EMPLOYEE",
    organizationId: "org1",
    programIds: ["p1"],
    mustChangePassword: false,
    viewingOrganizationId: null,
    ...over,
  }) as unknown as Parameters<typeof checkAccess>[1];

test("open links work for anyone, and credit only the employee whose program it is", () => {
  assert.deepEqual(checkAccess(program(false), null), { ok: true, checker: null });
  assert.deepEqual(checkAccess(program(false), user({})), { ok: true, checker: { id: "u1", name: "Ravi" } });
  assert.deepEqual(checkAccess(program(false), user({ programIds: ["p2"] })), { ok: true, checker: null });
  assert.deepEqual(checkAccess(program(false), user({ role: "ADMIN", programIds: [] })), { ok: true, checker: null });
});

test("employee-only links open just for that program's employees and the organization's admins", () => {
  assert.deepEqual(checkAccess(program(true), null), { ok: false, reason: "SIGN_IN" });
  assert.deepEqual(checkAccess(program(true), user({})), { ok: true, checker: { id: "u1", name: "Ravi" } });
  assert.deepEqual(checkAccess(program(true), user({ programIds: ["p2"] })), { ok: false, reason: "NOT_YOURS" });
  assert.deepEqual(checkAccess(program(true), user({ programIds: [] })), { ok: false, reason: "NOT_YOURS" });
  assert.deepEqual(checkAccess(program(true), user({ organizationId: "org2" })), { ok: false, reason: "NOT_YOURS" });
  assert.equal(checkAccess(program(true), user({ role: "ADMIN", programIds: [] })).ok, true);
  assert.equal(checkAccess(program(true), user({ role: "ADMIN", organizationId: "org2" })).ok, false);
  const viewing = user({ role: "SUPERADMIN", organizationId: null, programIds: [], viewingOrganizationId: "org1" });
  assert.equal(checkAccess(program(true), viewing).ok, true);
  assert.equal(checkAccess(program(true), user({ role: "SUPERADMIN", organizationId: null, programIds: [] })).ok, false);
});

test("an employee with several programs can use each of them", () => {
  const several = user({ programIds: ["p0", "p1", "p3"] });
  assert.deepEqual(checkAccess(program(true), several), { ok: true, checker: { id: "u1", name: "Ravi" } });
  assert.deepEqual(checkAccess({ id: "p2", organizationId: "org1", employeesOnly: true }, several), { ok: false, reason: "NOT_YOURS" });
});

test("an employee still on a temporary password must change it first", () => {
  assert.deepEqual(checkAccess(program(true), user({ mustChangePassword: true })), { ok: false, reason: "CHANGE_PASSWORD" });
  assert.deepEqual(checkAccess(program(false), user({ mustChangePassword: true })), { ok: false, reason: "CHANGE_PASSWORD" });
});

test("the full report link goes only to the employee credited with the check, or the organization's admins", () => {
  assert.equal(reportPath(null, null, "org1", "c1"), null);
  assert.equal(reportPath(user({}), "u1", "org1", "c1"), "/staff/checks/c1");
  assert.equal(reportPath(user({}), null, "org1", "c1"), null, "an employee not credited, e.g. not given the program");
  assert.equal(reportPath(user({}), "u2", "org1", "c1"), null);
  assert.equal(reportPath(user({ organizationId: "org2" }), "u1", "org1", "c1"), null);
  assert.equal(reportPath(user({ role: "ADMIN", programIds: [] }), null, "org1", "c1"), "/admin/applicants/c1");
  assert.equal(reportPath(user({ role: "ADMIN", organizationId: "org2" }), null, "org1", "c1"), null);
  const viewing = user({ role: "SUPERADMIN", organizationId: null, programIds: [], viewingOrganizationId: "org1" });
  assert.equal(reportPath(viewing, null, "org1", "c1"), "/admin/applicants/c1");
  assert.equal(reportPath(user({ role: "SUPERADMIN", organizationId: null, viewingOrganizationId: null }), null, "org1", "c1"), null);
});
