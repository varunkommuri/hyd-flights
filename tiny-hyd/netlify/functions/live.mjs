// Fuses several free ADS-B feeds server-side (they block direct browser calls).
const LAT = 17.2313, LON = 78.4299, NM = 40;
const FEEDS = [
  ['adsb.lol', `https://api.adsb.lol/v2/point/${LAT}/${LON}/${NM}`],
  ['adsb.fi', `https://opendata.adsb.fi/api/v2/lat/${LAT}/lon/${LON}/dist/${NM}`],
  ['airplanes.live', `https://api.airplanes.live/v2/point/${LAT}/${LON}/${NM}`],
];
const get = (u) => fetch(u, { headers: { 'User-Agent': 'TinyHYD/1.0' }, signal: AbortSignal.timeout(6000) })
  .then((r) => (r.ok ? r.json() : Promise.reject(r.status)));

export default async () => {
  const res = await Promise.allSettled(FEEDS.map(([n, u]) => get(u).then((j) => [n, j])));
  const merged = new Map(), sources = [];
  for (const r of res) {
    if (r.status !== 'fulfilled') continue;
    const [name, j] = r.value;
    sources.push(name);
    for (const a of j.ac || j.aircraft || []) {
      if (a.lat == null || !a.hex) continue;
      const o = merged.get(a.hex);
      if (!o || (a.seen_pos ?? 99) < (o.seen_pos ?? 99)) merged.set(a.hex, { ...o, ...a });
      else merged.set(a.hex, { ...a, ...o });
    }
  }
  return new Response(JSON.stringify({ sources, ac: [...merged.values()] }), {
    status: sources.length ? 200 : 502,
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=0', 'Netlify-CDN-Cache-Control': 'public, max-age=3' },
  });
};
export const config = { path: '/api/live' };
