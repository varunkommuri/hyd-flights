// ==UserScript==
// @name         Ram Mandir darshan slot alert
// @namespace    darshan-alert
// @version      1.0.0
// @description  Watches darshan/aarti slots from your own logged-in tab and alerts your phone. It never books anything.
// @match        https://online.srjbtkshetra.org/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      ntfy.sh
// @connect      api.callmebot.com
// ==/UserScript==

(function () {
  'use strict';

  const SITE = 'https://online.srjbtkshetra.org/#/mobileVerification';
  const TYPES = [
    { key: 'd1', kind: 'darshan', id: 100001, name: 'Ramlala Darshan' },
    { key: 'd2', kind: 'darshan', id: 100002, name: 'Ramlala Darshan (Tatkal)' },
    { key: 'd3', kind: 'darshan', id: 100003, name: 'Ramlala & Ram Parivar Darshan' },
    { key: 'd4', kind: 'darshan', id: 100004, name: 'Ramlala & Ram Parivar Darshan (Tatkal)' },
    { key: 'a1', kind: 'aarti', id: 100001, name: 'Ramlala Aarti' },
    { key: 'a2', kind: 'aarti', id: 100002, name: 'Ramlala Aarti (Tatkal)' },
    { key: 'a3', kind: 'aarti', id: 100003, name: 'Ram Parivar Aarti' },
    { key: 'a4', kind: 'aarti', id: 100004, name: 'Ram Parivar Aarti (Tatkal)' },
  ];
  const MAX_DAYS = 10;
  const MIN_SECONDS = 60;

  class LoggedOut extends Error {}

  // ---- Logic (no browser needed; covered by the tests) ----

  function datesBetween(from, to) {
    const out = [];
    const d = new Date(`${from}T00:00:00Z`);
    const end = new Date(`${to}T00:00:00Z`);
    while (d <= end && out.length <= MAX_DAYS) {
      out.push(d.toISOString().slice(0, 10));
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return out;
  }

  function problemWith(s) {
    if (!s.from || !s.to) return 'Choose the first and last date.';
    const n = datesBetween(s.from, s.to).length;
    if (!n) return 'The last date is before the first date.';
    if (n > MAX_DAYS) return `Watch at most ${MAX_DAYS} days at once.`;
    if (!s.types.length) return 'Choose at least one darshan or aarti.';
    if (!(s.people >= 1)) return 'Enter the number of people.';
    if (!s.ntfyTopic && !(s.waPhone && s.waKey)) return 'Set up phone push or WhatsApp.';
    return '';
  }

  // Returns every slot that currently has room for the whole group.
  // Throws on an unexpected reply, so a site change is never read as "no slots".
  async function findOpen(s, get) {
    const wanted = new Set(datesBetween(s.from, s.to));
    const open = [];
    for (const t of TYPES.filter((x) => s.types.includes(x.key))) {
      const [summary, avail, list] = t.kind === 'darshan'
        ? ['eDarshan/darshansummary', 'eDarshan/darshanAvailability', 'darshanSlots']
        : ['eAarti/aartiSummary', 'eAarti/aartiAvailability', 'aartiSlots'];
      const sum = await get(`${summary}/${t.id}`);
      if (!sum || !Array.isArray(sum.availableDatesList)) throw new Error('Unexpected calendar reply');
      for (const date of sum.availableDatesList.filter((d) => wanted.has(d))) {
        const [y, m, d] = date.split('-').map(Number);
        const day = await get(`${avail}/${y}-${m}-${d}/${t.id}`);
        if (!day || !Array.isArray(day[list])) throw new Error('Unexpected slot reply');
        for (const slot of day[list]) {
          const left = Number(slot.noOfTicketsAvailable) || 0;
          if (left >= s.people) {
            open.push({ key: `${t.key}|${date}|${slot.slotId}`, text: `${t.name}, ${date}, ${slot.slotName}: ${left} left` });
          }
        }
      }
    }
    return open;
  }

  function waitSeconds(base, failures) {
    return Math.min(Math.max(MIN_SECONDS, base) * 2 ** Math.min(failures, 5), 900);
  }

  // One check. `state` = { alerted: [keys], loggedIn, failures }.
  async function check(s, state, get, send) {
    try {
      const open = await findOpen(s, get);
      const seen = new Set(state.alerted);
      const fresh = open.filter((o) => !seen.has(o.key));
      let undelivered = false;
      if (fresh.length) {
        const lines = fresh.slice(0, 8).map((o) => o.text);
        if (fresh.length > 8) lines.push(`and ${fresh.length - 8} more`);
        undelivered = !(await send('Darshan slots open', lines.join('\n'), true));
      }
      // Slots that closed are forgotten, so they alert again if they reopen.
      // Slots whose alert did not go out stay fresh and are retried.
      const keep = undelivered ? open.filter((o) => seen.has(o.key)) : open;
      return {
        state: { alerted: keep.map((o) => o.key), loggedIn: true, failures: 0 },
        status: undelivered ? 'Slots are open, but the alert could not be sent!'
          : open.length ? `${open.length} matching slot(s) open now` : 'No matching slots yet',
      };
    } catch (e) {
      if (e instanceof LoggedOut) {
        let loggedIn = false;
        if (state.loggedIn) loggedIn = !(await send('Darshan watch paused', 'The site logged you out. Log in again to keep watching.', false));
        return { state: { ...state, loggedIn, failures: 0 }, status: 'Paused: log in to the site' };
      }
      const failures = state.failures + 1;
      if (failures === 3) await send('Darshan watch has a problem', `Three checks in a row failed (${e.message}).`, false);
      return { state: { ...state, failures }, status: `Check failed: ${e.message}` };
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { datesBetween, problemWith, findOpen, waitSeconds, check, LoggedOut };
    return;
  }

  // ---- Browser part ----

  const randomTopic = () => 'darshan-' + [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const settings = Object.assign(
    { from: '', to: '', people: 1, types: ['d1', 'd3'], seconds: 90, ntfyTopic: randomTopic(), waPhone: '', waKey: '', on: false },
    GM_getValue('settings', {}));
  let state = Object.assign({ alerted: [], loggedIn: false, failures: 0 }, GM_getValue('state', {}));
  const save = () => { GM_setValue('settings', settings); GM_setValue('state', state); };
  save();

  async function siteGet(path) {
    const token = localStorage.getItem('tof-auth-token');
    if (!token) throw new LoggedOut();
    const r = await fetch(`/api/v1/${path}`, { headers: { 'tof-auth-token': token }, signal: AbortSignal.timeout(30000) });
    if (r.status === 401) throw new LoggedOut();
    if (!r.ok) throw new Error(`site returned ${r.status}`);
    return r.json();
  }

  function request(opts) {
    return new Promise((resolve) => GM_xmlhttpRequest({
      timeout: 20000, ...opts,
      onload: (r) => resolve(r.status >= 200 && r.status < 300),
      onerror: () => resolve(false), ontimeout: () => resolve(false),
    }));
  }

  function push(title, message, urgent, delay) {
    const body = { topic: settings.ntfyTopic, title, message, priority: urgent ? 5 : 4, click: SITE };
    if (delay) body.delay = String(delay);
    return request({ method: 'POST', url: 'https://ntfy.sh/', headers: { 'Content-Type': 'application/json' }, data: JSON.stringify(body) });
  }

  function whatsapp(title, message) {
    const q = new URLSearchParams({ phone: settings.waPhone, text: `${title}\n${message}\n${SITE}`, apikey: settings.waKey });
    return request({ method: 'GET', url: `https://api.callmebot.com/whatsapp.php?${q}` });
  }

  // True if at least one channel accepted the alert.
  async function send(title, message, urgent) {
    const jobs = [];
    if (settings.ntfyTopic) jobs.push(push(title, message, urgent));
    if (settings.waPhone && settings.waKey) jobs.push(whatsapp(title, message));
    return (await Promise.all(jobs)).some(Boolean);
  }

  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      :host { position: fixed; right: 12px; bottom: 12px; z-index: 2147483647; font: 14px/1.4 system-ui, sans-serif; color: #222; }
      details { background: #fff; border: 1px solid #b5651d; border-radius: 8px; width: 290px; box-shadow: 0 2px 10px #0003; }
      summary { padding: 10px 12px; cursor: pointer; font-weight: 600; }
      form { padding: 0 12px 12px; max-height: 65vh; overflow: auto; }
      label { display: block; margin: 8px 0; } label.c { margin: 3px 0; }
      input:not([type=checkbox]) { width: 100%; box-sizing: border-box; padding: 6px; font: inherit; }
      button { font: inherit; padding: 7px 10px; margin: 4px 4px 4px 0; cursor: pointer; }
      #status { padding: 0 12px 10px; } b { display: block; margin-top: 12px; }
    </style>
    <details><summary>Darshan slot alert</summary>
      <form>
        <label>First date <input type="date" name="from"></label>
        <label>Last date <input type="date" name="to"></label>
        <label>People <input type="number" name="people" min="1"></label>
        <div id="types"></div>
        <label>Check every (seconds, at least ${MIN_SECONDS}) <input type="number" name="seconds" min="${MIN_SECONDS}"></label>
        <b>Phone push (ntfy app)</b>
        <label>Topic to subscribe to <input name="ntfyTopic"></label>
        <b>WhatsApp (CallMeBot, optional)</b>
        <label>Your number, e.g. +91… <input name="waPhone"></label>
        <label>CallMeBot API key <input type="password" name="waKey" autocomplete="off"></label>
        <button type="submit" id="toggle"></button><button type="button" id="test">Send test</button>
        <b>One-time phone push reminder</b>
        <label>Remind me at (within 3 days) <input type="datetime-local" id="when"></label>
        <button type="button" id="remind">Set reminder</button>
      </form>
    </details>
    <div id="status" role="status"></div>`;
  const $ = (q) => root.querySelector(q);
  const form = $('form');
  $('details').append($('#status'));
  for (const t of TYPES) {
    const l = document.createElement('label');
    l.className = 'c';
    const c = Object.assign(document.createElement('input'), { type: 'checkbox', value: t.key, checked: settings.types.includes(t.key) });
    l.append(c, ' ' + t.name);
    $('#types').append(l);
  }
  const FIELDS = ['from', 'to', 'people', 'seconds', 'ntfyTopic', 'waPhone', 'waKey'];
  for (const f of FIELDS) form.elements[f].value = settings[f];

  const say = (text) => {
    $('#status').textContent = text;
    $('summary').textContent = `Darshan slot alert: ${settings.on ? 'ON' : 'off'}`;
    $('#toggle').textContent = settings.on ? 'Stop' : 'Start watching';
  };

  function readForm() {
    for (const f of FIELDS) settings[f] = form.elements[f].value.trim();
    settings.people = Number(settings.people);
    settings.seconds = Math.max(MIN_SECONDS, Number(settings.seconds) || 90);
    settings.types = [...root.querySelectorAll('#types input:checked')].map((c) => c.value);
    save();
  }

  let timer;
  let run = 0;
  async function tick(mine) {
    const r = await check(settings, state, siteGet, send);
    if (mine !== run) return; // stopped or restarted meanwhile
    state = r.state;
    save();
    say(`${r.status} (${new Date().toLocaleTimeString()})`);
    timer = setTimeout(tick, waitSeconds(settings.seconds, state.failures) * 1000 * (1 + Math.random() * 0.2), mine);
  }
  function start() { clearTimeout(timer); say('Checking…'); tick(++run); }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (settings.on) {
      settings.on = false; run++; clearTimeout(timer); save(); say('Stopped');
      return;
    }
    readForm();
    const p = problemWith(settings);
    if (p) { say(p); return; }
    settings.on = true;
    state = { alerted: [], loggedIn: false, failures: 0 };
    save();
    start();
  });
  $('#test').addEventListener('click', async () => {
    readForm();
    const p = settings.ntfyTopic ? await push('Darshan alert test', 'Phone push works.', true) : null;
    const w = settings.waPhone && settings.waKey ? await whatsapp('Darshan alert test', 'WhatsApp works.') : null;
    const word = (v) => (v === null ? 'not set up' : v ? 'accepted' : 'FAILED');
    say(`Phone push ${word(p)}, WhatsApp ${word(w)}. Check that it reached your phone.`);
  });
  $('#remind').addEventListener('click', async () => {
    readForm();
    const at = new Date($('#when').value).getTime();
    const ahead = at - Date.now();
    if (!settings.ntfyTopic) { say('Reminders need a phone push topic.'); return; }
    if (!(ahead > 60000 && ahead < 3 * 86400000)) { say('Choose a time within the next 3 days.'); return; }
    const ok = await push('Darshan booking opens soon', 'Log in now so you are ready.', true, Math.floor(at / 1000));
    say(ok ? `Reminder set for ${new Date(at).toLocaleString()}` : 'The reminder could not be set.');
  });

  document.body.append(host);
  if (settings.on) start(); else say('Not watching');
})();
