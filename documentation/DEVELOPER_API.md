# MapLink — Developer & API Documentation

This document describes the architecture, public TypeScript interfaces, functions, and extension points of **MapLink**.

---

## Architecture Overview

MapLink is a client-side TypeScript web application built with **Vite** and tested with **Vitest**.

- `src/core/types.ts` — Canonical domain interfaces (`ParsedMapIntent`, `MapServiceId`, `GeneratedServiceLink`, `UserRedirectPreference`, `IncomingQueryRequest`).
- `src/core/parser.ts` — Parses URLs and URIs from Google Maps, Apple Maps, OpenStreetMap, Cartes.app, and Android `geo:` intents into `ParsedMapIntent`.
- `src/core/builder.ts` — Rewrites a `ParsedMapIntent` into service-specific web and mobile deep links, handling POI-to-coordinate fallback.
- `src/core/osmClient.ts` — Client-side OpenStreetMap / Nominatim API integration for resolving OSM `node`/`way`/`relation` IDs and geocoding unanchored queries.
- `src/core/device.ts` — Detects mobile, Android, and iOS platforms from the User-Agent string.
- `src/core/preferences.ts` — Manages `localStorage` persistence of the user's preferred service and automatic redirect toggle.
- `src/ui/mapPreview.ts` — Interactive Leaflet map preview controller.
- `src/ui/appView.ts` — Main UI controller mounting the Auto-Redirect Fallback View, Receiver Choice View, and Homepage Converter & Preference Manager.

---

## Key Core APIs

### 1. Parsing URLs (`src/core/parser.ts`)

```ts
import {
  parseMapUrl,
  parseIncomingQuerySearch,
  applyQueryOverrides
} from './core/parser';

// Parse any compatible map URL or geo: URI
const intent = parseMapUrl(
  'https://www.google.com/maps/place/Eiffel+Tower/@48.8583701,2.2922926,17z/data=!3d48.8583701!4d2.2944813'
);
// intent => {
//   kind: 'poi',
//   sourceService: 'google',
//   placeName: 'Eiffel Tower',
//   coordinates: { latitude: 48.8583701, longitude: 2.2944813 },
//   zoom: 17
// }

// Parse incoming query string (?url=...&q=...&lat=...&lon=...&zoom=...&no_redirect=1)
const queryRequest = parseIncomingQuerySearch(window.location.search);
if (queryRequest.targetMapUrl) {
  const baseIntent = parseMapUrl(queryRequest.targetMapUrl);
  const finalIntent = baseIntent ? applyQueryOverrides(baseIntent, queryRequest) : null;
}
```

#### Considerations for `parseMapUrl`:
- For Google Maps POI URLs, `parseMapUrl` prioritizes exact pin coordinates (`!3d<lat>!4d<lon>`) over the viewport center (`@<lat>,<lon>,<zoom>z`) so translated pins land on the exact building/POI rather than an offset camera center.
- `parseIncomingQuerySearch` supports both percent-encoded `url` parameters (`?url=https%3A%2F%2F...`) and unencoded prepended URLs (`?url=https://maps.apple.com/?q=Foo&ll=1,2`).

---

### 2. Building Target Links (`src/core/builder.ts`)

```ts
import {
  buildAllServiceLinks,
  buildShareableMapLinkUrl
} from './core/builder';
import { detectDeviceEnvironment } from './core/device';

const device = detectDeviceEnvironment();
const links = buildAllServiceLinks(intent, device);

// Access generated link for any service ('google' | 'apple' | 'osm' | 'cartes' | 'android-intent')
console.log(links.apple.primaryUrl);      // 'maps://?q=Eiffel+Tower&ll=48.85837,2.29448&z=17' on mobile
console.log(links.apple.webFallbackUrl);  // 'https://maps.apple.com/?q=Eiffel+Tower&ll=48.85837,2.29448&z=17'
```

#### POI-to-Coordinate Fallback Strategy:
- **Google Maps**: Uses `/maps/place/<EncodedName>/@<lat>,<lon>,<zoom>z` on web and `comgooglemaps://?q=<Name>&center=<lat>,<lon>&zoom=<zoom>` on mobile so Google Maps matches the POI at those coordinates or drops a pin if only coordinates exist.
- **Apple Maps**: Combines `q=<PlaceName>` with `ll=<lat>,<lon>` (and `address` if present) so Apple Maps anchors the POI lookup to the exact coordinates.
- **OpenStreetMap**: Preserves direct `/node/<id>`, `/way/<id>`, or `/relation/<id>` URLs when available; otherwise pins `mlat=<lat>&mlon=<lon>` with `query=<PlaceName>` and `#map=<zoom>/<lat>/<lon>`.
- **Cartes.app**: Includes `q=<PlaceName>`, OSM element query params (`node`/`way`/`relation`), `lat`, `lon`, `zoom`, and `#<zoom>/<lat>/<lon>`.
- **Android Map Intent (`geo:`)**: Formats POIs with coordinates as `geo:<lat>,<lon>?q=<lat>,<lon>(<PlaceName>)&z=<zoom>`.

---

### 3. Client-Side OpenStreetMap Enrichment (`src/core/osmClient.ts`)

```ts
import { enrichMapIntentWithOsm } from './core/osmClient';

const enrichedIntent = await enrichMapIntentWithOsm(intent);
```
- Queries `https://nominatim.openstreetmap.org/lookup` when `intent.osmElement` is present without coordinates or human-readable name.
- Queries `https://nominatim.openstreetmap.org/search` when a POI, search, or directions endpoint only has a text label, enabling the interactive Leaflet map preview to display pins even for text-only links.
- Accepts an optional `fetchImpl` parameter for deterministic unit testing without network calls.

---

### 4. Device Preferences (`src/core/preferences.ts`)

```ts
import {
  loadUserRedirectPreference,
  saveUserRedirectPreference,
  clearUserRedirectPreference
} from './core/preferences';

// Save preference to always auto-redirect to Cartes.app
saveUserRedirectPreference('cartes', true);

// Read preference
const pref = loadUserRedirectPreference();

// Reset preference
clearUserRedirectPreference();
```

---

### 5. Mounting the UI (`src/ui/appView.ts`)

`mountMapLinkApp(options: AppMountOptions)` mounts the full application into a container element and supports dependency injection (`windowLocation`, `deviceEnvironment`, `storage`, `onNavigate`, `fetchImpl`) for integration testing.
