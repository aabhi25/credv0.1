import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { forgetLoginFailures, loginBlockedMessage, loginSucceeded, PER_ACCOUNT, PER_NETWORK, startLogin } from "./login-limit";

let n = 0;
/** A fresh network address per test, since the limiter's counts are shared across tests. */
const network = () => `10.0.0.${++n}`;

function failTimes(loginId: string, ip: string, times: number) {
  for (let i = 0; i < times; i++) assert.equal(startLogin(loginId, ip), null);
}

test("correct passwords never count, so an office signing in all day isn't blocked", () => {
  const ip = network();
  for (let i = 0; i < 100; i++) {
    assert.equal(startLogin(`employee${i}@liquicap.test`, ip), null);
    loginSucceeded(`employee${i}@liquicap.test`, ip);
  }
});

test("wrong passwords block that account on that network only", () => {
  const ip = network();
  failTimes("admin@liquicap.test", ip, PER_ACCOUNT);
  assert.equal(startLogin("admin@liquicap.test", ip)?.reason, "ACCOUNT");
  assert.equal(startLogin("ADMIN@liquicap.test ", ip)?.reason, "ACCOUNT");
  assert.equal(startLogin("other@liquicap.test", ip), null);
  assert.equal(startLogin("admin@liquicap.test", network()), null);
});

test("a new password unblocks the account at once", () => {
  const ip = network();
  failTimes("admin@liquicap.test", ip, PER_ACCOUNT);
  assert.ok(startLogin("admin@liquicap.test", ip));
  forgetLoginFailures("Admin@Liquicap.test");
  assert.equal(startLogin("admin@liquicap.test", ip), null);
});

test("a new password for one account leaves a similar-looking one blocked", () => {
  const ip = network();
  failTimes("ops", ip, PER_ACCOUNT);
  failTimes("ops2", ip, PER_ACCOUNT);
  forgetLoginFailures("ops");
  assert.equal(startLogin("ops", ip), null);
  assert.equal(startLogin("ops2", ip)?.reason, "ACCOUNT");
});

test("signing in correctly starts that account afresh", () => {
  const ip = network();
  failTimes("admin@liquicap.test", ip, PER_ACCOUNT - 1);
  assert.equal(startLogin("admin@liquicap.test", ip), null);
  loginSucceeded("admin@liquicap.test", ip);
  failTimes("admin@liquicap.test", ip, PER_ACCOUNT);
  assert.ok(startLogin("admin@liquicap.test", ip));
});

test("guessing across many accounts blocks the network", () => {
  const ip = network();
  for (let i = 0; i < PER_NETWORK; i++) failTimes(`guess${i}`, ip, 1);
  assert.equal(startLogin("someone-new", ip)?.reason, "NETWORK");
  forgetLoginFailures("someone-new");
  assert.equal(startLogin("someone-new", ip)?.reason, "NETWORK");
  assert.equal(startLogin("someone-new", network()), null);
});

test("a correct sign-in from a network takes back only its own attempt", () => {
  const ip = network();
  for (let i = 0; i < PER_NETWORK - 1; i++) failTimes(`guess${i}`, ip, 1);
  assert.equal(startLogin("staff@liquicap.test", ip), null);
  loginSucceeded("staff@liquicap.test", ip);
  assert.equal(startLogin("another", ip), null);
  assert.equal(startLogin("one-more", ip)?.reason, "NETWORK");
});

test("a block lifts 15 minutes after the first wrong password, however often they retry", () => {
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    const ip = network();
    failTimes("admin@liquicap.test", ip, PER_ACCOUNT);
    mock.timers.tick(5 * 60_000);
    for (let i = 0; i < 20; i++) assert.equal(startLogin("admin@liquicap.test", ip)?.minutes, 10);
    mock.timers.tick(10 * 60_000);
    assert.equal(startLogin("admin@liquicap.test", ip), null);
  } finally {
    mock.timers.reset();
  }
});

test("the message says how long to wait and what helps", () => {
  assert.equal(
    loginBlockedMessage({ minutes: 12, reason: "ACCOUNT" }),
    "Too many wrong passwords for this account. Try again in 12 minutes, or ask your administrator to reset the password.",
  );
  assert.equal(loginBlockedMessage({ minutes: 1, reason: "NETWORK" }), "Too many wrong passwords from this network. Try again in 1 minute.");
});
