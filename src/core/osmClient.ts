import { isValidCoordinates } from './parser';
import { GeoCoordinates, OsmElementReference, ParsedMapIntent } from './types';

/**
 * Shape of a Nominatim lookup/search response item.
 */
interface NominatimPlaceItem {
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
}

/**
 * Resolves an OpenStreetMap element (`node`, `way`, or `relation`) to coordinates and a place name
 * using the public Nominatim `/lookup` API.
 *
 * @param osmElement The OSM element type and ID.
 * @param fetchImpl Optional `fetch` implementation for dependency injection in tests.
 */
export async function lookupOsmElementMetadata(
  osmElement: OsmElementReference,
  fetchImpl: typeof fetch = fetch
): Promise<{ coordinates?: GeoCoordinates; placeName?: string } | null> {
  const typePrefixMap: Record<OsmElementReference['elementType'], string> = {
    node: 'N',
    way: 'W',
    relation: 'R'
  };
  const osmIdToken = `${typePrefixMap[osmElement.elementType]}${osmElement.elementId}`;
  const endpointUrl = `https://nominatim.openstreetmap.org/lookup?osm_ids=${encodeURIComponent(osmIdToken)}&format=jsonv2`;

  try {
    const response = await fetchImpl(endpointUrl, {
      headers: {
        Accept: 'application/json'
      }
    });
    if (!response.ok) {
      return null;
    }

    const items = (await response.json()) as NominatimPlaceItem[];
    if (!Array.isArray(items) || items.length === 0) {
      return null;
    }

    const firstItem = items[0];
    const latitude = firstItem.lat ? Number.parseFloat(firstItem.lat) : Number.NaN;
    const longitude = firstItem.lon ? Number.parseFloat(firstItem.lon) : Number.NaN;
    const coordinates = isValidCoordinates(latitude, longitude)
      ? { latitude, longitude }
      : undefined;

    const placeName =
      firstItem.name ||
      (firstItem.display_name ? firstItem.display_name.split(',')[0].trim() : undefined);

    return {
      coordinates,
      placeName
    };
  } catch {
    return null;
  }
}

/**
 * Resolves a free-form search query or POI name into geographic coordinates
 * using the public Nominatim `/search` API.
 *
 * @param queryText The search query or place name to geocode.
 * @param fetchImpl Optional `fetch` implementation for dependency injection in tests.
 */
export async function geocodePlaceQuery(
  queryText: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ coordinates?: GeoCoordinates; displayName?: string } | null> {
  const trimmedQuery = queryText.trim();
  if (!trimmedQuery) {
    return null;
  }

  const endpointUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(trimmedQuery)}&format=jsonv2&limit=1`;

  try {
    const response = await fetchImpl(endpointUrl, {
      headers: {
        Accept: 'application/json'
      }
    });
    if (!response.ok) {
      return null;
    }

    const items = (await response.json()) as NominatimPlaceItem[];
    if (!Array.isArray(items) || items.length === 0) {
      return null;
    }

    const firstItem = items[0];
    const latitude = firstItem.lat ? Number.parseFloat(firstItem.lat) : Number.NaN;
    const longitude = firstItem.lon ? Number.parseFloat(firstItem.lon) : Number.NaN;
    if (!isValidCoordinates(latitude, longitude)) {
      return null;
    }

    return {
      coordinates: { latitude, longitude },
      displayName: firstItem.name || firstItem.display_name
    };
  } catch {
    return null;
  }
}

/**
 * Enriches a `ParsedMapIntent` with missing coordinates or POI names by querying
 * OpenStreetMap's Nominatim API client-side when necessary.
 *
 * - If the intent references an OSM `node`/`way`/`relation` without coordinates (or with a generic placeholder name),
 *   fetches the element metadata.
 * - If the intent is a `poi` or `search` without coordinates, geocodes the place name / query so the
 *   interactive map preview and coordinate-based services can pinpoint it.
 * - If the intent is `directions` where origin or destination only has a text label, geocodes them for map preview.
 */
export async function enrichMapIntentWithOsm(
  intent: ParsedMapIntent,
  fetchImpl: typeof fetch = fetch
): Promise<ParsedMapIntent> {
  const enriched: ParsedMapIntent = { ...intent };

  // 1. Enrich OSM element (node/way/relation)
  if (enriched.osmElement) {
    const hasPlaceholderName =
      !enriched.placeName ||
      enriched.placeName === `${enriched.osmElement.elementType} #${enriched.osmElement.elementId}`;

    if (!enriched.coordinates || hasPlaceholderName) {
      const osmMetadata = await lookupOsmElementMetadata(enriched.osmElement, fetchImpl);
      if (osmMetadata) {
        if (!enriched.coordinates && osmMetadata.coordinates) {
          enriched.coordinates = osmMetadata.coordinates;
        }
        if (hasPlaceholderName && osmMetadata.placeName) {
          enriched.placeName = osmMetadata.placeName;
        }
      }
    }
  }

  // 2. Enrich POI or Search lacking coordinates
  if (!enriched.coordinates && (enriched.kind === 'poi' || enriched.kind === 'search')) {
    const queryToLookup = enriched.placeName || enriched.address || enriched.searchQuery;
    if (queryToLookup) {
      const geocoded = await geocodePlaceQuery(queryToLookup, fetchImpl);
      if (geocoded?.coordinates) {
        enriched.coordinates = geocoded.coordinates;
      }
    }
  }

  // 3. Enrich Directions endpoints lacking coordinates (for route preview on the interactive map)
  if (enriched.kind === 'directions') {
    if (enriched.origin && !enriched.origin.coordinates && enriched.origin.label) {
      const originGeo = await geocodePlaceQuery(enriched.origin.label, fetchImpl);
      if (originGeo?.coordinates) {
        enriched.origin = {
          ...enriched.origin,
          coordinates: originGeo.coordinates
        };
      }
    }
    if (enriched.destination && !enriched.destination.coordinates && enriched.destination.label) {
      const destGeo = await geocodePlaceQuery(enriched.destination.label, fetchImpl);
      if (destGeo?.coordinates) {
        enriched.destination = {
          ...enriched.destination,
          coordinates: destGeo.coordinates
        };
      }
    }
  }

  return enriched;
}
