import { detectDeviceEnvironment } from './device';
import {
  DeviceEnvironment,
  GeneratedServiceLink,
  GeoCoordinates,
  MapServiceId,
  ParsedMapIntent,
  RouteEndpoint,
  TravelMode
} from './types';

/**
 * Formats a `GeoCoordinates` pair as `"latitude,longitude"` with up to 6 decimal places.
 */
export function formatCoordinatePair(coordinates: GeoCoordinates): string {
  const lat = Number(coordinates.latitude.toFixed(6));
  const lon = Number(coordinates.longitude.toFixed(6));
  return `${lat},${lon}`;
}

/**
 * Formats a `RouteEndpoint` into a string suitable for query parameters (`"lat,lon"` or `"Place Name"`).
 */
function formatRouteEndpoint(endpoint?: RouteEndpoint): string {
  if (!endpoint) {
    return '';
  }
  if (endpoint.coordinates) {
    return formatCoordinatePair(endpoint.coordinates);
  }
  return endpoint.label || '';
}

/**
 * Resolves the primary text query for a `ParsedMapIntent` (POI name, address, or search query).
 */
function resolvePrimaryLabel(intent: ParsedMapIntent): string | undefined {
  return intent.placeName || intent.address || intent.searchQuery;
}

/**
 * Builds a Google Maps link for the given `ParsedMapIntent` and `DeviceEnvironment`.
 *
 * - For POIs with coordinates, combines the POI name with coordinates so Google Maps
 *   highlights the named place and falls back to exact coordinates if the name is ambiguous.
 * - On mobile devices (iOS/Android), provides a `comgooglemaps://` deep link as `primaryUrl`
 *   when appropriate, along with the Universal Link `https://www.google.com/maps/...` as `webFallbackUrl`.
 */
export function buildGoogleMapsLink(
  intent: ParsedMapIntent,
  device: DeviceEnvironment = detectDeviceEnvironment()
): GeneratedServiceLink {
  const defaultZoom = intent.zoom ?? 16;
  let webUrl = 'https://www.google.com/maps';
  let mobileSchemeUrl = 'comgooglemaps://';

  if (intent.kind === 'directions') {
    const params = new URLSearchParams({ api: '1' });
    const originText = formatRouteEndpoint(intent.origin);
    const destinationText = formatRouteEndpoint(intent.destination);

    if (originText) params.set('origin', originText);
    if (destinationText) params.set('destination', destinationText);

    const modeMap: Record<TravelMode, string> = {
      driving: 'driving',
      walking: 'walking',
      cycling: 'bicycling',
      transit: 'transit'
    };
    if (intent.travelMode) {
      params.set('travelmode', modeMap[intent.travelMode]);
    }

    webUrl = `https://www.google.com/maps/dir/?${params.toString()}`;

    const mobileParams = new URLSearchParams();
    if (originText) mobileParams.set('saddr', originText);
    if (destinationText) mobileParams.set('daddr', destinationText);
    if (intent.travelMode) {
      const mobileDirectionModeMap: Record<TravelMode, string> = {
        driving: 'driving',
        walking: 'walking',
        cycling: 'bicycling',
        transit: 'transit'
      };
      mobileParams.set('directionsmode', mobileDirectionModeMap[intent.travelMode]);
    }
    mobileSchemeUrl = `comgooglemaps://?${mobileParams.toString()}`;
  } else if (intent.kind === 'poi') {
    const label = resolvePrimaryLabel(intent);
    if (label && intent.coordinates) {
      const encodedLabel = encodeURIComponent(label);
      const coordStr = formatCoordinatePair(intent.coordinates);
      // Using `/maps/search/?api=1&query=<Name>` or `/maps/place/<Name>/@<lat>,<lon>,<zoom>z`
      // ensures Google Maps searches the POI right at those coordinates and falls back to the pin.
      webUrl = `https://www.google.com/maps/place/${encodedLabel}/@${coordStr},${defaultZoom}z`;
      const mobileParams = new URLSearchParams({
        q: label,
        center: coordStr,
        zoom: String(defaultZoom)
      });
      mobileSchemeUrl = `comgooglemaps://?${mobileParams.toString()}`;
    } else if (intent.coordinates) {
      const coordStr = formatCoordinatePair(intent.coordinates);
      webUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coordStr)}`;
      mobileSchemeUrl = `comgooglemaps://?q=${encodeURIComponent(coordStr)}&center=${coordStr}&zoom=${defaultZoom}`;
    } else if (label) {
      webUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(label)}`;
      mobileSchemeUrl = `comgooglemaps://?q=${encodeURIComponent(label)}`;
    }
  } else if (intent.kind === 'search') {
    const query = resolvePrimaryLabel(intent) || '';
    const params = new URLSearchParams({ api: '1', query });
    webUrl = `https://www.google.com/maps/search/?${params.toString()}`;

    const mobileParams = new URLSearchParams({ q: query });
    if (intent.coordinates) {
      mobileParams.set('center', formatCoordinatePair(intent.coordinates));
    }
    if (intent.zoom) {
      mobileParams.set('zoom', String(intent.zoom));
    }
    mobileSchemeUrl = `comgooglemaps://?${mobileParams.toString()}`;
  } else if (intent.coordinates) {
    const coordStr = formatCoordinatePair(intent.coordinates);
    webUrl = `https://www.google.com/maps/@${coordStr},${defaultZoom}z`;
    mobileSchemeUrl = `comgooglemaps://?center=${coordStr}&q=${encodeURIComponent(coordStr)}&zoom=${defaultZoom}`;
  }

  return {
    serviceId: 'google',
    displayName: 'Google Maps',
    description: device.isMobile
      ? 'Opens in the Google Maps mobile app'
      : 'Opens in Google Maps on the web',
    primaryUrl: device.isMobile ? mobileSchemeUrl : webUrl,
    webFallbackUrl: webUrl,
    usesCustomScheme: device.isMobile
  };
}

/**
 * Builds an Apple Maps link for the given `ParsedMapIntent` and `DeviceEnvironment`.
 *
 * - Combines `q=<POI Name>` and `ll=<lat>,<lon>` for POIs so Apple Maps locates the named POI
 *   near the coordinates or drops a labeled pin at those coordinates.
 * - On mobile devices (especially iOS), uses `maps://?` native deep link as `primaryUrl`
 *   and `https://maps.apple.com/?` as `webFallbackUrl`.
 */
export function buildAppleMapsLink(
  intent: ParsedMapIntent,
  device: DeviceEnvironment = detectDeviceEnvironment()
): GeneratedServiceLink {
  const params = new URLSearchParams();

  if (intent.kind === 'directions') {
    const originText = formatRouteEndpoint(intent.origin);
    const destinationText = formatRouteEndpoint(intent.destination);
    if (originText) params.set('saddr', originText);
    if (destinationText) params.set('daddr', destinationText);

    if (intent.travelMode) {
      const appleModeMap: Record<TravelMode, string> = {
        driving: 'd',
        walking: 'w',
        transit: 'r',
        cycling: 'c'
      };
      params.set('dirflg', appleModeMap[intent.travelMode]);
    }
  } else if (intent.kind === 'poi') {
    const label = resolvePrimaryLabel(intent);
    if (label) {
      params.set('q', label);
    }
    if (intent.address && intent.address !== label) {
      params.set('address', intent.address);
    }
    if (intent.coordinates) {
      params.set('ll', formatCoordinatePair(intent.coordinates));
    }
    if (intent.zoom) {
      params.set('z', String(intent.zoom));
    }
  } else if (intent.kind === 'search') {
    const query = resolvePrimaryLabel(intent) || '';
    params.set('q', query);
    if (intent.coordinates) {
      params.set('sll', formatCoordinatePair(intent.coordinates));
    }
    if (intent.zoom) {
      params.set('z', String(intent.zoom));
    }
  } else if (intent.coordinates) {
    params.set('ll', formatCoordinatePair(intent.coordinates));
    params.set('q', formatCoordinatePair(intent.coordinates));
    if (intent.zoom) {
      params.set('z', String(intent.zoom));
    }
  }

  const queryString = params.toString();
  const webUrl = queryString
    ? `https://maps.apple.com/?${queryString}`
    : 'https://maps.apple.com/';
  const mobileUrl = queryString ? `maps://?${queryString}` : 'maps://';

  return {
    serviceId: 'apple',
    displayName: 'Apple Maps',
    description: device.isMobile
      ? 'Opens in the Apple Maps mobile app'
      : 'Opens in Apple Maps',
    primaryUrl: device.isMobile ? mobileUrl : webUrl,
    webFallbackUrl: webUrl,
    usesCustomScheme: device.isMobile
  };
}

/**
 * Builds an OpenStreetMap link (`https://www.openstreetmap.org/...`) for the given `ParsedMapIntent`.
 *
 * - Preserves direct OSM element paths (`/node/<id>`, `/way/<id>`, `/relation/<id>`) when known.
 * - For POIs from other services, uses `?mlat=<lat>&mlon=<lon>#map=<zoom>/<lat>/<lon>` (or search query
 *   with coordinate fallback) so the exact point is always pinned.
 */
export function buildOpenStreetMapLink(intent: ParsedMapIntent): GeneratedServiceLink {
  const defaultZoom = intent.zoom ?? 17;
  let webUrl = 'https://www.openstreetmap.org/';

  if (intent.kind === 'directions') {
    const params = new URLSearchParams();
    const engineMap: Record<TravelMode, string> = {
      driving: 'fossgis_osrm_car',
      walking: 'fossgis_osrm_foot',
      cycling: 'fossgis_osrm_bike',
      transit: 'fossgis_osrm_car'
    };
    params.set('engine', engineMap[intent.travelMode ?? 'driving']);

    const originCoords = intent.origin?.coordinates;
    const destCoords = intent.destination?.coordinates;

    if (originCoords && destCoords) {
      params.set(
        'route',
        `${formatCoordinatePair(originCoords)};${formatCoordinatePair(destCoords)}`
      );
      webUrl = `https://www.openstreetmap.org/directions?${params.toString()}#map=${intent.zoom ?? 13}/${originCoords.latitude.toFixed(4)}/${originCoords.longitude.toFixed(4)}`;
    } else {
      const originLabel = formatRouteEndpoint(intent.origin);
      const destLabel = formatRouteEndpoint(intent.destination);
      const fallbackQuery = [originLabel, destLabel].filter(Boolean).join(' to ');
      if (originLabel || destLabel) {
        params.set('route', `${originLabel};${destLabel}`);
      }
      if (fallbackQuery && !originCoords && !destCoords) {
        params.set('query', fallbackQuery);
      }
      webUrl = `https://www.openstreetmap.org/directions?${params.toString()}`;
    }
  } else if (intent.kind === 'poi') {
    if (intent.osmElement) {
      const hashSuffix = intent.coordinates
        ? `#map=${defaultZoom}/${intent.coordinates.latitude.toFixed(5)}/${intent.coordinates.longitude.toFixed(5)}`
        : '';
      webUrl = `https://www.openstreetmap.org/${intent.osmElement.elementType}/${intent.osmElement.elementId}${hashSuffix}`;
    } else if (intent.coordinates) {
      const latStr = intent.coordinates.latitude.toFixed(6);
      const lonStr = intent.coordinates.longitude.toFixed(6);
      const params = new URLSearchParams({
        mlat: latStr,
        mlon: lonStr
      });
      if (intent.placeName) {
        params.set('query', intent.placeName);
      }
      webUrl = `https://www.openstreetmap.org/?${params.toString()}#map=${defaultZoom}/${latStr}/${lonStr}`;
    } else {
      const label = resolvePrimaryLabel(intent) || '';
      webUrl = `https://www.openstreetmap.org/search?query=${encodeURIComponent(label)}`;
    }
  } else if (intent.kind === 'search') {
    const query = resolvePrimaryLabel(intent) || '';
    const hashSuffix = intent.coordinates
      ? `#map=${defaultZoom}/${intent.coordinates.latitude.toFixed(5)}/${intent.coordinates.longitude.toFixed(5)}`
      : '';
    webUrl = `https://www.openstreetmap.org/search?query=${encodeURIComponent(query)}${hashSuffix}`;
  } else if (intent.coordinates) {
    const latStr = intent.coordinates.latitude.toFixed(6);
    const lonStr = intent.coordinates.longitude.toFixed(6);
    webUrl = `https://www.openstreetmap.org/?mlat=${latStr}&mlon=${lonStr}#map=${defaultZoom}/${latStr}/${lonStr}`;
  }

  return {
    serviceId: 'osm',
    displayName: 'OpenStreetMap',
    description: 'Opens on OpenStreetMap.org',
    primaryUrl: webUrl,
    webFallbackUrl: webUrl,
    usesCustomScheme: false
  };
}

/**
 * Builds a Cartes.app link (`https://cartes.app/...`) for the given `ParsedMapIntent`.
 *
 * Supports POIs (with `q` name, OSM element reference, and coordinate fallback),
 * coordinate markers, search queries, and directions.
 */
export function buildCartesAppLink(intent: ParsedMapIntent): GeneratedServiceLink {
  const defaultZoom = intent.zoom ?? 17;
  const params = new URLSearchParams();
  let hashSuffix = '';

  if (intent.coordinates) {
    const latStr = intent.coordinates.latitude.toFixed(6);
    const lonStr = intent.coordinates.longitude.toFixed(6);
    hashSuffix = `#${defaultZoom}/${latStr}/${lonStr}`;
  }

  if (intent.kind === 'directions') {
    const originText = formatRouteEndpoint(intent.origin);
    const destText = formatRouteEndpoint(intent.destination);
    if (originText) params.set('from', originText);
    if (destText) params.set('to', destText);
    if (intent.travelMode) {
      params.set('mode', intent.travelMode);
    }
  } else if (intent.kind === 'poi') {
    const label = resolvePrimaryLabel(intent);
    if (label) {
      params.set('q', label);
    }
    if (intent.osmElement) {
      params.set(intent.osmElement.elementType, intent.osmElement.elementId);
    }
    if (intent.coordinates) {
      params.set('lat', intent.coordinates.latitude.toFixed(6));
      params.set('lon', intent.coordinates.longitude.toFixed(6));
      params.set('zoom', String(defaultZoom));
    }
  } else if (intent.kind === 'search') {
    const query = resolvePrimaryLabel(intent) || '';
    params.set('q', query);
    if (intent.coordinates) {
      params.set('lat', intent.coordinates.latitude.toFixed(6));
      params.set('lon', intent.coordinates.longitude.toFixed(6));
    }
  } else if (intent.coordinates) {
    params.set('lat', intent.coordinates.latitude.toFixed(6));
    params.set('lon', intent.coordinates.longitude.toFixed(6));
    params.set('zoom', String(defaultZoom));
  }

  const queryString = params.toString();
  const webUrl = `https://cartes.app/${queryString ? `?${queryString}` : ''}${hashSuffix}`;

  return {
    serviceId: 'cartes',
    displayName: 'Cartes.app',
    description: 'Opens in Cartes.app (OpenStreetMap-powered)',
    primaryUrl: webUrl,
    webFallbackUrl: webUrl,
    usesCustomScheme: false
  };
}

/**
 * Builds an Android `geo:` intent link (`geo:lat,lon?q=...`) for the given `ParsedMapIntent`.
 *
 * Follows Android's official Geo URI specification:
 * - POI with coordinates: `geo:lat,lon?q=lat,lon(Label)&z=zoom`
 * - Coordinates only: `geo:lat,lon?q=lat,lon&z=zoom`
 * - Search or directions destination: `geo:0,0?q=Query`
 */
export function buildAndroidIntentLink(intent: ParsedMapIntent): GeneratedServiceLink {
  const defaultZoom = intent.zoom ?? 16;
  let geoUri = 'geo:0,0';

  if (intent.kind === 'directions') {
    const destinationCoords = intent.destination?.coordinates || intent.coordinates;
    const destinationLabel =
      intent.destination?.label ||
      (destinationCoords ? formatCoordinatePair(destinationCoords) : '');

    if (destinationCoords) {
      const coordStr = formatCoordinatePair(destinationCoords);
      const queryPart = intent.destination?.label
        ? `${coordStr}(${intent.destination.label})`
        : coordStr;
      geoUri = `geo:${coordStr}?q=${encodeURIComponent(queryPart)}&z=${defaultZoom}`;
    } else if (destinationLabel) {
      geoUri = `geo:0,0?q=${encodeURIComponent(destinationLabel)}`;
    }
  } else if (intent.kind === 'poi') {
    const label = resolvePrimaryLabel(intent);
    if (intent.coordinates && label) {
      const coordStr = formatCoordinatePair(intent.coordinates);
      geoUri = `geo:${coordStr}?q=${encodeURIComponent(`${coordStr}(${label})`)}&z=${defaultZoom}`;
    } else if (intent.coordinates) {
      const coordStr = formatCoordinatePair(intent.coordinates);
      geoUri = `geo:${coordStr}?q=${encodeURIComponent(coordStr)}&z=${defaultZoom}`;
    } else if (label) {
      geoUri = `geo:0,0?q=${encodeURIComponent(label)}`;
    }
  } else if (intent.kind === 'search') {
    const query = resolvePrimaryLabel(intent) || '';
    const baseCoord = intent.coordinates ? formatCoordinatePair(intent.coordinates) : '0,0';
    geoUri = `geo:${baseCoord}?q=${encodeURIComponent(query)}${intent.zoom ? `&z=${intent.zoom}` : ''}`;
  } else if (intent.coordinates) {
    const coordStr = formatCoordinatePair(intent.coordinates);
    geoUri = `geo:${coordStr}?q=${encodeURIComponent(coordStr)}&z=${defaultZoom}`;
  }

  const osmFallback = buildOpenStreetMapLink(intent).webFallbackUrl;

  return {
    serviceId: 'android-intent',
    displayName: 'Android Map App (geo:)',
    description: 'Opens your default installed Android map app via geo: intent',
    primaryUrl: geoUri,
    webFallbackUrl: osmFallback,
    usesCustomScheme: true
  };
}

/**
 * Generates links for all supported map services for a given `ParsedMapIntent`.
 */
export function buildAllServiceLinks(
  intent: ParsedMapIntent,
  device: DeviceEnvironment = detectDeviceEnvironment()
): Record<MapServiceId, GeneratedServiceLink> {
  return {
    google: buildGoogleMapsLink(intent, device),
    apple: buildAppleMapsLink(intent, device),
    osm: buildOpenStreetMapLink(intent),
    cartes: buildCartesAppLink(intent),
    'android-intent': buildAndroidIntentLink(intent)
  };
}

/**
 * Builds a shareable MapLink URL using the query parameter `?url=...` (plus optional overrides).
 *
 * @param baseAppUrl Base URL of the MapLink web app (e.g., `https://example.com/`).
 * @param targetMapUrl The source map link to wrap.
 * @param extraParams Optional additional query parameters to include in the shareable link.
 */
export function buildShareableMapLinkUrl(
  baseAppUrl: string,
  targetMapUrl: string,
  extraParams?: Record<string, string | number | undefined>
): string {
  const urlObject = new URL(baseAppUrl);
  urlObject.search = '';
  urlObject.hash = '';
  urlObject.searchParams.set('url', targetMapUrl.trim());

  if (extraParams) {
    for (const [key, value] of Object.entries(extraParams)) {
      if (value !== undefined && value !== '') {
        urlObject.searchParams.set(key, String(value));
      }
    }
  }

  return urlObject.toString();
}
