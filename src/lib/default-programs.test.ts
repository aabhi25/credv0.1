import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_POLICY, DEFAULT_PROGRAMS, uniqueSlug } from "./default-programs";
import { programSchema } from "./validation";

describe("default programs", () => {
  it("match Caprion's sheet", () => {
    const sheet = DEFAULT_PROGRAMS.map(({ name, minIncome, maxDtiPct, approvedLimit }) => [name, minIncome, maxDtiPct, approvedLimit]);
    assert.deepEqual(sheet, [
      ["EdTech", 18000, 60, 40000],
      ["Solar", 25000, 70, 100000],
      ["Jewellery", 25000, 60, 50000],
      ["Home Improvement", 50000, 70, 200000],
    ]);
  });

  it("pass the same checks as a program saved from the form", () => {
    for (const { template, ...program } of DEFAULT_PROGRAMS) {
      const parsed = programSchema.safeParse({ ...DEFAULT_POLICY, ...program, slug: `acme-${template}`, description: "", active: true });
      assert.ok(parsed.success, `${template}: ${parsed.error?.message}`);
    }
  });

  it("get a free link address", () => {
    assert.equal(uniqueSlug("acme-edtech", new Set()), "acme-edtech");
    assert.equal(uniqueSlug("acme-edtech", new Set(["acme-edtech", "acme-edtech-2"])), "acme-edtech-3");
  });
});
