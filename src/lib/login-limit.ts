import { addHit, blockedFor, clearHits, removeHit, resetHits } from "./rate-limit";

const WINDOW_MS = 15 * 60_000;
/** Wrong passwords for one account from one network. */
export const PER_ACCOUNT = 10;
/** Wrong passwords from one network across all accounts. A whole office can share one address. */
export const PER_NETWORK = 30;

const id = (loginId: string) => loginId.trim().toLowerCase();
const accountPrefix = (loginId: string) => `login ${id(loginId)} `;
const accountKey = (loginId: string, ip: string) => `${accountPrefix(loginId)}${ip}`;
const networkKey = (ip: string) => `login-network ${ip}`;

export type LoginBlock = { minutes: number; reason: "ACCOUNT" | "NETWORK" };

/**
 * Starts a sign-in attempt. Returns why and for how long it's blocked, or null and counts it as a
 * wrong password until `loginSucceeded` takes that back. Counting before the password is checked
 * stops a burst of parallel guesses from slipping past the limit.
 */
export function startLogin(loginId: string, ip: string): LoginBlock | null {
  const account = blockedFor(accountKey(loginId, ip), PER_ACCOUNT);
  const network = blockedFor(networkKey(ip), PER_NETWORK);
  if (account || network) {
    return { minutes: Math.ceil(Math.max(account, network) / 60_000), reason: account ? "ACCOUNT" : "NETWORK" };
  }
  addHit(accountKey(loginId, ip), WINDOW_MS);
  addHit(networkKey(ip), WINDOW_MS);
  return null;
}

/** A correct password: this account starts afresh here, and the network's count drops by this attempt. */
export function loginSucceeded(loginId: string, ip: string): void {
  resetHits(accountKey(loginId, ip));
  removeHit(networkKey(ip));
}

/** A new password unblocks the account on every network. */
export function forgetLoginFailures(loginId: string): void {
  clearHits(accountPrefix(loginId));
}

export function loginBlockedMessage({ minutes, reason }: LoginBlock): string {
  const wait = `Try again in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  return reason === "ACCOUNT"
    ? `Too many wrong passwords for this account. ${wait}, or ask your administrator to reset the password.`
    : `Too many wrong passwords from this network. ${wait}.`;
}
