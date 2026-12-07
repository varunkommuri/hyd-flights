// Every 2 minutes: remember aircraft parked at RGIA so gates stay populated after
// transponders switch off. Stored in Netlify Blobs, read by /api/live.
import { getStore } from '@netlify/blobs';
import { PRIMARY, SECONDARY, merge } from '../../lib/feeds.mjs';

const BOX = { minLat: 17.226, maxLat: 17.250, minLon: 78.404, maxLon: 78.460 };
const MAX_AGE = 8 * 3600e3;
const near = (a, b) => Math.hypot((a.lat - b.lat) * 110560, (a.lon - b.lon) * 106320) < 25;

export default async () => {
  const m = new Map();
  const res = await Promise.allSettled([...PRIMARY, ...SECONDARY].map((f) => f()));
  for (const r of res) if (r.status === 'fulfilled') merge(m, r.value);
  if (!m.size) return new Response('no feeds');

  const store = getStore('tinyhyd');
  const prev = (await store.get('stands', { type: 'json' })) || {};
  const planes = prev.planes || {};
  const now = Date.now();
  for (const a of m.values()) {
    const inBox = a.lat > BOX.minLat && a.lat < BOX.maxLat && a.lon > BOX.minLon && a.lon < BOX.maxLon;
    if (a.ground && inBox && a.gs < 3) {
      for (const k in planes) if (k !== a.hex && near(planes[k], a)) delete planes[k];
      planes[a.hex] = { hex: a.hex, flight: a.flight, r: a.r, t: a.t, lat: a.lat, lon: a.lon, trk: a.trk, seen: now };
    } else if (planes[a.hex] && (!a.ground || a.gs >= 3)) delete planes[a.hex];
  }
  for (const k in planes) if (now - planes[k].seen > MAX_AGE) delete planes[k];
  await store.setJSON('stands', { at: now, planes });
  return new Response(`ok ${Object.keys(planes).length}`);
};
export const config = { schedule: '*/2 * * * *' };
