import { DeviceEnvironment } from './types';

/**
 * Detects the current device platform from a User-Agent string.
 *
 * Used to determine whether to generate mobile app deep links for Google Maps
 * and Apple Maps, and whether to highlight the Android `geo:` intent option.
 *
 * @param customUserAgent Optional User-Agent string override (useful for unit testing).
 * @returns A structured `DeviceEnvironment` describing mobile, Android, and iOS states.
 */
export function detectDeviceEnvironment(customUserAgent?: string): DeviceEnvironment {
  const userAgentString =
    customUserAgent !== undefined
      ? customUserAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent
        : '';

  const isAndroid = /Android/i.test(userAgentString);
  const isIOS = /iPhone|iPad|iPod/i.test(userAgentString);
  const isMobile = isAndroid || isIOS || /Mobile|Tablet/i.test(userAgentString);

  return {
    isMobile,
    isAndroid,
    isIOS,
    userAgent: userAgentString
  };
}
