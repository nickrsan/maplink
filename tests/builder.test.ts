import { describe, expect, it } from 'vitest';
import {
  buildAllServiceLinks,
  buildAndroidIntentLink,
  buildAppleMapsLink,
  buildCartesAppLink,
  buildGoogleMapsLink,
  buildOpenStreetMapLink,
  buildShareableMapLinkUrl
} from '../src/core/builder';
import { detectDeviceEnvironment } from '../src/core/device';
import { parseMapUrl } from '../src/core/parser';
import { ParsedMapIntent } from '../src/core/types';

const desktopDevice = detectDeviceEnvironment(
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
);
const iosDevice = detectDeviceEnvironment(
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
);
const androidDevice = detectDeviceEnvironment(
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36'
);

describe('Service URL Builders', () => {
  const samplePoiIntent: ParsedMapIntent = {
    kind: 'poi',
    sourceService: 'google',
    originalUrl: 'https://www.google.com/maps/place/Eiffel+Tower/@48.85837,2.29448,17z',
    placeName: 'Eiffel Tower',
    coordinates: { latitude: 48.85837, longitude: 2.29448 },
    zoom: 17
  };

  it('rewrites POI links with both place name and coordinate fallback across all 4 services + Android intent', () => {
    const links = buildAllServiceLinks(samplePoiIntent, desktopDevice);

    // Google Maps web link includes place name and @lat,lon
    expect(links.google.primaryUrl).toContain('Eiffel%20Tower');
    expect(links.google.primaryUrl).toContain('48.85837,2.29448');
    expect(links.google.usesCustomScheme).toBe(false);

    // Apple Maps web link includes both q=Eiffel+Tower and ll=48.85837,2.29448
    expect(links.apple.primaryUrl).toContain('https://maps.apple.com/?');
    expect(links.apple.primaryUrl).toContain('q=Eiffel+Tower');
    expect(links.apple.primaryUrl).toContain('ll=48.85837%2C2.29448');

    // OpenStreetMap link pins coordinates and preserves query
    expect(links.osm.primaryUrl).toContain('mlat=48.858370');
    expect(links.osm.primaryUrl).toContain('mlon=2.294480');
    expect(links.osm.primaryUrl).toContain('query=Eiffel+Tower');

    // Cartes.app link includes q, lat, lon, and hash
    expect(links.cartes.primaryUrl).toContain('https://cartes.app/?');
    expect(links.cartes.primaryUrl).toContain('q=Eiffel+Tower');
    expect(links.cartes.primaryUrl).toContain('lat=48.858370');
    expect(links.cartes.primaryUrl).toContain('lon=2.294480');

    // Android intent uses geo:lat,lon?q=lat,lon(Name)
    expect(links['android-intent'].primaryUrl).toContain('geo:48.85837,2.29448?q=');
    expect(decodeURIComponent(links['android-intent'].primaryUrl)).toContain(
      '48.85837,2.29448(Eiffel Tower)'
    );
  });

  it('uses mobile app deep schemes on iOS and Android for Google Maps and Apple Maps', () => {
    const googleMobile = buildGoogleMapsLink(samplePoiIntent, iosDevice);
    expect(googleMobile.primaryUrl.startsWith('comgooglemaps://')).toBe(true);
    expect(googleMobile.usesCustomScheme).toBe(true);
    expect(googleMobile.webFallbackUrl.startsWith('https://www.google.com/maps')).toBe(true);

    const appleMobile = buildAppleMapsLink(samplePoiIntent, androidDevice);
    expect(appleMobile.primaryUrl.startsWith('maps://')).toBe(true);
    expect(appleMobile.usesCustomScheme).toBe(true);
    expect(appleMobile.webFallbackUrl.startsWith('https://maps.apple.com/')).toBe(true);
  });

  it('rewrites directions links across all services', () => {
    const directionsIntent: ParsedMapIntent = {
      kind: 'directions',
      sourceService: 'google',
      originalUrl: 'https://www.google.com/maps/dir/48.85837,2.29448/48.86061,2.33764',
      origin: { coordinates: { latitude: 48.85837, longitude: 2.29448 } },
      destination: { coordinates: { latitude: 48.86061, longitude: 2.33764 } },
      travelMode: 'walking'
    };

    const googleLink = buildGoogleMapsLink(directionsIntent, desktopDevice);
    expect(googleLink.primaryUrl).toContain('origin=48.85837%2C2.29448');
    expect(googleLink.primaryUrl).toContain('destination=48.86061%2C2.33764');
    expect(googleLink.primaryUrl).toContain('travelmode=walking');

    const appleLink = buildAppleMapsLink(directionsIntent, desktopDevice);
    expect(appleLink.primaryUrl).toContain('saddr=48.85837%2C2.29448');
    expect(appleLink.primaryUrl).toContain('daddr=48.86061%2C2.33764');
    expect(appleLink.primaryUrl).toContain('dirflg=w');

    const osmLink = buildOpenStreetMapLink(directionsIntent);
    expect(osmLink.primaryUrl).toContain('engine=fossgis_osrm_foot');
    expect(osmLink.primaryUrl).toContain('route=48.85837%2C2.29448%3B48.86061%2C2.33764');

    const cartesLink = buildCartesAppLink(directionsIntent);
    expect(cartesLink.primaryUrl).toContain('from=48.85837%2C2.29448');
    expect(cartesLink.primaryUrl).toContain('to=48.86061%2C2.33764');
    expect(cartesLink.primaryUrl).toContain('mode=walking');

    const androidLink = buildAndroidIntentLink(directionsIntent);
    expect(androidLink.primaryUrl).toContain('geo:48.86061,2.33764');
  });

  it('builds shareable MapLink URLs with query parameter ?url= and optional extra parameters', () => {
    const shareUrl = buildShareableMapLinkUrl(
      'https://username.github.io/maplink/',
      'https://maps.apple.com/?q=Eiffel+Tower&ll=48.85837,2.29448',
      { zoom: 17 }
    );
    expect(shareUrl).toBe(
      'https://username.github.io/maplink/?url=https%3A%2F%2Fmaps.apple.com%2F%3Fq%3DEiffel%2BTower%26ll%3D48.85837%2C2.29448&zoom=17'
    );

    // Ensure the generated shareable URL can be parsed back cleanly
    const unwrapped = parseMapUrl(shareUrl);
    expect(unwrapped?.kind).toBe('poi');
    expect(unwrapped?.placeName).toBe('Eiffel Tower');
  });
});
