// Answers as soon as the fastest primary feed returns; slower feeds fold into the
// warm instance's cache and show up on the next poll. Parked planes come from stand memory.
import { getStore } from '@netlify/blobs';
import { PRIMARY, SECONDARY, merge } from '../../lib/feeds.mjs';

const cache = new Map();          // hex -> aircraft (survives between invocations on a warm instance)
const seenSources = {};           // feed name -> last success time
let stands = { at: 0, data: null };

async function standMemory() {
  if (Date.now() - stands.at < 60000) return stands.data;
  try { stands = { at: Date.now(), data: await getStore('tinyhyd').get('stands', { type: 'json' }) }; }
  catch (e) { stands = { at: Date.now(), data: null }; }
  return stands.data;
}

export default async () => {
  const run = (f) => f().then((r) => { merge(cache, r); seenSources[r.name] = r.at; return r; });
  const primary = PRIMARY.map(run), secondary = SECONDARY.map(run);
  [...primary, ...secondary].forEach((p) => p.catch(() => {}));
  let ok = true;
  try { await Promise.any(primary); }
  catch (e) { try { await Promise.any(secondary); } catch (e2) { ok = false; } }

  const now = Date.now();
  for (const [k, a] of cache) if (now - a.pos > 90000) cache.delete(k);
  const mem = await standMemory();
  const parked = mem && mem.planes ? Object.values(mem.planes).filter((p) => !cache.has(p.hex)) : [];
  const ac = [...cache.values()].map((a) => ({ ...a, age: Math.max(0, (now - a.pos) / 1000) }));
  const sources = Object.keys(seenSources).filter((n) => now - seenSources[n] < 30000);

  return new Response(JSON.stringify({ now, sources, ac, parked }), {
    status: ok || ac.length ? 200 : 502,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'Netlify-CDN-Cache-Control': 'public, max-age=2' },
  });
};
export const config = { path: '/api/live' };
