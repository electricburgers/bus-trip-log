# Bus Trip Log

A phone-friendly web app for filling out charter trip sheets without reconstructing anything afterward. Everything is stored on the device (IndexedDB), works offline after the first visit, and exports to PDF, WebP or JPEG.

## Using it on a trip

1. **Start trip**: enter the trip number from the dispatch sheet. You get the usual stops (yard, pick up, drop off, pick up, drop off, yard). More stops than that? Tap **Add stop** to add one before the return to the yard, or **＋ Add a stop after this one** on any card to insert it mid-trip. Switch a stop between Pick Up and Drop Off with its Stop type menu. Enter the sheet's miles for each added leg so estimates stay accurate.
2. At each stop tap **Now** for the time, type the odometer and tap **📷 Dash photo**. The photo is your proof if anyone asks later.
3. Skipped a reading? Fill in the sheet's route miles per leg and tap **Estimate blank odometers**. Estimates are scaled to your real readings and marked `~`.
4. **Check against the inspection sheet**: enter the day's begin and end mileage to see how much of it was the trip.
5. **Build report**, then check **To do before you hand it in** is clear.
6. **Export**: PDF includes the summary and every photo. WebP and JPEG produce one tall image of the same content.

## Offline, install, dark mode

- **Install it**: open the site in Safari, Share, **Add to Home Screen**. After the first visit the whole app (fonts and icons included) is cached and opens with no signal.
- **Updates**: each deploy gets a new content-hashed cache. When one is ready a banner shows **Update**; nothing swaps in mid-trip until you tap it.
- **Storage**: the app asks the browser to keep your trips and photos permanently (`navigator.storage.persist()`), so iOS is less likely to clear them.
- **Dark mode**: the **◐ Auto / ☀ Light / ☾ Dark** button in the header. Auto follows the phone.
- **Fonts**: Inter (SIL Open Font License, `src/assets/fonts/OFL.txt`), self-hosted. No requests to Google.

## Performance notes (Big O)

- Photo lookups use a key range on `tripId:order:id` keys: O(log P + k) instead of reading every photo's bytes from every trip (O(P)). Note: this changes the database layout from the first version; if you saved photos with it, re-take them.
- Exports decode photos one at a time (`mapSequential`), so memory stays at one bitmap, not O(photos).
- Service worker: precache is O(files) once per deploy; lookups are O(1) per request.
- Odometer estimation, validation and layout are single O(n) passes over a handful of stops.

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
- JPEG opens everywhere; WebP is smaller but a few older apps can't read it. If a browser can't encode WebP, the app tells you and you can export JPEG or PDF instead.
