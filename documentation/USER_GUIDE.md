# MapLink — End-User Guide

**MapLink** lets you share and open map locations across **Google Maps**, **Apple Maps**, **OpenStreetMap**, **Cartes.app**, and **Android Map Intents (`geo:`)** without locking recipients into a single map provider.

---

## 1. Converting & Sharing a Link (Homepage)

1. Open the **MapLink** homepage (`/`).
2. Paste any compatible map link (from Google Maps, Apple Maps, OpenStreetMap, or Cartes.app) or raw coordinates (`latitude, longitude`) into the **Map URL or Coordinates** input box.
3. Click **Convert & Preview** (or click one of the **Try an example** buttons).
4. **Interactive Map Preview**:
   - The **Interactive Location Preview** map displays a pin at the resolved location (or Origin `A` and Destination `B` pins with a route line for directions links).
   - If a link only contains an OpenStreetMap element (`node`, `way`, or `relation`) or a search/POI name without coordinates, MapLink automatically queries OpenStreetMap's Nominatim service to locate and preview it on the map.
5. **Shareable Universal MapLink**:
   - Click **Copy Link** to copy the universal `?url=...` link to your clipboard.
   - You can also construct a link manually by prepending `https://<your-maplink-domain>/?url=` in front of any map URL.
   - Optional override query parameters can also be appended:
     - `&q=<Custom Place Name>` — Override the POI or search name.
     - `&lat=<latitude>&lon=<longitude>` — Override coordinates.
     - `&zoom=<1-20>` — Override zoom level.
     - `&no_redirect=1` — Force the choice screen to appear even if automatic forwarding is enabled.

---

## 2. Receiving a Shared MapLink (Choice Page)

When someone shares a MapLink with you (`?url=...`):

1. **Destination Summary & Map Preview**:
   - At the top of the card, you will see the link category (**Point of Interest**, **Coordinates**, **Search Query**, or **Directions**), the place name or route endpoints, and an interactive map preview.
2. **Large Service Buttons**:
   - Tap any of the four primary map services (**Google Maps**, **Apple Maps**, **OpenStreetMap**, or **Cartes.app**) to open the translated location.
   - On **mobile devices (iOS & Android)**, Google Maps and Apple Maps buttons use native app deep links (`comgooglemaps://` and `maps://`) so they open directly in your installed mobile apps.
   - On **Android devices**, a fifth primary button (**Android Map App (`geo:`)**) is displayed so you can launch any installed Android map or navigation app via Android's native `geo:` intent system.
3. **Always Open Automatically on This Device**:
   - Check the prominent **"Always open automatically in the service I tap below"** box before tapping your preferred map service.
   - MapLink saves this preference in your browser's `localStorage`.
   - The next time you open any MapLink on this device, MapLink will skip the choice UI and immediately forward you to your chosen service.
   - If your mobile browser blocks an automatic custom-scheme launch (such as `geo:` or `comgooglemaps://`), a single large **Tap to Open** fallback button is shown immediately along with an option to change or disable automatic forwarding.

---

## 3. Changing or Resetting Your "Always Open" Choice

If you previously enabled **Always open automatically on this device** and want to switch map apps or return to being asked each time:

1. Visit the **MapLink homepage** (`/` without a `?url=` parameter) or append `&no_redirect=1` to any MapLink URL.
2. Scroll to the **Your Device Redirect Preference** card on the homepage.
3. Either:
   - Select a new **Preferred Map Service**, toggle **Always open automatically on this device**, and click **Save Preference**, or
   - Click **Always Ask Me (Reset)** to clear your saved preference from `localStorage`.
