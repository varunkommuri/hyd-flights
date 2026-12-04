// Airport geometry from OpenStreetMap (Overpass), cached at the CDN for a week.
const BB = '17.212,78.392,17.262,78.475';
const Q = `[out:json][timeout:25];(way["aeroway"](${BB});way["building"](${BB});way["amenity"="parking"](${BB});way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|service)$"](${BB}););out geom;`;
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const r6 = (v) => Math.round(v * 1e6) / 1e6;

export default async () => {
  try {
    const j = await Promise.any(MIRRORS.map((m) =>
      fetch(m, { method: 'POST', body: 'data=' + encodeURIComponent(Q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(9500) })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))));
    const ways = (j.elements || []).filter((e) => e.type === 'way' && e.geometry).map((e) => ({ t: e.tags || {}, c: e.geometry.map((p) => [r6(p.lon), r6(p.lat)]) }));
    return new Response(JSON.stringify({ ways }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600', 'Netlify-CDN-Cache-Control': 'public, durable, max-age=604800, stale-while-revalidate=86400' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: 'overpass unavailable' }), { status: 502, headers: { 'content-type': 'application/json' } });
  }
};
export const config = { path: '/api/geometry' };
