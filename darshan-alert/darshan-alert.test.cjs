// Run: node --test darshan-alert/darshan-alert.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// Evaluated by hand because this repo's package.json makes .js files ES modules.
const mod = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, 'darshan-alert.user.js'), 'utf8'))(mod);
const { datesBetween, problemWith, waitSeconds, check, LoggedOut } = mod.exports;

const S = { from: '2027-02-08', to: '2027-02-10', people: 4, types: ['d1'], ntfyTopic: 't' };
const fresh = () => ({ alerted: [], loggedIn: true, failures: 0 });
const site = (dates, left, log = []) => async (p) => {
  log.push(p);
  return p.includes('ummary') ? { availableDatesList: dates }
    : { darshanSlots: [{ slotId: 7, slotName: '9-11 AM', noOfTicketsAvailable: left }], aartiSlots: [{ slotId: 8, slotName: 'Mangala', noOfTicketsAvailable: left }] };
};
const outbox = (ok = true) => { const sent = []; return [sent, async (...a) => { sent.push(a); return ok; }]; };

test('alerts once while open, and again after closing and reopening', async () => {
  const [sent, send] = outbox();
  let st = fresh();
  for (const left of [10, 10, 0, 10]) st = (await check(S, st, site(['2027-02-09'], left), send)).state;
  assert.equal(sent.length, 2);
  assert.match(sent[0][1], /2027-02-09, 9-11 AM: 10 left/);
});
test('ignores other dates and slots too small for the group', async () => {
  const [sent, send] = outbox();
  const log = [];
  await check(S, fresh(), site(['2027-02-20'], 50, log), send);
  assert.deepEqual(log, ['eDarshan/darshansummary/100001']);
  await check(S, fresh(), site(['2027-02-09'], 3), send);
  assert.equal(sent.length, 0);
});
test('uses the aarti endpoints and the unpadded date the site uses', async () => {
  const [sent, send] = outbox();
  const log = [];
  await check({ ...S, types: ['a4'] }, fresh(), site(['2027-02-09'], 5, log), send);
  assert.deepEqual(log, ['eAarti/aartiSummary/100004', 'eAarti/aartiAvailability/2027-2-9/100004']);
  assert.equal(sent.length, 1);
});
test('retries an alert that could not be sent', async () => {
  const [, bad] = outbox(false);
  const r = await check(S, fresh(), site(['2027-02-09'], 9), bad);
  assert.deepEqual(r.state.alerted, []);
});
test('logout alerts once and keeps what was already alerted', async () => {
  const [sent, send] = outbox();
  const out = async () => { throw new LoggedOut(); };
  let st = { ...fresh(), alerted: ['x'] };
  for (let i = 0; i < 3; i++) st = (await check(S, st, out, send)).state;
  assert.equal(sent.length, 1);
  assert.deepEqual(st.alerted, ['x']);
});
test('an unexpected reply is a failure, reported on the third', async () => {
  const [sent, send] = outbox();
  let st = fresh();
  for (let i = 0; i < 4; i++) st = (await check(S, st, async () => ({}), send)).state;
  assert.equal(st.failures, 4);
  assert.equal(sent.length, 1);
});
test('dates, settings and back-off', () => {
  assert.deepEqual(datesBetween('2027-02-27', '2027-03-01'), ['2027-02-27', '2027-02-28', '2027-03-01']);
  assert.equal(problemWith(S), '');
  assert.match(problemWith({ ...S, to: '2027-02-01' }), /before/);
  assert.match(problemWith({ ...S, to: '2027-12-01' }), /at most/);
  assert.equal(waitSeconds(5, 0), 60);
  assert.equal(waitSeconds(90, 9), 900);
});
