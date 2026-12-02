// The programs every organization starts with, from Caprion's credit policy sheet (December 2026).
// Admins can change or delete them like any other program.

/** Rules shared by every default program, and the starting point for new ones. */
export const DEFAULT_POLICY = {
  bureau: "EQUIFAX",
  inquiryPurpose: "06", // Consumer Loan
  minScore: 701, // above 700
  maxDpd6m: 30,
  maxDpd12m: 60,
  maxDpd24m: 89, // under 90
  dpdMinAmount: 5000,
  writeOffMonths: 24,
  writeOffMinAmount: 2000,
  maxEnquiries30d: 4, // fewer than 5
  ignoreGoldLoans: true,
  maxDefaults: null,
  // Not in the sheet.
  minAge: 21,
  maxAge: 60,
};

export const DEFAULT_PROGRAMS = [
  { template: "edtech", name: "EdTech", category: "Education", minIncome: 18000, maxDtiPct: 60, approvedLimit: 40000 },
  { template: "solar", name: "Solar", category: "Solar", minIncome: 25000, maxDtiPct: 70, approvedLimit: 100000 },
  { template: "jewellery", name: "Jewellery", category: "Jewellery", minIncome: 25000, maxDtiPct: 60, approvedLimit: 50000 },
  { template: "home-improvement", name: "Home Improvement", category: "Home Improvement", minIncome: 50000, maxDtiPct: 70, approvedLimit: 200000 },
];

export function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** `base`, or `base-2`, `base-3`… if that link is taken. */
export function uniqueSlug(base: string, taken: Set<string>) {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
