/** Choices for how long applicant details are kept. Safe to use in the browser. */
export const RETENTION_PRESETS = [1, 3, 7, 15, 30, 60, 90, 180, 365] as const;
export const MAX_RETENTION_DAYS = 3650;

/** A whole number of days from 1 to MAX_RETENTION_DAYS, or null if it isn't one. */
export function validRetentionDays(value: unknown): number | null {
  const days = Number(value);
  return Number.isInteger(days) && days >= 1 && days <= MAX_RETENTION_DAYS ? days : null;
}

export const daysLabel = (days: number) => `${days} day${days === 1 ? "" : "s"}`;

export type RetentionResult = { error?: string; ok?: string };

export const RETENTION_RANGE_ERROR = `Enter a whole number of days from 1 to ${MAX_RETENTION_DAYS}`;

/** The message after saving a limit. */
export function retentionSaved(days: number | null, deleted: number): string {
  if (days === null) return "Saved. Applicant details are now kept until someone deletes them.";
  return `Saved. Applicant details are deleted ${daysLabel(days)} after their check${
    deleted ? `; ${deleted} older record${deleted === 1 ? " was" : "s were"} deleted now` : ""
  }.`;
}
