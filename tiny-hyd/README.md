# Tiny HYD

A live 3D diorama of Rajiv Gandhi International Airport (VOHS), Hyderabad.

- `public/index.html` — the three.js app (satellite island, OSM airport model, live 3D aircraft).
- `netlify/functions/` — `/api/live` (fused ADS-B from adsb.lol, adsb.fi, airplanes.live), `/api/weather` (NOAA METAR, Open-Meteo fallback), `/api/geometry` (OpenStreetMap via Overpass, CDN-cached).

Deploy on Netlify with **Base directory** set to `tiny-hyd` (settings come from `tiny-hyd/netlify.toml`).
