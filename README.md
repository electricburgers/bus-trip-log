# Bus Trip Log

A phone-friendly web app for filling out charter trip sheets without reconstructing anything afterward. Everything is stored on the device (IndexedDB), works offline after the first visit, and exports to PDF, WebP or JPEG XL.

## Using it on a trip

1. **Start trip**: enter the trip number from the dispatch sheet. You get the usual stops (yard, pick up, drop off, pick up, drop off, yard).
2. At each stop tap **Now** for the time, type the odometer and tap **📷 Dash photo**. The photo is your proof if anyone asks later.
3. Skipped a reading? Fill in the sheet's route miles per leg and tap **Estimate blank odometers**. Estimates are scaled to your real readings and marked `~`.
4. **Check against the inspection sheet**: enter the day's begin and end mileage to see how much of it was the trip.
5. **Build report**, then check **To do before you hand it in** is clear.
6. **Export**: PDF includes the summary and every photo. WebP and JPEG XL produce one tall image of the same content.

## Develop

```bash
npm install
npm run dev          # local dev server
npm test             # vitest (unit + UI tests)
npm run typecheck
npm run build        # production build in dist/
```

Core logic lives in `src/lib/` (pure, unit tested): `odometer`, `time`, `report`, `trip`, `layout`, `storage`, `export`. The DOM layer is `src/ui/`.

## Deploy

Pushing to `main` runs the tests, builds, and publishes to GitHub Pages via `.github/workflows/deploy.yml`. Pages must be set to **Source: GitHub Actions** (the setup commands in the chat do this).

## Notes

- Data never leaves the phone. Clearing Safari website data deletes saved trips, so export what you need.
- JPEG XL files open natively in Safari 17+ and macOS/iOS Photos; other apps may not read them. Use PDF or WebP to share widely.
- Browsers can't encode JPEG XL natively, so a WASM encoder (about 1.4 MB) is downloaded the first time you export that format.
