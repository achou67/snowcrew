# Contributing to Snowcrew

Bug reports, documentation fixes and code contributions are welcome in English or Traditional Chinese. For a substantial change, open an issue with the use case and expected behavior so the maintainer can discuss the scope with you.

## Run the project

Use Node.js 24. From the repository root:

```sh
npm start
npm test
```

Open <http://localhost:4173/?demo=nozawa> for a demo or use two separate browser profiles to test a real local room. The root app uses Node.js built-ins and requires no cloud account.

| Area | Source |
| --- | --- |
| Web UI and offline map | `screen.template.html`, `ui.js`, `ski-map.js`, `ski-geometry.js` |
| Ride history and analysis | `browser-trail.js`, `trail-analysis.js`, `trail-review.js` |
| Shared room behavior | `room-api.mjs`, `server.mjs`, `api/crew.mjs`, `turso-room-store.mjs` |
| Expo app and background GPS | `mobile/App.js`, `mobile/NozawaMap.js`, `mobile/tracking.js` |

After changing the web UI or bundled map data, run `node bundle.mjs` and include the affected generated files. The script updates both the web build and the Expo WebView; edit their source files to make changes. Use `npm run build` to create the static web output.

## Submit a pull request

Explain the problem, the behavior after your change and the checks you ran. Use synthetic coordinates and room data in tests and screenshots. For changes to location sharing, room expiry or the map, run the relevant automated tests and describe any manual checks.

For the existing browser integration test, set `CHROME_PATH` to a Chrome or Chromium executable and run `node browser-test.mjs`. For GPS behavior with the screen locked, follow the two-device checklist in the [README](README.md) on a native iOS or Android build.

For map data contributions, record the upstream source, its license and how you transformed it in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). For private reports involving location data or credentials, use [SECURITY.md](SECURITY.md).
