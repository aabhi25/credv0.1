import { str, type Json } from "./json";

// Payment / account status codes (Equifax spec Appendix I).

/** Days-past-due bands that count as a serious delinquency ("default"). */
export const SEVERE_DPD = new Set(["90+", "120+", "180+", "360+", "540+", "720+"]);
/** Statuses that count as a default whatever the days past due. */
export const SEVERE_STATUS = new Set([
  "WOF", // written off
  "WOAS",
  "APWO",
  "PWOC",
  "PWOS",
  "SET", // settled
  "APS",
  "AS",
  "RPS",
  "SF", // suit filed
  "WDF", // wilful default
  "DBT", // doubtful
  "LOSS",
  "SUB", // sub-standard
  "BK", // bankruptcy
  "FPD", // first payment default
  "GI", // guarantee invoked
]);
export const WRITE_OFF_STATUS = new Set(["WOF", "WOAS", "APWO", "PWOC", "PWOS"]);

/** Top of each days-past-due band, e.g. "30+" is 30–59 days. */
export const DPD_BAND_TOP: Record<string, number> = {
  "000": 0, "01+": 29, "30+": 59, "60+": 89, "90+": 119, "120+": 179, "180+": 359, "360+": 539, "540+": 719, "720+": 9999,
};

/** Gold loan account types: Appendix A codes 07 and 30, or their names. */
export function isGoldLoan(account: Json) {
  const type = str(account.AccountType);
  return /gold/i.test(type) || ["07", "30"].includes(type);
}
