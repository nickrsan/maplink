import { MapServiceId, UserRedirectPreference } from './types';

/**
 * Storage key used in `localStorage` to persist the user's redirect preference.
 */
export const PREFERENCE_STORAGE_KEY = 'maplink_user_redirect_preference_v1';

/**
 * List of valid `MapServiceId` values for validation when reading from `localStorage`.
 */
const VALID_SERVICE_IDS: ReadonlyArray<MapServiceId> = [
  'google',
  'apple',
  'osm',
  'cartes',
  'android-intent'
];

/**
 * Human-readable labels for each `MapServiceId`.
 */
export const SERVICE_DISPLAY_NAMES: Record<MapServiceId, string> = {
  google: 'Google Maps',
  apple: 'Apple Maps',
  osm: 'OpenStreetMap',
  cartes: 'Cartes.app',
  'android-intent': 'Android Map App (geo:)'
};

/**
 * Type guard verifying if an arbitrary string is a valid `MapServiceId`.
 */
export function isValidMapServiceId(candidate: unknown): candidate is MapServiceId {
  return (
    typeof candidate === 'string' &&
    (VALID_SERVICE_IDS as ReadonlyArray<string>).includes(candidate)
  );
}

/**
 * Loads the user's saved redirect preference from `localStorage`, if present and valid.
 *
 * @param storage Optional custom `Storage` implementation (defaults to `window.localStorage`).
 * @returns The saved `UserRedirectPreference`, or `null` if none is stored.
 */
export function loadUserRedirectPreference(
  storage: Storage | undefined = typeof window !== 'undefined' ? window.localStorage : undefined
): UserRedirectPreference | null {
  if (!storage) {
    return null;
  }

  try {
    const serialized = storage.getItem(PREFERENCE_STORAGE_KEY);
    if (!serialized) {
      return null;
    }

    const parsed = JSON.parse(serialized) as Partial<UserRedirectPreference>;
    if (
      !parsed ||
      !isValidMapServiceId(parsed.preferredService) ||
      typeof parsed.alwaysRedirectAutomatically !== 'boolean'
    ) {
      return null;
    }

    return {
      preferredService: parsed.preferredService,
      alwaysRedirectAutomatically: parsed.alwaysRedirectAutomatically,
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString()
    };
  } catch {
    return null;
  }
}

/**
 * Saves the user's preferred map service and automatic redirect toggle to `localStorage`.
 *
 * @param preferredService The chosen map service identifier.
 * @param alwaysRedirectAutomatically Whether future links should auto-redirect immediately.
 * @param storage Optional custom `Storage` implementation.
 */
export function saveUserRedirectPreference(
  preferredService: MapServiceId,
  alwaysRedirectAutomatically: boolean,
  storage: Storage | undefined = typeof window !== 'undefined' ? window.localStorage : undefined
): UserRedirectPreference {
  const preferenceRecord: UserRedirectPreference = {
    preferredService,
    alwaysRedirectAutomatically,
    updatedAt: new Date().toISOString()
  };

  if (storage) {
    try {
      storage.setItem(PREFERENCE_STORAGE_KEY, JSON.stringify(preferenceRecord));
    } catch {
      // Ignore storage quota or private browsing errors gracefully
    }
  }

  return preferenceRecord;
}

/**
 * Clears any saved redirect preference from `localStorage`.
 *
 * @param storage Optional custom `Storage` implementation.
 */
export function clearUserRedirectPreference(
  storage: Storage | undefined = typeof window !== 'undefined' ? window.localStorage : undefined
): void {
  if (!storage) {
    return;
  }

  try {
    storage.removeItem(PREFERENCE_STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}
