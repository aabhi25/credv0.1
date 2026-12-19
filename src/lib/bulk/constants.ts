// Bulk checks: shared by the server and the upload screen.

/** Most applicants in one file. */
export const MAX_BULK_ROWS = 100_000;
/** Rows sent to the server per request while uploading. */
export const UPLOAD_CHUNK_ROWS = 500;
/** A PAN checked for the same program this recently is reused instead of pulled again (when chosen). */
export const RECENT_DAYS = 30;
/** Rows that couldn't be read keep their details this long, so they can be downloaded and fixed. */
export const FIX_DAYS = 7;
/** Uploads never started are deleted after this long. */
export const UNSTARTED_HOURS = 24;
/** A batch pauses after this many bureau errors in a row, so a broken connection doesn't run through the file. */
export const ERROR_STREAK_LIMIT = 25;
/** How many checks go to the bureau at a time; superadmins choose, as the bureau allows. */
export const PARALLEL_OPTIONS = [1, 2, 5, 10, 20] as const;
export const DEFAULT_PARALLEL = 5;

/** The columns of an upload, as the server receives them. */
export type UploadRow = {
  name: string;
  mobile: string;
  pan: string;
  dob: string;
  address: string;
  state: string;
  pincode: string;
  monthlyIncome: string;
};

export type BatchStatus = "UPLOADING" | "READY" | "RUNNING" | "PAUSED" | "DONE" | "STOPPED";

export const BATCH_STATUS_LABELS: Record<BatchStatus, string> = {
  UPLOADING: "Upload not finished",
  READY: "Ready to start",
  RUNNING: "Running",
  PAUSED: "Paused",
  DONE: "Finished",
  STOPPED: "Stopped",
};

/** Row counts of a batch. */
export type BatchCounts = {
  invalid: number;
  duplicate: number;
  /** Checked for the same program lately; that result is used (or pulled again if not reusing). */
  recent: number;
  pending: number;
  done: number;
  cancelled: number;
  approved: number;
  declined: number;
  failed: number;
};

type CountRow = { status: string; result: string | null; count: number };

/** Adds up rows grouped by status and result. */
export function summarizeCounts(groups: CountRow[]): BatchCounts {
  const c: BatchCounts = { invalid: 0, duplicate: 0, recent: 0, pending: 0, done: 0, cancelled: 0, approved: 0, declined: 0, failed: 0 };
  for (const g of groups) {
    if (g.status === "INVALID") c.invalid += g.count;
    else if (g.status === "DUPLICATE") c.duplicate += g.count;
    else if (g.status === "RECENT") c.recent += g.count;
    else if (g.status === "PENDING" || g.status === "SENDING") c.pending += g.count;
    else if (g.status === "DONE") c.done += g.count;
    else if (g.status === "CANCELLED") c.cancelled += g.count;
    if (g.status === "DONE" || g.status === "RECENT") {
      if (g.result === "APPROVED") c.approved += g.count;
      else if (g.result === "DECLINED") c.declined += g.count;
      else if (g.result === "ERROR") c.failed += g.count;
    }
  }
  return c;
}

/** Bureau pulls a batch makes in all (or made, once finished). */
export function pullsFor(c: BatchCounts, reuseRecent: boolean): number {
  return c.pending + c.done + (reuseRecent ? 0 : c.recent);
}

/** "about 3 hours", from rows left and the pace so far (rows per minute). */
export function timeLeft(rowsLeft: number, perMinute: number): string | null {
  if (rowsLeft <= 0 || perMinute <= 0) return null;
  const minutes = Math.ceil(rowsLeft / perMinute);
  if (minutes < 2) return "about a minute";
  if (minutes < 90) return `about ${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `about ${hours} hours`;
  return `about ${Math.round(hours / 24)} days`;
}
