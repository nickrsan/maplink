import {
  buildAllServiceLinks,
  buildShareableMapLinkUrl,
  formatCoordinatePair
} from '../core/builder';
import { detectDeviceEnvironment } from '../core/device';
import { enrichMapIntentWithOsm } from '../core/osmClient';
import {
  applyQueryOverrides,
  parseIncomingQuerySearch,
  parseMapUrl
} from '../core/parser';
import {
  clearUserRedirectPreference,
  loadUserRedirectPreference,
  saveUserRedirectPreference,
  SERVICE_DISPLAY_NAMES
} from '../core/preferences';
import {
  DeviceEnvironment,
  GeneratedServiceLink,
  MapServiceId,
  ParsedMapIntent
} from '../core/types';
import { createMapPreviewController, MapPreviewController } from './mapPreview';

/**
 * Ordered list of the four primary map services required on the choice screen.
 */
const PRIMARY_SERVICES: ReadonlyArray<MapServiceId> = [
  'google',
  'apple',
  'osm',
  'cartes'
];

/**
 * Sample map links that users can click on the homepage to quickly test POI,
 * coordinate, search, and directions translation.
 */
const SAMPLE_MAP_LINKS: ReadonlyArray<{ label: string; url: string }> = [
  {
    label: 'POI (Google Maps - Eiffel Tower)',
    url: 'https://www.google.com/maps/place/Eiffel+Tower/@48.8583701,2.2922926,17z/data=!3m1!4b1!4m6!3m5!1s0x47e66e2964e34e2d:0x8ddca9ee380ef7e0!8m2!3d48.8583701!4d2.2944813'
  },
  {
    label: 'POI (Apple Maps - Space Needle)',
    url: 'https://maps.apple.com/?q=Space+Needle&ll=47.620506,-122.349277&z=17'
  },
  {
    label: 'Coordinates (OpenStreetMap)',
    url: 'https://www.openstreetmap.org/?mlat=35.658581&mlon=139.745433#map=17/35.658581/139.745433'
  },
  {
    label: 'Directions (Cartes.app)',
    url: 'https://cartes.app/?from=48.85837,2.29448&to=48.86061,2.33764&mode=walking#14/48.8595/2.3160'
  }
];

/**
 * Options for initializing the MapLink application inside a root DOM container.
 */
export interface AppMountOptions {
  rootElement: HTMLElement;
  windowLocation?: {
    href: string;
    search: string;
    origin: string;
    pathname: string;
  };
  deviceEnvironment?: DeviceEnvironment;
  storage?: Storage;
  onNavigate?: (targetUrl: string) => void;
  fetchImpl?: typeof fetch;
}

/**
 * Escapes HTML special characters to prevent XSS when rendering user/URL strings into HTML templates.
 */
function escapeHtml(unsafeText: string): string {
  return unsafeText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Formats a human-readable summary of a `ParsedMapIntent` for the UI header card.
 */
export function describeParsedIntent(intent: ParsedMapIntent): {
  badgeText: string;
  headline: string;
  subline: string;
} {
  const sourceLabel =
    intent.sourceService === 'unknown'
      ? 'Coordinates / Generic Link'
      : SERVICE_DISPLAY_NAMES[intent.sourceService];

  if (intent.kind === 'directions') {
    const originText =
      intent.origin?.label ||
      (intent.origin?.coordinates ? formatCoordinatePair(intent.origin.coordinates) : 'Current Location');
    const destText =
      intent.destination?.label ||
      (intent.destination?.coordinates ? formatCoordinatePair(intent.destination.coordinates) : 'Destination');
    const modeLabel = intent.travelMode ? ` (${intent.travelMode})` : '';
    return {
      badgeText: `Directions${modeLabel} • From ${sourceLabel}`,
      headline: `${originText} → ${destText}`,
      subline: intent.coordinates
        ? `Viewport center: ${formatCoordinatePair(intent.coordinates)}`
        : 'Route directions across compatible map services'
    };
  }

  if (intent.kind === 'poi') {
    const headline = intent.placeName || intent.address || 'Point of Interest';
    const coordInfo = intent.coordinates
      ? `Coordinates: ${formatCoordinatePair(intent.coordinates)} (used as fallback)`
      : 'Resolving coordinates via OpenStreetMap...';
    return {
      badgeText: `Point of Interest • From ${sourceLabel}`,
      headline,
      subline: intent.address && intent.address !== headline
        ? `${intent.address} • ${coordInfo}`
        : coordInfo
    };
  }

  if (intent.kind === 'search') {
    const headline = intent.searchQuery || 'Map Search';
    const coordInfo = intent.coordinates
      ? `Anchored near ${formatCoordinatePair(intent.coordinates)}`
      : 'Global map search query';
    return {
      badgeText: `Search Query • From ${sourceLabel}`,
      headline: `Search: "${headline}"`,
      subline: coordInfo
    };
  }

  const coordStr = intent.coordinates
    ? formatCoordinatePair(intent.coordinates)
    : 'Unknown coordinates';
  return {
    badgeText: `Coordinates • From ${sourceLabel}`,
    headline: coordStr,
    subline: intent.zoom ? `Zoom level ${intent.zoom}` : 'Exact geographic coordinates'
  };
}

/**
 * Returns an SVG icon for each map service button.
 */
function getServiceIconSvg(serviceId: MapServiceId): string {
  switch (serviceId) {
    case 'google':
      return `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/><circle cx="12" cy="9" r="2.5"/></svg>`;
    case 'apple':
      return `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>`;
    case 'osm':
      return `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`;
    case 'cartes':
      return `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>`;
    case 'android-intent':
      return `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`;
  }
}

/**
 * Mounts and runs the MapLink application inside `options.rootElement`.
 *
 * Handles:
 * 1. Immediate auto-redirect when receiving `?url=...` if the user previously opted into
 *    "Always open automatically on this device" (with a clean fallback button if custom URI schemes are blocked).
 * 2. The Receiver Choice screen with 4 large service buttons (plus Android intent support),
 *    prominent "Always choose this decision" toggle, and interactive map preview.
 * 3. The Homepage Link Converter with interactive map preview and a Preference Manager to
 *    view, change, or reset the user's saved default service.
 */
export function mountMapLinkApp(options: AppMountOptions): {
  destroy: () => void;
} {
  const root = options.rootElement;
  const locationInfo = options.windowLocation ?? {
    href: window.location.href,
    search: window.location.search,
    origin: window.location.origin,
    pathname: window.location.pathname
  };
  const device = options.deviceEnvironment ?? detectDeviceEnvironment();
  const storage = options.storage ?? window.localStorage;
  const navigateTo =
    options.onNavigate ??
    ((targetUrl: string) => {
      window.location.assign(targetUrl);
    });
  const fetchFn = options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch.bind( globalThis ) : undefined);

  let activeMapController: MapPreviewController | null = null;

  function cleanupMapController(): void {
    if (activeMapController) {
      activeMapController.destroy();
      activeMapController = null;
    }
  }

  const incomingRequest = parseIncomingQuerySearch(locationInfo.search);
  const rawIncomingUrl = incomingRequest.targetMapUrl;
  const initialParsed = rawIncomingUrl ? parseMapUrl(rawIncomingUrl) : null;
  const parsedIncomingIntent = initialParsed
    ? applyQueryOverrides(initialParsed, incomingRequest)
    : null;

  const savedPreference = loadUserRedirectPreference(storage);

  // ============================================================================
  // CASE 1: Auto-Redirect Mode (Receiving a valid shared link + user enabled auto-forward)
  // ============================================================================
  if (
    parsedIncomingIntent &&
    savedPreference &&
    savedPreference.alwaysRedirectAutomatically &&
    !incomingRequest.bypassAutoRedirect
  ) {
    const generatedLinks = buildAllServiceLinks(parsedIncomingIntent, device);
    const chosenServiceLink: GeneratedServiceLink =
      generatedLinks[savedPreference.preferredService] || generatedLinks.google;

    // Render minimal, no-flash Auto-Redirect Fallback screen in case the browser blocks
    // a custom URI scheme (like `geo:` or `comgooglemaps://`), then trigger navigation immediately.
    const homeBaseUrl = `${locationInfo.origin}${locationInfo.pathname}`;
    const choosePageUrl = `${homeBaseUrl}?url=${encodeURIComponent(rawIncomingUrl || '')}&no_redirect=1`;

    root.innerHTML = `
      <main class="maplink-shell maplink-autoredirect-shell" data-view="auto-redirect-fallback">
        <section class="maplink-card maplink-fallback-card" aria-live="polite">
          <div class="maplink-badge">Automatic Forwarding Active</div>
          <h1 class="maplink-title">Opening in ${escapeHtml(chosenServiceLink.displayName)}…</h1>
          <p class="maplink-subtitle">
            You chose to always open MapLink URLs with <strong>${escapeHtml(chosenServiceLink.displayName)}</strong> on this device.
            If your browser blocked the automatic app launch, tap the button below.
          </p>

          <div class="maplink-fallback-actions">
            <a
              href="${escapeHtml(chosenServiceLink.primaryUrl)}"
              id="auto-redirect-manual-btn"
              class="maplink-big-service-btn maplink-service-${escapeHtml(chosenServiceLink.serviceId)}"
            >
              <span class="maplink-service-icon">${getServiceIconSvg(chosenServiceLink.serviceId)}</span>
              <span class="maplink-service-text">
                <span class="maplink-service-name">Tap to Open ${escapeHtml(chosenServiceLink.displayName)}</span>
                <span class="maplink-service-desc">${escapeHtml(chosenServiceLink.primaryUrl)}</span>
              </span>
            </a>

            ${
              chosenServiceLink.usesCustomScheme
                ? `<a href="${escapeHtml(chosenServiceLink.webFallbackUrl)}" id="auto-redirect-web-fallback-btn" class="maplink-secondary-btn">
                     Open Web Version Instead
                   </a>`
                : ''
            }
          </div>

          <div class="maplink-fallback-footer">
            <a href="${escapeHtml(choosePageUrl)}" id="auto-redirect-change-choice-link" class="maplink-text-link">
              Choose a different map service for this link
            </a>
            <button type="button" id="auto-redirect-reset-pref-btn" class="maplink-link-btn">
              Turn off automatic forwarding on this device
            </button>
          </div>
        </section>
      </main>
    `;

    const resetBtn = root.querySelector<HTMLButtonElement>('#auto-redirect-reset-pref-btn');
    resetBtn?.addEventListener('click', () => {
      clearUserRedirectPreference(storage);
      renderReceiverChoiceView(parsedIncomingIntent, rawIncomingUrl || '');
    });

    // Trigger immediate navigation
    navigateTo(chosenServiceLink.primaryUrl);

    return {
      destroy: cleanupMapController
    };
  }

  // ============================================================================
  // CASE 2: Receiver Choice View (`?url=...` is present)
  // ============================================================================
  if (rawIncomingUrl) {
    if (parsedIncomingIntent) {
      renderReceiverChoiceView(parsedIncomingIntent, rawIncomingUrl);
    } else {
      renderHomepageConverterView(rawIncomingUrl, 'Could not recognize the map service or coordinates in the shared URL. You can edit or test another link below.');
    }

    return {
      destroy: cleanupMapController
    };
  }

  // ============================================================================
  // CASE 3: Homepage View (Converter + Map Preview + Preference Manager)
  // ============================================================================
  renderHomepageConverterView('', undefined);

  return {
    destroy: cleanupMapController
  };

  /**
   * Renders the Receiver Choice View where a user who clicked a shared MapLink
   * chooses which service to open it in and whether to remember that choice automatically.
   */
  function renderReceiverChoiceView(intent: ParsedMapIntent, sourceUrlText: string): void {
    cleanupMapController();

    let currentIntent = intent;
    const currentPref = loadUserRedirectPreference(storage);
    let rememberDecisionChecked = currentPref?.alwaysRedirectAutomatically ?? false;

    const serviceLinks = buildAllServiceLinks(currentIntent, device);
    const description = describeParsedIntent(currentIntent);
    const homeBaseUrl = `${locationInfo.origin}${locationInfo.pathname}`;

    // Build the 4 large service buttons + Android Intent button (always shown on Android, or toggleable on other devices)
    const servicesToRender: MapServiceId[] = [...PRIMARY_SERVICES];
    if (device.isAndroid || currentPref?.preferredService === 'android-intent') {
      servicesToRender.push('android-intent');
    }

    root.innerHTML = `
      <div class="maplink-shell" data-view="receiver-choice">
        <header class="maplink-topbar">
          <a href="${escapeHtml(homeBaseUrl)}" class="maplink-brand" id="receiver-home-link">
            <span class="maplink-brand-mark" aria-hidden="true">🗺️</span>
            <span>MapLink</span>
          </a>
          <a href="${escapeHtml(homeBaseUrl)}" class="maplink-topbar-link">
            Create / Convert Link &amp; Settings
          </a>
        </header>

        <main class="maplink-main-grid">
          <section class="maplink-card maplink-choice-card" aria-labelledby="choice-heading">
            <div class="maplink-badge" id="intent-badge">${escapeHtml(description.badgeText)}</div>
            <h1 class="maplink-title" id="choice-heading">${escapeHtml(description.headline)}</h1>
            <p class="maplink-subtitle" id="intent-subline">${escapeHtml(description.subline)}</p>

            <!-- Prominent "Always choose this decision" control -->
            <div class="maplink-always-box" id="always-choice-container">
              <label class="maplink-always-label" for="always-open-checkbox">
                <input
                  type="checkbox"
                  id="always-open-checkbox"
                  class="maplink-always-checkbox"
                  ${rememberDecisionChecked ? 'checked' : ''}
                />
                <span class="maplink-always-text">
                  <strong>Always open automatically in the service I tap below</strong>
                  <span>Next time you click a MapLink on this device, skip this page and forward straight through.</span>
                </span>
              </label>
            </div>

            <div class="maplink-section-label">Choose where to open this location:</div>

            <div class="maplink-big-buttons-grid" id="receiver-service-buttons">
              ${servicesToRender
                .map((serviceId) => {
                  const linkInfo = serviceLinks[serviceId];
                  const isPreferred = currentPref?.preferredService === serviceId;
                  return `
                    <a
                      href="${escapeHtml(linkInfo.primaryUrl)}"
                      data-service-id="${escapeHtml(serviceId)}"
                      data-primary-url="${escapeHtml(linkInfo.primaryUrl)}"
                      data-web-url="${escapeHtml(linkInfo.webFallbackUrl)}"
                      class="maplink-big-service-btn maplink-service-${escapeHtml(serviceId)} ${isPreferred ? 'is-preferred' : ''}"
                    >
                      <span class="maplink-service-icon">${getServiceIconSvg(serviceId)}</span>
                      <span class="maplink-service-text">
                        <span class="maplink-service-name">
                          ${escapeHtml(linkInfo.displayName)}
                          ${isPreferred ? '<span class="maplink-preferred-pill">Saved Default</span>' : ''}
                        </span>
                        <span class="maplink-service-desc">${escapeHtml(linkInfo.description)}</span>
                      </span>
                      <span class="maplink-service-arrow" aria-hidden="true">→</span>
                    </a>
                  `;
                })
                .join('')}
            </div>

            ${
              !servicesToRender.includes('android-intent')
                ? `<div class="maplink-extra-intent-row">
                     <a
                       href="${escapeHtml(serviceLinks['android-intent'].primaryUrl)}"
                       data-service-id="android-intent"
                       data-primary-url="${escapeHtml(serviceLinks['android-intent'].primaryUrl)}"
                       class="maplink-secondary-btn maplink-android-intent-secondary"
                       id="extra-android-intent-btn"
                     >
                       ${getServiceIconSvg('android-intent')}
                       <span>Open via Android Map Intent (<code>geo:</code> URI)</span>
                     </a>
                   </div>`
                : ''
            }
          </section>

          <section class="maplink-card maplink-preview-card" aria-label="Location Map Preview">
            <div class="maplink-card-header-row">
              <h2 class="maplink-section-title">Location Preview</h2>
              <span class="maplink-coord-chip" id="preview-coord-chip">
                ${
                  currentIntent.coordinates
                    ? escapeHtml(formatCoordinatePair(currentIntent.coordinates))
                    : 'Resolving coordinates…'
                }
              </span>
            </div>
            <div id="receiver-map-preview" class="maplink-map-canvas" role="region" aria-label="Interactive map preview"></div>
            <div class="maplink-original-url-box">
              <span class="maplink-meta-label">Shared Source Link:</span>
              <code class="maplink-code-inline">${escapeHtml(sourceUrlText)}</code>
            </div>
          </section>
        </main>
      </div>
    `;

    const alwaysCheckbox = root.querySelector<HTMLInputElement>('#always-open-checkbox');
    alwaysCheckbox?.addEventListener('change', () => {
      rememberDecisionChecked = alwaysCheckbox.checked;
    });

    function bindServiceButtonClicks(): void {
      const buttons = root.querySelectorAll<HTMLAnchorElement>('[data-service-id]');
      buttons.forEach((anchor) => {
        anchor.addEventListener('click', (event) => {
          const serviceId = anchor.dataset.serviceId as MapServiceId | undefined;
          const targetUrl = anchor.dataset.primaryUrl || anchor.href;
          if (!serviceId) {
            return;
          }

          if (rememberDecisionChecked) {
            saveUserRedirectPreference(serviceId, true, storage);
          } else {
            // Even if auto-redirect is unchecked, record last used service with alwaysRedirectAutomatically=false
            saveUserRedirectPreference(serviceId, false, storage);
          }

          if (options.onNavigate) {
            event.preventDefault();
            options.onNavigate(targetUrl);
          }
        });
      });
    }

    bindServiceButtonClicks();

    const mapContainer = root.querySelector<HTMLElement>('#receiver-map-preview');
    if (mapContainer) {
      activeMapController = createMapPreviewController(mapContainer);
      activeMapController.updateIntent(currentIntent);
    }

    // Perform asynchronous client-side OSM enrichment if coordinates or OSM element names are missing
    if (fetchFn && (!currentIntent.coordinates || currentIntent.osmElement)) {
      enrichMapIntentWithOsm(currentIntent, fetchFn)
        .then((enrichedIntent) => {
          currentIntent = enrichedIntent;
          activeMapController?.updateIntent(currentIntent);

          const updatedLinks = buildAllServiceLinks(currentIntent, device);
          const updatedDescription = describeParsedIntent(currentIntent);

          const badgeEl = root.querySelector('#intent-badge');
          const headingEl = root.querySelector('#choice-heading');
          const sublineEl = root.querySelector('#intent-subline');
          const coordChipEl = root.querySelector('#preview-coord-chip');

          if (badgeEl) badgeEl.textContent = updatedDescription.badgeText;
          if (headingEl) headingEl.textContent = updatedDescription.headline;
          if (sublineEl) sublineEl.textContent = updatedDescription.subline;
          if (coordChipEl && currentIntent.coordinates) {
            coordChipEl.textContent = formatCoordinatePair(currentIntent.coordinates);
          }

          // Refresh button hrefs with enriched coordinates
          const buttons = root.querySelectorAll<HTMLAnchorElement>('[data-service-id]');
          buttons.forEach((anchor) => {
            const serviceId = anchor.dataset.serviceId as MapServiceId | undefined;
            if (serviceId && updatedLinks[serviceId]) {
              anchor.href = updatedLinks[serviceId].primaryUrl;
              anchor.dataset.primaryUrl = updatedLinks[serviceId].primaryUrl;
              anchor.dataset.webUrl = updatedLinks[serviceId].webFallbackUrl;
            }
          });
        })
        .catch(() => {
          // Keep initial parsed state if offline or Nominatim is unreachable
        });
    }
  }

  /**
   * Renders the Homepage Converter & Preference Manager View.
   */
  function renderHomepageConverterView(initialInputUrl: string, initialError?: string): void {
    cleanupMapController();

    const homeBaseUrl = `${locationInfo.origin}${locationInfo.pathname}`;

    root.innerHTML = `
      <div class="maplink-shell" data-view="homepage">
        <header class="maplink-topbar">
          <div class="maplink-brand">
            <span class="maplink-brand-mark" aria-hidden="true">🗺️</span>
            <span>MapLink</span>
          </div>
          <span class="maplink-topbar-tagline">Universal Map Link Converter &amp; Router</span>
        </header>

        <main class="maplink-home-layout">
          <!-- Converter Input Card -->
          <section class="maplink-card maplink-converter-card" aria-labelledby="converter-heading">
            <h1 class="maplink-title" id="converter-heading">Share &amp; Open Any Map Link Anywhere</h1>
            <p class="maplink-subtitle">
              Paste a link from <strong>Google Maps</strong>, <strong>Apple Maps</strong>,
              <strong>OpenStreetMap</strong>, or <strong>Cartes.app</strong> (or prepend
              <code>${escapeHtml(homeBaseUrl)}?url=</code> in front of any compatible link) to generate
              a universal shareable link and preview the location.
            </p>

            <form id="converter-form" class="maplink-converter-form" novalidate>
              <label for="map-url-input" class="maplink-input-label">Map URL or Coordinates</label>
              <div class="maplink-input-row">
                <input
                  type="url"
                  id="map-url-input"
                  class="maplink-url-input"
                  placeholder="https://www.google.com/maps/place/Eiffel+Tower/@48.85837,2.29448,17z..."
                  value="${escapeHtml(initialInputUrl)}"
                  autocomplete="off"
                />
                <button type="submit" id="convert-submit-btn" class="maplink-primary-btn">
                  Convert &amp; Preview
                </button>
              </div>
            </form>

            <div id="converter-error-banner" class="maplink-error-banner" ${initialError ? '' : 'hidden'}>
              ${initialError ? escapeHtml(initialError) : ''}
            </div>

            <div class="maplink-samples-row">
              <span class="maplink-samples-label">Try an example:</span>
              <div class="maplink-samples-list">
                ${SAMPLE_MAP_LINKS.map(
                  (sample, index) => `
                    <button
                      type="button"
                      class="maplink-sample-chip"
                      data-sample-url="${escapeHtml(sample.url)}"
                      id="sample-btn-${index}"
                    >
                      ${escapeHtml(sample.label)}
                    </button>
                  `
                ).join('')}
              </div>
            </div>
          </section>

          <!-- Conversion Output + Interactive Map Preview -->
          <section id="conversion-results-section" class="maplink-results-grid" hidden>
            <div class="maplink-card maplink-share-output-card">
              <div class="maplink-badge" id="converted-kind-badge">Parsed Link</div>
              <h2 class="maplink-section-title" id="converted-headline">Location Details</h2>
              <p class="maplink-subtitle" id="converted-subline"></p>

              <div class="maplink-share-box">
                <label for="shareable-maplink-output" class="maplink-input-label">
                  Shareable Universal MapLink (Query Parameter URL)
                </label>
                <div class="maplink-copy-row">
                  <input
                    type="text"
                    id="shareable-maplink-output"
                    class="maplink-url-input maplink-readonly-input"
                    readonly
                  />
                  <button type="button" id="copy-shareable-btn" class="maplink-primary-btn">
                    Copy Link
                  </button>
                  <a href="#" id="open-receiver-view-link" class="maplink-secondary-btn">
                    View Choice Page
                  </a>
                </div>
              </div>

              <div class="maplink-section-label">Rewritten Links for All Services:</div>
              <div id="converted-service-buttons" class="maplink-big-buttons-grid"></div>
            </div>

            <div class="maplink-card maplink-preview-card">
              <div class="maplink-card-header-row">
                <h2 class="maplink-section-title">Interactive Location Preview</h2>
                <span class="maplink-coord-chip" id="home-preview-coord-chip">No coordinates</span>
              </div>
              <div id="home-map-preview" class="maplink-map-canvas" role="region" aria-label="Interactive map preview"></div>
            </div>
          </section>

          <!-- Device Automatic Redirect Preference Manager -->
          <section class="maplink-card maplink-preference-card" id="homepage-preference-manager" aria-labelledby="pref-heading">
            <div class="maplink-card-header-row">
              <div>
                <h2 class="maplink-section-title" id="pref-heading">Your Device Redirect Preference</h2>
                <p class="maplink-subtitle">
                  Control what happens when someone sends you a MapLink on this device.
                </p>
              </div>
              <span id="pref-status-pill" class="maplink-status-pill"></span>
            </div>

            <div class="maplink-pref-controls-grid">
              <div class="maplink-pref-field">
                <label for="pref-service-select" class="maplink-input-label">Preferred Map Service</label>
                <select id="pref-service-select" class="maplink-select">
                  <option value="google">Google Maps</option>
                  <option value="apple">Apple Maps</option>
                  <option value="osm">OpenStreetMap</option>
                  <option value="cartes">Cartes.app</option>
                  <option value="android-intent">Android Map App (geo: intent)</option>
                </select>
              </div>

              <div class="maplink-pref-field maplink-pref-checkbox-field">
                <label class="maplink-always-label" for="pref-auto-redirect-checkbox">
                  <input type="checkbox" id="pref-auto-redirect-checkbox" class="maplink-always-checkbox" />
                  <span class="maplink-always-text">
                    <strong>Always open automatically on this device</strong>
                    <span>Skip the choice page and forward straight to my preferred map app.</span>
                  </span>
                </label>
              </div>

              <div class="maplink-pref-actions">
                <button type="button" id="pref-save-btn" class="maplink-primary-btn">
                  Save Preference
                </button>
                <button type="button" id="pref-reset-btn" class="maplink-secondary-btn">
                  Always Ask Me (Reset)
                </button>
              </div>
            </div>
            <p id="pref-feedback-msg" class="maplink-pref-feedback" aria-live="polite"></p>
          </section>
        </main>
      </div>
    `;

    // Initialize Map Preview Controller on homepage
    const homeMapContainer = root.querySelector<HTMLElement>('#home-map-preview');
    if (homeMapContainer) {
      activeMapController = createMapPreviewController(homeMapContainer);
    }

    // Wire up Converter Form & Sample Buttons
    const form = root.querySelector<HTMLFormElement>('#converter-form');
    const urlInput = root.querySelector<HTMLInputElement>('#map-url-input');
    const errorBanner = root.querySelector<HTMLElement>('#converter-error-banner');
    const resultsSection = root.querySelector<HTMLElement>('#conversion-results-section');
    const shareableOutput = root.querySelector<HTMLInputElement>('#shareable-maplink-output');
    const copyBtn = root.querySelector<HTMLButtonElement>('#copy-shareable-btn');
    const openReceiverLink = root.querySelector<HTMLAnchorElement>('#open-receiver-view-link');
    const convertedButtonsContainer = root.querySelector<HTMLElement>('#converted-service-buttons');
    const kindBadge = root.querySelector<HTMLElement>('#converted-kind-badge');
    const headlineEl = root.querySelector<HTMLElement>('#converted-headline');
    const sublineEl = root.querySelector<HTMLElement>('#converted-subline');
    const coordChipEl = root.querySelector<HTMLElement>('#home-preview-coord-chip');

    function renderConvertedResults(intent: ParsedMapIntent, rawSourceUrl: string): void {
      if (errorBanner) {
        errorBanner.hidden = true;
        errorBanner.textContent = '';
      }
      if (resultsSection) {
        resultsSection.hidden = false;
      }

      const shareableUrl = buildShareableMapLinkUrl(homeBaseUrl, rawSourceUrl);
      if (shareableOutput) {
        shareableOutput.value = shareableUrl;
      }
      if (openReceiverLink) {
        openReceiverLink.href = `${homeBaseUrl}?url=${encodeURIComponent(rawSourceUrl)}`;
      }

      const summary = describeParsedIntent(intent);
      if (kindBadge) kindBadge.textContent = summary.badgeText;
      if (headlineEl) headlineEl.textContent = summary.headline;
      if (sublineEl) sublineEl.textContent = summary.subline;
      if (coordChipEl) {
        coordChipEl.textContent = intent.coordinates
          ? formatCoordinatePair(intent.coordinates)
          : 'No exact coordinates';
      }

      const allLinks = buildAllServiceLinks(intent, device);
      const servicesOrder: MapServiceId[] = [
        'google',
        'apple',
        'osm',
        'cartes',
        'android-intent'
      ];

      if (convertedButtonsContainer) {
        convertedButtonsContainer.innerHTML = servicesOrder
          .map((serviceId) => {
            const link = allLinks[serviceId];
            return `
              <a
                href="${escapeHtml(link.primaryUrl)}"
                data-converted-service="${escapeHtml(serviceId)}"
                class="maplink-big-service-btn maplink-service-${escapeHtml(serviceId)}"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span class="maplink-service-icon">${getServiceIconSvg(serviceId)}</span>
                <span class="maplink-service-text">
                  <span class="maplink-service-name">${escapeHtml(link.displayName)}</span>
                  <span class="maplink-service-desc">${escapeHtml(link.primaryUrl)}</span>
                </span>
                <span class="maplink-service-arrow" aria-hidden="true">↗</span>
              </a>
            `;
          })
          .join('');
      }

      activeMapController?.updateIntent(intent);
    }

    function handleConvertInput(rawUrlValue: string): void {
      const trimmed = rawUrlValue.trim();
      if (!trimmed) {
        if (errorBanner) {
          errorBanner.hidden = false;
          errorBanner.textContent = 'Please paste a map URL or coordinates to convert.';
        }
        if (resultsSection) {
          resultsSection.hidden = true;
        }
        return;
      }

      const parsed = parseMapUrl(trimmed);
      if (!parsed) {
        if (errorBanner) {
          errorBanner.hidden = false;
          errorBanner.textContent =
            'Unsupported URL format. Try a link from Google Maps, Apple Maps, OpenStreetMap, Cartes.app, or an Android geo: URI.';
        }
        if (resultsSection) {
          resultsSection.hidden = true;
        }
        return;
      }

      renderConvertedResults(parsed, trimmed);

      if (fetchFn && (!parsed.coordinates || parsed.osmElement || parsed.kind === 'directions')) {
        enrichMapIntentWithOsm(parsed, fetchFn)
          .then((enriched) => {
            renderConvertedResults(enriched, trimmed);
          })
          .catch(() => {
            // Keep non-enriched result on network error
          });
      }
    }

    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      handleConvertInput(urlInput?.value || '');
    });

    const sampleButtons = root.querySelectorAll<HTMLButtonElement>('[data-sample-url]');
    sampleButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const sampleUrl = btn.dataset.sampleUrl || '';
        if (urlInput) {
          urlInput.value = sampleUrl;
        }
        handleConvertInput(sampleUrl);
      });
    });

    copyBtn?.addEventListener('click', () => {
      if (!shareableOutput?.value) {
        return;
      }
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(shareableOutput.value).catch(() => {});
      }
      copyBtn.textContent = 'Copied!';
      setTimeout(() => {
        copyBtn.textContent = 'Copy Link';
      }, 2000);
    });

    // Wire up Preference Manager controls on the homepage
    const prefSelect = root.querySelector<HTMLSelectElement>('#pref-service-select');
    const prefAutoCheckbox = root.querySelector<HTMLInputElement>('#pref-auto-redirect-checkbox');
    const prefSaveBtn = root.querySelector<HTMLButtonElement>('#pref-save-btn');
    const prefResetBtn = root.querySelector<HTMLButtonElement>('#pref-reset-btn');
    const prefStatusPill = root.querySelector<HTMLElement>('#pref-status-pill');
    const prefFeedbackMsg = root.querySelector<HTMLElement>('#pref-feedback-msg');

    function syncPreferenceUiFromStorage(): void {
      const stored = loadUserRedirectPreference(storage);
      if (stored) {
        if (prefSelect) prefSelect.value = stored.preferredService;
        if (prefAutoCheckbox) prefAutoCheckbox.checked = stored.alwaysRedirectAutomatically;
        if (prefStatusPill) {
          prefStatusPill.textContent = stored.alwaysRedirectAutomatically
            ? `Auto-forwarding to ${SERVICE_DISPLAY_NAMES[stored.preferredService]}`
            : `Default highlighted: ${SERVICE_DISPLAY_NAMES[stored.preferredService]} (asks every time)`;
          prefStatusPill.dataset.status = stored.alwaysRedirectAutomatically ? 'auto' : 'manual';
        }
      } else {
        if (prefSelect) prefSelect.value = 'google';
        if (prefAutoCheckbox) prefAutoCheckbox.checked = false;
        if (prefStatusPill) {
          prefStatusPill.textContent = 'Always ask which app to open (No auto-redirect set)';
          prefStatusPill.dataset.status = 'unset';
        }
      }
    }

    syncPreferenceUiFromStorage();

    prefSaveBtn?.addEventListener('click', () => {
      const selectedService = (prefSelect?.value || 'google') as MapServiceId;
      const autoRedirect = Boolean(prefAutoCheckbox?.checked);
      saveUserRedirectPreference(selectedService, autoRedirect, storage);
      syncPreferenceUiFromStorage();
      if (prefFeedbackMsg) {
        prefFeedbackMsg.textContent = autoRedirect
          ? `Saved! Future MapLinks on this device will automatically open in ${SERVICE_DISPLAY_NAMES[selectedService]}.`
          : `Saved! ${SERVICE_DISPLAY_NAMES[selectedService]} will be highlighted, and you will still be asked each time.`;
      }
    });

    prefResetBtn?.addEventListener('click', () => {
      clearUserRedirectPreference(storage);
      syncPreferenceUiFromStorage();
      if (prefFeedbackMsg) {
        prefFeedbackMsg.textContent =
          'Preference cleared. You will be shown the choice screen whenever you open a MapLink.';
      }
    });
  }
}
