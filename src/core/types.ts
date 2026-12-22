/**
 * Core domain types for MapLink.
 *
 * Defines the canonical representation of a parsed map location or route,
 * the supported map services, device environment details, and saved user preferences.
 */

/**
 * Identifiers for the four primary map services plus the Android Map Intent.
 */
export type MapServiceId =
  | 'google'
  | 'apple'
  | 'osm'
  | 'cartes'
  | 'android-intent';

/**
 * High-level categories of map links supported by MapLink.
 */
export type MapLinkKind =
  | 'poi'
  | 'coordinates'
  | 'search'
  | 'directions';

/**
 * Supported travel modes for directions links.
 */
export type TravelMode =
  | 'driving'
  | 'walking'
  | 'cycling'
  | 'transit';

/**
 * Geographic coordinate pair with latitude and longitude in decimal degrees.
 */
export interface GeoCoordinates {
  latitude: number;
  longitude: number;
}

/**
 * OpenStreetMap element reference (used by OpenStreetMap and Cartes.app POI links).
 */
export interface OsmElementReference {
  elementType: 'node' | 'way' | 'relation';
  elementId: string;
}

/**
 * Represents a waypoint (origin or destination) in a directions request.
 */
export interface RouteEndpoint {
  /** Human-readable place name or address, if available. */
  label?: string;
  /** Geographic coordinates of the waypoint, if available. */
  coordinates?: GeoCoordinates;
}

/**
 * Canonical, service-agnostic representation of any supported map link.
 */
export interface ParsedMapIntent {
  /** Which category of map intent this link represents. */
  kind: MapLinkKind;
  /** The map service from which the link originated, or 'unknown' if generic. */
  sourceService: MapServiceId | 'unknown';
  /** The original URL or URI string that was parsed. */
  originalUrl: string;
  /** Primary geographic coordinates (for POI, coordinates, or anchored search). */
  coordinates?: GeoCoordinates;
  /** Map zoom level (typically 1-20), if present in the source link. */
  zoom?: number;
  /** Name of the Point of Interest (for POI links). */
  placeName?: string;
  /** Formatted address string if explicitly provided by the source link. */
  address?: string;
  /** Free-text search query (for search links or POI fallback). */
  searchQuery?: string;
  /** OpenStreetMap element metadata if the source URL references an OSM node/way/relation. */
  osmElement?: OsmElementReference;
  /** Starting point for directions links. */
  origin?: RouteEndpoint;
  /** Ending point for directions links. */
  destination?: RouteEndpoint;
  /** Mode of transportation for directions links. */
  travelMode?: TravelMode;
}

/**
 * Information about the user's current operating system and device category.
 */
export interface DeviceEnvironment {
  isMobile: boolean;
  isAndroid: boolean;
  isIOS: boolean;
  userAgent: string;
}

/**
 * Generated target link details for a specific map service.
 */
export interface GeneratedServiceLink {
  serviceId: MapServiceId;
  displayName: string;
  description: string;
  /** The primary URL/URI to open (uses mobile deep link / app scheme on mobile when applicable). */
  primaryUrl: string;
  /** The standard web fallback URL (always `https://...`). */
  webFallbackUrl: string;
  /** Indicates whether `primaryUrl` uses a custom app scheme (`geo:`, `comgooglemaps://`, `maps://`). */
  usesCustomScheme: boolean;
}

/**
 * User preference stored in `localStorage` for automatic forwarding.
 */
export interface UserRedirectPreference {
  /** The service chosen by the user. */
  preferredService: MapServiceId;
  /** Whether links should automatically redirect without showing the choice screen. */
  alwaysRedirectAutomatically: boolean;
  /** ISO timestamp of when the preference was last updated. */
  updatedAt: string;
}

/**
 * Parsed parameters from the application's own query string (`?url=...`).
 */
export interface IncomingQueryRequest {
  /** The extracted target map URL to translate, if provided. */
  targetMapUrl: string | null;
  /** Optional explicit override for search/POI query (`?q=...`). */
  overrideQuery?: string;
  /** Optional explicit override for latitude (`?lat=...`). */
  overrideLatitude?: number;
  /** Optional explicit override for longitude (`?lon=...`). */
  overrideLongitude?: number;
  /** Optional explicit override for zoom (`?zoom=...`). */
  overrideZoom?: number;
  /** Optional flag to bypass automatic redirection (`?no_redirect=1` or `?choose=1`). */
  bypassAutoRedirect: boolean;
}
