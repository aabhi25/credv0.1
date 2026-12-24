import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanEmployeeFilters, employeeWhere } from "./employee-filters";

test("employee filters keep only what the page understands", () => {
  assert.deepEqual(cleanEmployeeFilters({ q: "  achal ", program: "p1", status: "never" }), { q: "achal", program: "p1", status: "never" });
  assert.deepEqual(cleanEmployeeFilters({ q: ["a", "b"], status: "admins" }), { q: undefined, program: undefined, status: undefined });
  assert.equal(cleanEmployeeFilters({ q: "x".repeat(500) }).q?.length, 100);
});

test("employee search stays inside the organization's employees", () => {
  const where = employeeWhere("org1", { q: "liqui", program: "p1", status: "temporary" });
  assert.deepEqual(where, {
    AND: [
      { organizationId: "org1", role: "EMPLOYEE" },
      { OR: [{ name: { contains: "liqui" } }, { email: { contains: "liqui" } }] },
      { programs: { some: { id: "p1" } } },
      { active: true, mustChangePassword: true },
    ],
  });
  assert.deepEqual(employeeWhere("org1", {}), { AND: [{ organizationId: "org1", role: "EMPLOYEE" }] });
});
