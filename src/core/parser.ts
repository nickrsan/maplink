import {
  GeoCoordinates,
  IncomingQueryRequest,
  OsmElementReference,
  ParsedMapIntent,
  RouteEndpoint,
  TravelMode
} from './types';

/**
 * Validates that latitude and longitude numbers fall within valid geographic bounds.
 */
export function isValidCoordinates(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

/**
 * Parses a "lat,lon" string into a `GeoCoordinates` object if valid.
 */
export function parseCoordinatePair(rawPair: string | null | undefined): GeoCoordinates | undefined {
  if (!rawPair) {
    return undefined;
  }
  const trimmedPair = decodeURIComponent(rawPair).trim();
  const coordinateMatch = trimmedPair.match(/^(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)$/);
  if (!coordinateMatch) {
    return undefined;
  }
  const latitude = Number.parseFloat(coordinateMatch[1]);
  const longitude = Number.parseFloat(coordinateMatch[2]);
  if (!isValidCoordinates(latitude, longitude)) {
    return undefined;
  }
  return { latitude, longitude };
}

/**
 * Parses a route endpoint string which may be either a coordinate pair ("48.858,2.294")
 * or a human-readable place/address label ("Seattle, WA").
 */
export function parseRouteEndpoint(rawEndpoint: string | null | undefined): RouteEndpoint | undefined {
  if (!rawEndpoint) {
    return undefined;
  }
  const decodedEndpoint = decodeURIComponent(rawEndpoint.replace(/\+/g, ' ')).trim();
  if (!decodedEndpoint) {
    return undefined;
  }
  const coordinates = parseCoordinatePair(decodedEndpoint);
  if (coordinates) {
    return { coordinates };
  }
  return { label: decodedEndpoint };
}

/**
 * Normalizes a human-readable label extracted from a URL path segment or query string.
 */
function cleanPlaceLabel(rawSegment: string): string {
  try {
    return decodeURIComponent(rawSegment.replace(/\+/g, ' ')).trim();
  } catch {
    return rawSegment.replace(/\+/g, ' ').trim();
  }
}

/**
 * Extracts the incoming MapLink query request from a browser search query string (`?url=...`).
 *
 * Handles both percent-encoded `?url=https%3A%2F%2F...` and unencoded query parameters
 * where a user manually prepended `https://site.com/?url=https://maps.google.com/?q=foo&ll=1,2`.
 */
export function parseIncomingQuerySearch(windowSearch: string): IncomingQueryRequest {
  const normalizedSearch = windowSearch.startsWith('?') ? windowSearch.slice(1) : windowSearch;
  const searchParams = new URLSearchParams(normalizedSearch);

  const bypassAutoRedirect =
    searchParams.get('no_redirect') === '1' ||
    searchParams.get('no_redirect') === 'true' ||
    searchParams.get('choose') === '1' ||
    searchParams.get('choose') === 'true';

  const overrideQuery = searchParams.get('q') || undefined;
  const rawLat = searchParams.get('lat');
  const rawLon = searchParams.get('lon') ?? searchParams.get('lng');
  const rawZoom = searchParams.get('zoom') ?? searchParams.get('z');

  const overrideLatitude = rawLat !== null && rawLat !== '' ? Number.parseFloat(rawLat) : undefined;
  const overrideLongitude = rawLon !== null && rawLon !== '' ? Number.parseFloat(rawLon) : undefined;
  const overrideZoom = rawZoom !== null && rawZoom !== '' ? Number.parseFloat(rawZoom) : undefined;

  let targetMapUrl: string | null = null;

  // Check if `?url=` was passed unencoded with additional `&` parameters belonging to the inner URL.
  const rawUrlParamMatch = normalizedSearch.match(/(?:^|&)url=([^&]+(?:&.*)?)/);
  const standardUrlParam = searchParams.get('url');

  if (standardUrlParam) {
    // If the raw `url=` value was NOT percent-encoded (contains `://`) and there are trailing `&` params
    // that are not MapLink's own control parameters, reconstruct the full inner URL.
    if (
      rawUrlParamMatch &&
      rawUrlParamMatch[1].includes('://') &&
      !rawUrlParamMatch[1].startsWith('http%3A') &&
      !rawUrlParamMatch[1].startsWith('https%3A')
    ) {
      // Strip MapLink-specific control params from the end if present
      const rawCandidate = rawUrlParamMatch[1]
        .replace(/&(no_redirect|choose)=(1|true|0|false)/g, '');
      try {
        targetMapUrl = decodeURIComponent(rawCandidate).trim();
      } catch {
        targetMapUrl = rawCandidate.trim();
      }
    } else {
      targetMapUrl = standardUrlParam.trim();
    }
  }

  return {
    targetMapUrl,
    overrideQuery,
    overrideLatitude: Number.isFinite(overrideLatitude) ? overrideLatitude : undefined,
    overrideLongitude: Number.isFinite(overrideLongitude) ? overrideLongitude : undefined,
    overrideZoom: Number.isFinite(overrideZoom) ? overrideZoom : undefined,
    bypassAutoRedirect
  };
}

/**
 * Parses an Android `geo:` or `comgooglemaps://` or `maps://` custom URI into a `ParsedMapIntent`.
 */
function parseCustomSchemeUri(rawUri: string): ParsedMapIntent | null {
  const trimmedUri = rawUri.trim();

  if (trimmedUri.toLowerCase().startsWith('geo:')) {
    const withoutScheme = trimmedUri.slice(4);
    const [pathPart, queryPart = ''] = withoutScheme.split('?');
    const queryParams = new URLSearchParams(queryPart);
    const baseCoordinates = parseCoordinatePair(pathPart);
    const hasNonZeroBase =
      baseCoordinates !== undefined &&
      (baseCoordinates.latitude !== 0 || baseCoordinates.longitude !== 0);

    const rawZoom = queryParams.get('z');
    const zoom = rawZoom ? Number.parseFloat(rawZoom) : undefined;
    const rawQuery = queryParams.get('q');

    if (rawQuery) {
      const cleanedQuery = cleanPlaceLabel(rawQuery);
      // Match `lat,lon(Place Name)` pattern common in Android geo intents
      const labeledCoordMatch = cleanedQuery.match(
        /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\((.+)\)$/
      );
      if (labeledCoordMatch) {
        const latitude = Number.parseFloat(labeledCoordMatch[1]);
        const longitude = Number.parseFloat(labeledCoordMatch[2]);
        const placeName = labeledCoordMatch[3].trim();
        if (isValidCoordinates(latitude, longitude)) {
          return {
            kind: 'poi',
            sourceService: 'android-intent',
            originalUrl: trimmedUri,
            placeName,
            coordinates: { latitude, longitude },
            zoom
          };
        }
      }

      const queryCoordinates = parseCoordinatePair(cleanedQuery);
      if (queryCoordinates) {
        return {
          kind: 'coordinates',
          sourceService: 'android-intent',
          originalUrl: trimmedUri,
          coordinates: queryCoordinates,
          zoom
        };
      }

      if (hasNonZeroBase) {
        return {
          kind: 'poi',
          sourceService: 'android-intent',
          originalUrl: trimmedUri,
          placeName: cleanedQuery,
          coordinates: baseCoordinates,
          zoom
        };
      }

      return {
        kind: 'search',
        sourceService: 'android-intent',
        originalUrl: trimmedUri,
        searchQuery: cleanedQuery,
        zoom
      };
    }

    if (hasNonZeroBase && baseCoordinates) {
      return {
        kind: 'coordinates',
        sourceService: 'android-intent',
        originalUrl: trimmedUri,
        coordinates: baseCoordinates,
        zoom
      };
    }
  }

  if (trimmedUri.toLowerCase().startsWith('comgooglemaps://')) {
    const queryIndex = trimmedUri.indexOf('?');
    const queryString = queryIndex >= 0 ? trimmedUri.slice(queryIndex) : '';
    const syntheticHttpUrl = `https://www.google.com/maps${queryString}`;
    return parseGoogleMapsUrl(new URL(syntheticHttpUrl), trimmedUri);
  }

  if (trimmedUri.toLowerCase().startsWith('maps://')) {
    const rest = trimmedUri.slice('maps://'.length).replace(/^maps\.apple\.com\/?/i, '');
    const syntheticAppleUrl = `https://maps.apple.com/${rest.startsWith('?') ? rest : `?${rest}`}`;
    return parseAppleMapsUrl(new URL(syntheticAppleUrl), trimmedUri);
  }

  return null;
}

/**
 * Parses Google Maps travel mode strings or data flags into canonical `TravelMode`.
 */
function parseGoogleTravelMode(urlObject: URL): TravelMode | undefined {
  const modeParam = (
    urlObject.searchParams.get('travelmode') ||
    urlObject.searchParams.get('dirflg') ||
    ''
  ).toLowerCase();

  if (modeParam === 'driving' || modeParam === 'd' || modeParam === 'car') {
    return 'driving';
  }
  if (modeParam === 'walking' || modeParam === 'w' || modeParam === 'foot') {
    return 'walking';
  }
  if (modeParam === 'bicycling' || modeParam === 'b' || modeParam === 'bike' || modeParam === 'cycling') {
    return 'cycling';
  }
  if (modeParam === 'transit' || modeParam === 'r') {
    return 'transit';
  }

  // Check `!3e` flag inside Google Maps `/data=` path segment:
  // !3e0 = driving, !3e1 = bicycling, !3e2 = walking, !3e3 = transit
  const dataModeMatch = urlObject.pathname.match(/!3e([0123])/);
  if (dataModeMatch) {
    switch (dataModeMatch[1]) {
      case '0':
        return 'driving';
      case '1':
        return 'cycling';
      case '2':
        return 'walking';
      case '3':
        return 'transit';
    }
  }

  return undefined;
}

/**
 * Extracts coordinates and zoom from a Google Maps URL path or query parameters.
 * Prefers exact pin coordinates (`!3d<lat>!4d<lon>`) over viewport center (`@<lat>,<lon>,<zoom>z`).
 */
function extractGoogleCoordinatesAndZoom(urlObject: URL): {
  coordinates?: GeoCoordinates;
  zoom?: number;
} {
  let coordinates: GeoCoordinates | undefined;
  let zoom: number | undefined;

  // 1. Check viewport `@lat,lon,zoomz` in pathname
  const viewportMatch = urlObject.pathname.match(
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/
  );
  if (viewportMatch) {
    const lat = Number.parseFloat(viewportMatch[1]);
    const lon = Number.parseFloat(viewportMatch[2]);
    if (isValidCoordinates(lat, lon)) {
      coordinates = { latitude: lat, longitude: lon };
    }
    if (viewportMatch[3]) {
      zoom = Math.round(Number.parseFloat(viewportMatch[3]));
    }
  }

  // 2. Check exact pin coordinates `!3d<lat>!4d<lon>` in pathname (overrides viewport center for POIs)
  const exactPinMatches = [
    ...urlObject.pathname.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)
  ];
  if (exactPinMatches.length > 0) {
    const lastPinMatch = exactPinMatches[exactPinMatches.length - 1];
    const pinLat = Number.parseFloat(lastPinMatch[1]);
    const pinLon = Number.parseFloat(lastPinMatch[2]);
    if (isValidCoordinates(pinLat, pinLon)) {
      coordinates = { latitude: pinLat, longitude: pinLon };
    }
  }

  // 3. Check `ll` or `center` query parameters
  const queryCoord =
    parseCoordinatePair(urlObject.searchParams.get('ll')) ||
    parseCoordinatePair(urlObject.searchParams.get('center'));
  if (!coordinates && queryCoord) {
    coordinates = queryCoord;
  }

  const queryZoom = urlObject.searchParams.get('z') || urlObject.searchParams.get('zoom');
  if (!zoom && queryZoom) {
    const parsedZoom = Number.parseFloat(queryZoom);
    if (Number.isFinite(parsedZoom)) {
      zoom = Math.round(parsedZoom);
    }
  }

  return { coordinates, zoom };
}

/**
 * Parses a Google Maps URL into a canonical `ParsedMapIntent`.
 */
function parseGoogleMapsUrl(urlObject: URL, originalUrl: string): ParsedMapIntent | null {
  const { coordinates, zoom } = extractGoogleCoordinatesAndZoom(urlObject);
  const path = urlObject.pathname;

  // 1. Directions via query parameters (`?origin=...&destination=...` or `?saddr=...&daddr=...`)
  const originParam = urlObject.searchParams.get('origin') || urlObject.searchParams.get('saddr');
  const destinationParam =
    urlObject.searchParams.get('destination') || urlObject.searchParams.get('daddr');
  if (originParam || destinationParam) {
    return {
      kind: 'directions',
      sourceService: 'google',
      originalUrl,
      origin: parseRouteEndpoint(originParam),
      destination: parseRouteEndpoint(destinationParam),
      travelMode: parseGoogleTravelMode(urlObject),
      coordinates,
      zoom
    };
  }

  // 2. Directions via path (`/maps/dir/<origin>/<destination>/...`)
  if (path.includes('/maps/dir/')) {
    const afterDir = path.split('/maps/dir/')[1] || '';
    const rawSegments = afterDir
      .split('/')
      .filter((segment) => segment.length > 0 && !segment.startsWith('@') && !segment.startsWith('data='));

    if (rawSegments.length >= 2) {
      const originSegment = rawSegments[0];
      const destinationSegment = rawSegments[1];
      return {
        kind: 'directions',
        sourceService: 'google',
        originalUrl,
        origin: originSegment === "''" || originSegment === 'Current+Location'
          ? undefined
          : parseRouteEndpoint(originSegment),
        destination: parseRouteEndpoint(destinationSegment),
        travelMode: parseGoogleTravelMode(urlObject),
        coordinates,
        zoom
      };
    }
  }

  // 3. Place / POI via path (`/maps/place/<Place+Name>/...`)
  if (path.includes('/maps/place/')) {
    const afterPlace = path.split('/maps/place/')[1] || '';
    const firstSegment = afterPlace.split('/')[0] || '';
    const decodedSegment = cleanPlaceLabel(firstSegment);
    const segmentCoordinates = parseCoordinatePair(decodedSegment);

    if (segmentCoordinates && !coordinates) {
      return {
        kind: 'coordinates',
        sourceService: 'google',
        originalUrl,
        coordinates: segmentCoordinates,
        zoom
      };
    }

    if (decodedSegment && !segmentCoordinates) {
      return {
        kind: 'poi',
        sourceService: 'google',
        originalUrl,
        placeName: decodedSegment,
        coordinates,
        zoom
      };
    }
  }

  // 4. Search via path (`/maps/search/<Query>/...`) or query params (`?query=...` or `?q=...`)
  if (path.includes('/maps/search/')) {
    const afterSearch = path.split('/maps/search/')[1] || '';
    const firstSegment = afterSearch.split('/')[0] || '';
    const searchSegment =
      firstSegment && !firstSegment.startsWith('@') ? cleanPlaceLabel(firstSegment) : '';
    const queryParam =
      urlObject.searchParams.get('query') || urlObject.searchParams.get('q') || searchSegment;

    if (queryParam) {
      const cleanedQuery = cleanPlaceLabel(queryParam);
      const queryCoords = parseCoordinatePair(cleanedQuery);
      if (queryCoords) {
        return {
          kind: 'coordinates',
          sourceService: 'google',
          originalUrl,
          coordinates: queryCoords,
          zoom
        };
      }
      return {
        kind: 'search',
        sourceService: 'google',
        originalUrl,
        searchQuery: cleanedQuery,
        coordinates,
        zoom
      };
    }
  }

  const rawQueryParam = urlObject.searchParams.get('q') || urlObject.searchParams.get('query');
  if (rawQueryParam) {
    const cleanedQuery = cleanPlaceLabel(rawQueryParam);
    // Check `lat,lon (Label)` format
    const labeledMatch = cleanedQuery.match(
      /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\((.+)\)$/
    );
    if (labeledMatch) {
      const lat = Number.parseFloat(labeledMatch[1]);
      const lon = Number.parseFloat(labeledMatch[2]);
      if (isValidCoordinates(lat, lon)) {
        return {
          kind: 'poi',
          sourceService: 'google',
          originalUrl,
          placeName: labeledMatch[3].trim(),
          coordinates: { latitude: lat, longitude: lon },
          zoom
        };
      }
    }

    const queryAsCoords = parseCoordinatePair(cleanedQuery);
    if (queryAsCoords) {
      return {
        kind: 'coordinates',
        sourceService: 'google',
        originalUrl,
        coordinates: queryAsCoords,
        zoom
      };
    }

    if (coordinates) {
      return {
        kind: 'poi',
        sourceService: 'google',
        originalUrl,
        placeName: cleanedQuery,
        coordinates,
        zoom
      };
    }

    return {
      kind: 'search',
      sourceService: 'google',
      originalUrl,
      searchQuery: cleanedQuery,
      zoom
    };
  }

  // 5. Pure coordinates
  if (coordinates) {
    return {
      kind: 'coordinates',
      sourceService: 'google',
      originalUrl,
      coordinates,
      zoom
    };
  }

  return null;
}

/**
 * Parses an Apple Maps URL (`https://maps.apple.com/...` or `https://beta.maps.apple.com/...`)
 * into a canonical `ParsedMapIntent`.
 */
function parseAppleMapsUrl(urlObject: URL, originalUrl: string): ParsedMapIntent | null {
  const params = urlObject.searchParams;

  const rawZoom = params.get('z');
  const zoom = rawZoom && Number.isFinite(Number.parseFloat(rawZoom))
    ? Math.round(Number.parseFloat(rawZoom))
    : undefined;

  const coordinates =
    parseCoordinatePair(params.get('ll')) ||
    parseCoordinatePair(params.get('sll')) ||
    parseCoordinatePair(params.get('center'));

  // 1. Directions (`saddr` / `daddr`)
  const saddr = params.get('saddr');
  const daddr = params.get('daddr');
  if (saddr || daddr) {
    const dirflg = (params.get('dirflg') || '').toLowerCase();
    let travelMode: TravelMode | undefined;
    if (dirflg === 'd') travelMode = 'driving';
    else if (dirflg === 'w') travelMode = 'walking';
    else if (dirflg === 'r') travelMode = 'transit';
    else if (dirflg === 'c' || dirflg === 'b') travelMode = 'cycling';

    return {
      kind: 'directions',
      sourceService: 'apple',
      originalUrl,
      origin: parseRouteEndpoint(saddr),
      destination: parseRouteEndpoint(daddr),
      travelMode,
      coordinates,
      zoom
    };
  }

  // 2. POI or Search (`q`, `address`, `name`)
  const query = params.get('q') || params.get('name');
  const address = params.get('address');

  if (query || address) {
    const primaryLabel = cleanPlaceLabel(query || address || '');
    const queryCoords = parseCoordinatePair(primaryLabel);

    if (queryCoords && !address) {
      return {
        kind: 'coordinates',
        sourceService: 'apple',
        originalUrl,
        coordinates: queryCoords,
        zoom
      };
    }

    // If Apple Maps link includes coordinates (`ll`), an `address`, or a `auid`/`place-id`, treat as a POI
    if (coordinates || address || params.has('auid') || params.has('place-id')) {
      return {
        kind: 'poi',
        sourceService: 'apple',
        originalUrl,
        placeName: query ? cleanPlaceLabel(query) : cleanPlaceLabel(address || ''),
        address: address ? cleanPlaceLabel(address) : undefined,
        coordinates,
        zoom
      };
    }

    return {
      kind: 'search',
      sourceService: 'apple',
      originalUrl,
      searchQuery: primaryLabel,
      zoom
    };
  }

  // 3. Pure coordinates
  if (coordinates) {
    return {
      kind: 'coordinates',
      sourceService: 'apple',
      originalUrl,
      coordinates,
      zoom
    };
  }

  return null;
}

/**
 * Extracts `#map=zoom/lat/lon` or `#zoom/lat/lon` hash coordinates used by OpenStreetMap and Cartes.app.
 */
function parseOsmStyleHash(hashString: string): {
  coordinates?: GeoCoordinates;
  zoom?: number;
} {
  if (!hashString) {
    return {};
  }
  const hashMatch = hashString.match(
    /#(?:map=)?(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/
  );
  if (!hashMatch) {
    return {};
  }
  const zoom = Math.round(Number.parseFloat(hashMatch[1]));
  const latitude = Number.parseFloat(hashMatch[2]);
  const longitude = Number.parseFloat(hashMatch[3]);
  if (!isValidCoordinates(latitude, longitude)) {
    return {};
  }
  return {
    coordinates: { latitude, longitude },
    zoom: Number.isFinite(zoom) ? zoom : undefined
  };
}

/**
 * Extracts OSM `node/<id>`, `way/<id>`, or `relation/<id>` from a URL pathname or query parameter.
 */
function extractOsmElement(urlObject: URL): OsmElementReference | undefined {
  const pathMatch = urlObject.pathname.match(/\/(node|way|relation)\/(\d+)/i);
  if (pathMatch) {
    return {
      elementType: pathMatch[1].toLowerCase() as 'node' | 'way' | 'relation',
      elementId: pathMatch[2]
    };
  }

  for (const elementType of ['node', 'way', 'relation'] as const) {
    const paramValue = urlObject.searchParams.get(elementType);
    if (paramValue && /^\d+$/.test(paramValue)) {
      return {
        elementType,
        elementId: paramValue
      };
    }
  }

  // Cartes.app sometimes uses `osm_id` or `id=node/123` or `element=way/123`
  const combinedId =
    urlObject.searchParams.get('id') || urlObject.searchParams.get('element') || '';
  const combinedMatch = combinedId.match(/^(node|way|relation)[/:](\d+)$/i);
  if (combinedMatch) {
    return {
      elementType: combinedMatch[1].toLowerCase() as 'node' | 'way' | 'relation',
      elementId: combinedMatch[2]
    };
  }

  return undefined;
}

/**
 * Parses an OpenStreetMap URL (`https://www.openstreetmap.org/...` or `https://osm.org/...`)
 * into a canonical `ParsedMapIntent`.
 */
function parseOpenStreetMapUrl(urlObject: URL, originalUrl: string): ParsedMapIntent | null {
  const params = urlObject.searchParams;
  const hashData = parseOsmStyleHash(urlObject.hash);

  const markerLat = params.get('mlat') ?? params.get('lat');
  const markerLon = params.get('mlon') ?? params.get('lon');
  let coordinates = hashData.coordinates;

  if (markerLat !== null && markerLon !== null) {
    const parsedLat = Number.parseFloat(markerLat);
    const parsedLon = Number.parseFloat(markerLon);
    if (isValidCoordinates(parsedLat, parsedLon)) {
      coordinates = { latitude: parsedLat, longitude: parsedLon };
    }
  }

  const rawZoomParam = params.get('zoom');
  const zoom =
    rawZoomParam && Number.isFinite(Number.parseFloat(rawZoomParam))
      ? Math.round(Number.parseFloat(rawZoomParam))
      : hashData.zoom;

  // 1. Directions (`/directions?route=lat1,lon1;lat2,lon2&engine=...`)
  if (urlObject.pathname.includes('/directions') || params.has('route')) {
    const routeParam = params.get('route') || '';
    const [rawOrigin, rawDestination] = routeParam.split(';');
    const engineParam = (params.get('engine') || '').toLowerCase();

    let travelMode: TravelMode | undefined;
    if (engineParam.includes('car') || engineParam.includes('driving')) {
      travelMode = 'driving';
    } else if (engineParam.includes('foot') || engineParam.includes('walk')) {
      travelMode = 'walking';
    } else if (engineParam.includes('bike') || engineParam.includes('bicycle') || engineParam.includes('cycling')) {
      travelMode = 'cycling';
    }

    return {
      kind: 'directions',
      sourceService: 'osm',
      originalUrl,
      origin: parseRouteEndpoint(rawOrigin),
      destination: parseRouteEndpoint(rawDestination),
      travelMode,
      coordinates,
      zoom
    };
  }

  // 2. Search (`/search?query=...`)
  const searchQuery = params.get('query') || params.get('q');
  if (urlObject.pathname.includes('/search') || searchQuery) {
    if (searchQuery) {
      const cleanedQuery = cleanPlaceLabel(searchQuery);
      const queryCoords = parseCoordinatePair(cleanedQuery);
      if (queryCoords) {
        return {
          kind: 'coordinates',
          sourceService: 'osm',
          originalUrl,
          coordinates: queryCoords,
          zoom
        };
      }
      return {
        kind: coordinates ? 'poi' : 'search',
        sourceService: 'osm',
        originalUrl,
        placeName: coordinates ? cleanedQuery : undefined,
        searchQuery: cleanedQuery,
        coordinates,
        zoom
      };
    }
  }

  // 3. OSM Element (`node`, `way`, `relation`) representing a POI
  const osmElement = extractOsmElement(urlObject);
  if (osmElement) {
    return {
      kind: 'poi',
      sourceService: 'osm',
      originalUrl,
      placeName: `${osmElement.elementType} #${osmElement.elementId}`,
      osmElement,
      coordinates,
      zoom
    };
  }

  // 4. Coordinates
  if (coordinates) {
    return {
      kind: 'coordinates',
      sourceService: 'osm',
      originalUrl,
      coordinates,
      zoom
    };
  }

  return null;
}

/**
 * Parses a Cartes.app URL (`https://cartes.app/...`) into a canonical `ParsedMapIntent`.
 */
function parseCartesAppUrl(urlObject: URL, originalUrl: string): ParsedMapIntent | null {
  const params = urlObject.searchParams;
  const hashData = parseOsmStyleHash(urlObject.hash);

  const rawLat = params.get('lat') ?? params.get('mlat');
  const rawLon = params.get('lon') ?? params.get('lng') ?? params.get('mlon');
  let coordinates = hashData.coordinates;

  if (rawLat !== null && rawLon !== null) {
    const parsedLat = Number.parseFloat(rawLat);
    const parsedLon = Number.parseFloat(rawLon);
    if (isValidCoordinates(parsedLat, parsedLon)) {
      coordinates = { latitude: parsedLat, longitude: parsedLon };
    }
  }

  const rawZoom = params.get('zoom') ?? params.get('z');
  const zoom =
    rawZoom && Number.isFinite(Number.parseFloat(rawZoom))
      ? Math.round(Number.parseFloat(rawZoom))
      : hashData.zoom;

  // 1. Directions (`from` & `to`, or `origin` & `destination`, or `route`)
  const fromParam = params.get('from') || params.get('origin') || params.get('depart');
  const toParam = params.get('to') || params.get('destination') || params.get('arrivee');
  const routeParam = params.get('route');

  if (fromParam || toParam || routeParam) {
    let origin = parseRouteEndpoint(fromParam);
    let destination = parseRouteEndpoint(toParam);
    if (routeParam && (!origin || !destination)) {
      const [rawOrigin, rawDest] = routeParam.split(';');
      origin = origin || parseRouteEndpoint(rawOrigin);
      destination = destination || parseRouteEndpoint(rawDest);
    }

    const modeParam = (params.get('mode') || params.get('profile') || '').toLowerCase();
    let travelMode: TravelMode | undefined;
    if (modeParam.includes('car') || modeParam.includes('driv')) travelMode = 'driving';
    else if (modeParam.includes('walk') || modeParam.includes('foot') || modeParam.includes('pieton')) travelMode = 'walking';
    else if (modeParam.includes('bike') || modeParam.includes('cycl') || modeParam.includes('velo')) travelMode = 'cycling';
    else if (modeParam.includes('transit') || modeParam.includes('bus') || modeParam.includes('train')) travelMode = 'transit';

    return {
      kind: 'directions',
      sourceService: 'cartes',
      originalUrl,
      origin,
      destination,
      travelMode,
      coordinates,
      zoom
    };
  }

  // 2. OSM Element / POI or query
  const osmElement = extractOsmElement(urlObject);
  const queryParam = params.get('q') || params.get('query') || params.get('name');

  if (osmElement) {
    const cleanedName = queryParam
      ? cleanPlaceLabel(queryParam)
      : `${osmElement.elementType} #${osmElement.elementId}`;
    return {
      kind: 'poi',
      sourceService: 'cartes',
      originalUrl,
      placeName: cleanedName,
      osmElement,
      coordinates,
      zoom
    };
  }

  if (queryParam) {
    const cleanedQuery = cleanPlaceLabel(queryParam);
    const queryCoords = parseCoordinatePair(cleanedQuery);
    if (queryCoords) {
      return {
        kind: 'coordinates',
        sourceService: 'cartes',
        originalUrl,
        coordinates: queryCoords,
        zoom
      };
    }

    if (coordinates) {
      return {
        kind: 'poi',
        sourceService: 'cartes',
        originalUrl,
        placeName: cleanedQuery,
        coordinates,
        zoom
      };
    }

    return {
      kind: 'search',
      sourceService: 'cartes',
      originalUrl,
      searchQuery: cleanedQuery,
      zoom
    };
  }

  // 3. Coordinates
  if (coordinates) {
    return {
      kind: 'coordinates',
      sourceService: 'cartes',
      originalUrl,
      coordinates,
      zoom
    };
  }

  return null;
}

/**
 * Parses any supported map URL or URI into a normalized `ParsedMapIntent`.
 *
 * Also supports unwrapping a MapLink URL itself (if a user pastes a `?url=...` MapLink
 * into the converter input).
 *
 * @param rawInputUrl The URL or URI string to parse.
 * @returns `ParsedMapIntent` if recognized, or `null` if invalid/unsupported.
 */
export function parseMapUrl(rawInputUrl: string): ParsedMapIntent | null {
  if (!rawInputUrl || typeof rawInputUrl !== 'string') {
    return null;
  }

  const trimmedInput = rawInputUrl.trim();
  if (!trimmedInput) {
    return null;
  }

  // 1. Check custom mobile/intent URI schemes (`geo:`, `comgooglemaps://`, `maps://`)
  const customSchemeResult = parseCustomSchemeUri(trimmedInput);
  if (customSchemeResult) {
    return customSchemeResult;
  }

  // 2. Check if raw input is a bare coordinate pair (e.g., "48.85837, 2.29448")
  const directCoords = parseCoordinatePair(trimmedInput);
  if (directCoords) {
    return {
      kind: 'coordinates',
      sourceService: 'unknown',
      originalUrl: trimmedInput,
      coordinates: directCoords
    };
  }

  // 3. Parse standard HTTP/HTTPS URL
  let urlObject: URL;
  try {
    const normalizedHttp = /^https?:\/\//i.test(trimmedInput)
      ? trimmedInput
      : `https://${trimmedInput}`;
    urlObject = new URL(normalizedHttp);
  } catch {
    return null;
  }

  // If the user pasted a MapLink wrapper URL that itself has `?url=...`, unwrap it once
  const nestedUrlParam = urlObject.searchParams.get('url');
  if (nestedUrlParam && nestedUrlParam !== trimmedInput) {
    const unwrapped = parseMapUrl(nestedUrlParam);
    if (unwrapped) {
      return applyQueryOverrides(unwrapped, parseIncomingQuerySearch(urlObject.search));
    }
  }

  const hostname = urlObject.hostname.toLowerCase();

  if (
    hostname.includes('google.') ||
    hostname === 'goo.gl' ||
    hostname === 'maps.app.goo.gl'
  ) {
    return parseGoogleMapsUrl(urlObject, trimmedInput);
  }

  if (hostname.endsWith('apple.com')) {
    return parseAppleMapsUrl(urlObject, trimmedInput);
  }

  if (hostname.includes('openstreetmap.org') || hostname === 'osm.org') {
    return parseOpenStreetMapUrl(urlObject, trimmedInput);
  }

  if (hostname.includes('cartes.app')) {
    return parseCartesAppUrl(urlObject, trimmedInput);
  }

  return null;
}

/**
 * Applies optional query parameter overrides (`?q=...&lat=...&lon=...&zoom=...`)
 * from the MapLink URL onto an existing `ParsedMapIntent`.
 */
export function applyQueryOverrides(
  intent: ParsedMapIntent,
  incomingRequest: IncomingQueryRequest
): ParsedMapIntent {
  const updatedIntent: ParsedMapIntent = { ...intent };

  if (
    incomingRequest.overrideLatitude !== undefined &&
    incomingRequest.overrideLongitude !== undefined &&
    isValidCoordinates(incomingRequest.overrideLatitude, incomingRequest.overrideLongitude)
  ) {
    updatedIntent.coordinates = {
      latitude: incomingRequest.overrideLatitude,
      longitude: incomingRequest.overrideLongitude
    };
  }

  if (incomingRequest.overrideZoom !== undefined && Number.isFinite(incomingRequest.overrideZoom)) {
    updatedIntent.zoom = Math.round(incomingRequest.overrideZoom);
  }

  if (incomingRequest.overrideQuery) {
    if (updatedIntent.kind === 'poi' || updatedIntent.coordinates) {
      updatedIntent.kind = 'poi';
      updatedIntent.placeName = incomingRequest.overrideQuery;
    } else {
      updatedIntent.searchQuery = incomingRequest.overrideQuery;
    }
  }

  return updatedIntent;
}
