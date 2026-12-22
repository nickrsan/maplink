import { describe, expect, it } from 'vitest';
import {
  applyQueryOverrides,
  isValidCoordinates,
  parseCoordinatePair,
  parseIncomingQuerySearch,
  parseMapUrl
} from '../src/core/parser';

describe('Coordinate validation & parsing', () => {
  it('validates geographic coordinate bounds', () => {
    expect(isValidCoordinates(48.85837, 2.29448)).toBe(true);
    expect(isValidCoordinates(-90, -180)).toBe(true);
    expect(isValidCoordinates(91, 0)).toBe(false);
    expect(isValidCoordinates(0, 181)).toBe(false);
    expect(isValidCoordinates(Number.NaN, 0)).toBe(false);
  });

  it('parses coordinate strings accurately', () => {
    expect(parseCoordinatePair('48.85837, 2.29448')).toEqual({
      latitude: 48.85837,
      longitude: 2.29448
    });
    expect(parseCoordinatePair('invalid')).toBeUndefined();
  });
});

describe('Google Maps URL parsing', () => {
  it('parses Google Maps POI links with exact pin coordinates (!3d/!4d) and place name', () => {
    const url =
      'https://www.google.com/maps/place/Eiffel+Tower/@48.8583701,2.2922926,17z/data=!3m1!4b1!4m6!3m5!1s0x47e66e2964e34e2d:0x8ddca9ee380ef7e0!8m2!3d48.8583701!4d2.2944813';
    const parsed = parseMapUrl(url);
    expect(parsed).not.toBeNull();
    expect(parsed?.kind).toBe('poi');
    expect(parsed?.sourceService).toBe('google');
    expect(parsed?.placeName).toBe('Eiffel Tower');
    expect(parsed?.coordinates).toEqual({
      latitude: 48.8583701,
      longitude: 2.2944813
    });
    expect(parsed?.zoom).toBe(17);
  });

  it('parses Google Maps coordinate links', () => {
    const url = 'https://www.google.com/maps/@37.7749295,-122.4194155,15z';
    const parsed = parseMapUrl(url);
    expect(parsed?.kind).toBe('coordinates');
    expect(parsed?.sourceService).toBe('google');
    expect(parsed?.coordinates).toEqual({
      latitude: 37.7749295,
      longitude: -122.4194155
    });
    expect(parsed?.zoom).toBe(15);
  });

  it('parses Google Maps search links', () => {
    const url = 'https://www.google.com/maps/search/?api=1&query=coffee+shops+in+Seattle';
    const parsed = parseMapUrl(url);
    expect(parsed?.kind).toBe('search');
    expect(parsed?.sourceService).toBe('google');
    expect(parsed?.searchQuery).toBe('coffee shops in Seattle');
  });

  it('parses Google Maps directions links from query parameters and path segments', () => {
    const queryUrl =
      'https://www.google.com/maps/dir/?api=1&origin=Seattle,+WA&destination=Portland,+OR&travelmode=bicycling';
    const parsedQuery = parseMapUrl(queryUrl);
    expect(parsedQuery?.kind).toBe('directions');
    expect(parsedQuery?.origin?.label).toBe('Seattle, WA');
    expect(parsedQuery?.destination?.label).toBe('Portland, OR');
    expect(parsedQuery?.travelMode).toBe('cycling');

    const pathUrl =
      'https://www.google.com/maps/dir/48.85837,2.29448/48.86061,2.33764/@48.859,2.315,14z/data=!4m2!4m1!3e2';
    const parsedPath = parseMapUrl(pathUrl);
    expect(parsedPath?.kind).toBe('directions');
    expect(parsedPath?.origin?.coordinates).toEqual({
      latitude: 48.85837,
      longitude: 2.29448
    });
    expect(parsedPath?.destination?.coordinates).toEqual({
      latitude: 48.86061,
      longitude: 2.33764
    });
    expect(parsedPath?.travelMode).toBe('walking');
  });
});

describe('Apple Maps URL parsing', () => {
  it('parses Apple Maps POI links with q and ll parameters', () => {
    const url = 'https://maps.apple.com/?q=Space+Needle&ll=47.620506,-122.349277&z=17';
    const parsed = parseMapUrl(url);
    expect(parsed?.kind).toBe('poi');
    expect(parsed?.sourceService).toBe('apple');
    expect(parsed?.placeName).toBe('Space Needle');
    expect(parsed?.coordinates).toEqual({
      latitude: 47.620506,
      longitude: -122.349277
    });
    expect(parsed?.zoom).toBe(17);
  });

  it('parses Apple Maps coordinate, search, and directions links', () => {
    const coordParsed = parseMapUrl('https://maps.apple.com/?ll=37.33182,-122.03118&z=16');
    expect(coordParsed?.kind).toBe('coordinates');
    expect(coordParsed?.coordinates).toEqual({
      latitude: 37.33182,
      longitude: -122.03118
    });

    const searchParsed = parseMapUrl('https://maps.apple.com/?q=ramen+restaurants');
    expect(searchParsed?.kind).toBe('search');
    expect(searchParsed?.searchQuery).toBe('ramen restaurants');

    const dirParsed = parseMapUrl(
      'https://maps.apple.com/?saddr=San+Francisco&daddr=Palo+Alto&dirflg=r'
    );
    expect(dirParsed?.kind).toBe('directions');
    expect(dirParsed?.origin?.label).toBe('San Francisco');
    expect(dirParsed?.destination?.label).toBe('Palo Alto');
    expect(dirParsed?.travelMode).toBe('transit');
  });
});

describe('OpenStreetMap & Cartes.app URL parsing', () => {
  it('parses OpenStreetMap coordinates, POI element links, search, and directions', () => {
    const osmPoi = parseMapUrl(
      'https://www.openstreetmap.org/way/5013364#map=17/48.85837/2.29448'
    );
    expect(osmPoi?.kind).toBe('poi');
    expect(osmPoi?.sourceService).toBe('osm');
    expect(osmPoi?.osmElement).toEqual({
      elementType: 'way',
      elementId: '5013364'
    });
    expect(osmPoi?.coordinates).toEqual({
      latitude: 48.85837,
      longitude: 2.29448
    });

    const osmSearch = parseMapUrl('https://www.openstreetmap.org/search?query=Louvre+Museum');
    expect(osmSearch?.kind).toBe('search');
    expect(osmSearch?.searchQuery).toBe('Louvre Museum');

    const osmDir = parseMapUrl(
      'https://www.openstreetmap.org/directions?engine=fossgis_osrm_bike&route=48.8584%2C2.2945%3B48.8606%2C2.3376'
    );
    expect(osmDir?.kind).toBe('directions');
    expect(osmDir?.travelMode).toBe('cycling');
    expect(osmDir?.origin?.coordinates).toEqual({ latitude: 48.8584, longitude: 2.2945 });
  });

  it('parses Cartes.app POI, coordinate, search, and directions links', () => {
    const cartesPoi = parseMapUrl(
      'https://cartes.app/?q=Eiffel+Tower&lat=48.85837&lon=2.29448&zoom=17'
    );
    expect(cartesPoi?.kind).toBe('poi');
    expect(cartesPoi?.sourceService).toBe('cartes');
    expect(cartesPoi?.placeName).toBe('Eiffel Tower');
    expect(cartesPoi?.coordinates).toEqual({
      latitude: 48.85837,
      longitude: 2.29448
    });

    const cartesDir = parseMapUrl(
      'https://cartes.app/?from=48.8584,2.2945&to=48.8606,2.3376&mode=walk'
    );
    expect(cartesDir?.kind).toBe('directions');
    expect(cartesDir?.travelMode).toBe('walking');
  });
});

describe('Android geo: URI & incoming query parameter parsing', () => {
  it('parses Android geo: POI, coordinate, and search URIs', () => {
    const geoPoi = parseMapUrl('geo:48.85837,2.29448?q=48.85837,2.29448(Eiffel%20Tower)&z=17');
    expect(geoPoi?.kind).toBe('poi');
    expect(geoPoi?.sourceService).toBe('android-intent');
    expect(geoPoi?.placeName).toBe('Eiffel Tower');
    expect(geoPoi?.coordinates).toEqual({
      latitude: 48.85837,
      longitude: 2.29448
    });

    const geoSearch = parseMapUrl('geo:0,0?q=Bakeries+near+me');
    expect(geoSearch?.kind).toBe('search');
    expect(geoSearch?.searchQuery).toBe('Bakeries near me');
  });

  it('parses incoming ?url= query strings and applies extra query overrides', () => {
    const encodedSearch =
      '?url=https%3A%2F%2Fmaps.apple.com%2F%3Fll%3D48.85837%2C2.29448&q=Eiffel+Tower&zoom=18';
    const request = parseIncomingQuerySearch(encodedSearch);
    expect(request.targetMapUrl).toBe('https://maps.apple.com/?ll=48.85837,2.29448');
    expect(request.overrideQuery).toBe('Eiffel Tower');
    expect(request.overrideZoom).toBe(18);

    const baseIntent = parseMapUrl(request.targetMapUrl!);
    const overridden = applyQueryOverrides(baseIntent!, request);
    expect(overridden.kind).toBe('poi');
    expect(overridden.placeName).toBe('Eiffel Tower');
    expect(overridden.zoom).toBe(18);
  });
});
