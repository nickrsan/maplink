# MapLink Features (`FEATURES.md`)

This document maintains the running list of features implemented in **MapLink**. Before modifying the codebase, consult this file to ensure all existing features are preserved.

## Core Features

1. **Multi-Service Map URL Parsing (`src/core/parser.ts`)**
   - Parses URLs from **Google Maps**, **Apple Maps**, **OpenStreetMap**, **Cartes.app**, and **Android `geo:` intents**.
   - Supports **Point of Interest (POI)** links (preserving place names, addresses, OSM element types/IDs, and coordinates, with coordinate fallback when needed).
   - Supports **Coordinate** links (latitude, longitude, and optional zoom level).
   - Supports **Search** links (query text and optional anchor coordinates).
   - Supports **Directions** links (origin coordinates/name, destination coordinates/name, and travel mode: driving, walking, cycling, transit).
   - Supports **Query Parameter Link Unwrapping** (`?url=<encoded-or-raw-map-url>`, plus optional query parameter overrides such as `q`, `lat`, `lon`, `zoom`, `mode`, `bypass`).

2. **Multi-Service Map URL Generation & Mobile Deep Linking (`src/core/builder.ts`)**
   - Generates target URLs for **Google Maps**, **Apple Maps**, **OpenStreetMap**, and **Cartes.app**.
   - Rewrites Points of Interest (POIs) using both place name and coordinates where supported, falling back cleanly to coordinates or search queries as appropriate for each target service.
   - Generates **Mobile App Links**:
     - On iOS/Android mobile devices, formats Google Maps and Apple Maps links so they open directly in the native mobile apps (`comgooglemaps://` / Universal Links and `maps://` / Apple Maps links).
     - On Android devices, generates standard **Android Map Intent (`geo:`)** URIs (`geo:lat,lon?q=lat,lon(Label)`, `geo:0,0?q=Query`, etc.) so users can open their preferred installed Android map app.

3. **Client-Side OpenStreetMap API Enrichment (`src/core/osmClient.ts`)**
   - Resolves OpenStreetMap `node`, `way`, and `relation` IDs (from OpenStreetMap or Cartes.app URLs lacking explicit coordinates) into coordinates and POI names via the OpenStreetMap / Nominatim API.
   - Resolves POI/search queries without coordinates via Nominatim geocoding so the interactive map preview and coordinate-only services have accurate coordinates.

4. **Device Preference Storage & Instant Auto-Redirect (`src/core/preferences.ts`, `src/main.ts`)**
   - Stores the user's preferred map service (`google`, `apple`, `osm`, `cartes`, `android-intent`) and whether to **always open automatically on this device** in `localStorage`.
   - When receiving a shared link (`?url=...`), if the user has enabled automatic forwarding in `localStorage` (and `?no_redirect=1` is not set), immediately forwards the user to their chosen service without rendering the full UI first.
   - Includes an **Auto-Redirect Fallback Button** screen if the browser blocks an automatic custom-scheme redirect (such as `geo:` or mobile deep link schemes), allowing a single tap to complete the navigation or cancel auto-redirect.

5. **Receiver Choice UI (`src/ui/appView.ts`)**
   - When opening a shared link (`?url=...`) without auto-redirect enabled, displays a clear destination summary card and **large buttons** for the four main services (Google Maps, Apple Maps, OpenStreetMap, Cartes.app) plus the **Android Map Intent** option (prominently highlighted on Android devices and available to test/use).
   - Provides a prominent, clear toggle/control to **"Always open links with my chosen service on this device"**.

6. **Homepage Link Converter, Interactive Map Preview & Preference Manager (`src/ui/appView.ts`, `src/ui/mapPreview.ts`)**
   - Allows users to paste any compatible map link on the homepage to convert it into a shareable MapLink URL (`?url=...`) and inspect direct links for all supported services.
   - Renders an **interactive Leaflet map preview** showing the parsed location pin, POI label, or route origin/destination markers.
   - Displays a **Saved Preference Manager** on the homepage so users who previously selected "Always choose this option" can easily inspect, change, or clear their automatic redirect choice at any time.

7. **GitHub Pages Deployment Workflow (`.github/workflows/deploy.yml`)**
   - Builds and tests the Vite + TypeScript site and deploys static artifacts to GitHub Pages whenever code is merged or pushed to the `release` branch.
