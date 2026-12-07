// Shared ADS-B feed adapters. Every adapter returns {name, at, ac:[normalised aircraft]}.
export const LAT = 17.2313, LON = 78.4299, NM = 40;
const UA = { 'User-Agent': 'TinyHYD/1.0 (+https://tiny-hyd.netlify.app)' };
const getJson = (u, ms) => fetch(u, { headers: UA, signal: AbortSignal.timeout(ms) })
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));

function fromReadsb(a, t0) {
  const ground = a.alt_baro === 'ground';
  return {
    hex: String(a.hex).toLowerCase().replace('~', ''),
    flight: (a.flight || '').trim(), r: a.r || '', t: a.t || '',
    lat: a.lat, lon: a.lon, ground,
    alt: ground ? null : (typeof a.alt_baro === 'number' ? a.alt_baro : (a.alt_geom ?? null)),
    gs: a.gs ?? 0, trk: a.track ?? a.true_heading ?? null,
    vr: a.baro_rate ?? a.geom_rate ?? 0, sq: a.squawk || '',
    pos: t0 - (a.seen_pos ?? 0) * 1000, // epoch ms of the position fix
  };
}
const readsb = (name, url, ms = 4500) => async () => {
  const t0 = Date.now(); const d = await getJson(url, ms);
  return { name, at: t0, ac: (d.ac || d.aircraft || []).filter((a) => a.lat != null && a.hex).map((a) => fromReadsb(a, t0)) };
};
const opensky = async () => {
  const t0 = Date.now(), b = 0.7;
  const d = await getJson(`https://opensky-network.org/api/states/all?lamin=${LAT - b}&lomin=${LON - b}&lamax=${LAT + b}&lomax=${LON + b}`, 6000);
  return { name: 'opensky', at: t0, ac: (d.states || []).filter((s) => s[6] != null).map((s) => ({
    hex: s[0], flight: (s[1] || '').trim(), r: '', t: '', lat: s[6], lon: s[5], ground: !!s[8],
    alt: s[8] ? null : (s[7] != null ? s[7] * 3.28084 : null), gs: (s[9] || 0) * 1.94384, trk: s[10],
    vr: (s[11] || 0) * 196.85, sq: s[14] || '', pos: (s[3] || d.time) * 1000,
  })) };
};

export const PRIMARY = [
  readsb('adsb.fi', `https://opendata.adsb.fi/api/v2/lat/${LAT}/lon/${LON}/dist/${NM}`),
  readsb('adsb.lol', `https://api.adsb.lol/v2/point/${LAT}/${LON}/${NM}`),
];
export const SECONDARY = [
  readsb('airplanes.live', `https://api.airplanes.live/v2/point/${LAT}/${LON}/${NM}`, 6000),
  opensky,
];

// Merge by ICAO hex: the freshest position wins, identity fields fill in from any feed.
export function merge(into, src) {
  for (const a of src.ac) {
    const o = into.get(a.hex);
    if (!o || a.pos > o.pos) into.set(a.hex, { ...o, ...a, r: a.r || o?.r || '', t: a.t || o?.t || '', flight: a.flight || o?.flight || '', src: src.name });
    else if (o) into.set(a.hex, { ...o, r: o.r || a.r, t: o.t || a.t, flight: o.flight || a.flight });
  }
}
