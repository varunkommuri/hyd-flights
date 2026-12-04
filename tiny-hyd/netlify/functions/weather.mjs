// METAR for VOHS (NOAA), falling back to Open-Meteo.
export default async () => {
  let out = null;
  try {
    const r = await fetch('https://aviationweather.gov/api/data/metar?ids=VOHS&format=json', { signal: AbortSignal.timeout(6000) });
    const j = await r.json();
    if (j && j[0]) { const m = j[0]; out = { raw: m.rawOb, temp: m.temp, wdir: m.wdir, wspd: m.wspd, vis: m.visib, src: 'NOAA METAR' }; }
  } catch (e) {}
  if (!out) {
    try {
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=17.2313&longitude=78.4299&current=temperature_2m,wind_speed_10m,wind_direction_10m,visibility&wind_speed_unit=kn', { signal: AbortSignal.timeout(6000) });
      const c = (await r.json()).current;
      out = { temp: c.temperature_2m, wdir: c.wind_direction_10m, wspd: c.wind_speed_10m, vis: c.visibility != null ? Math.round(c.visibility / 100) / 10 + ' km' : null, src: 'Open-Meteo' };
    } catch (e) {}
  }
  return new Response(JSON.stringify(out || {}), {
    status: out ? 200 : 502,
    headers: { 'content-type': 'application/json', 'Netlify-CDN-Cache-Control': 'public, max-age=600' },
  });
};
export const config = { path: '/api/weather' };
