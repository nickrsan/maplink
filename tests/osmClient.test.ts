import { describe, expect, it, vi } from 'vitest';
import { enrichMapIntentWithOsm, geocodePlaceQuery, lookupOsmElementMetadata } from '../src/core/osmClient';
import { ParsedMapIntent } from '../src/core/types';

describe('OpenStreetMap / Nominatim client-side enrichment', () => {
  it('resolves OSM element (node/way/relation) metadata via Nominatim lookup', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          lat: '48.8583701',
          lon: '2.2944813',
          name: 'Tour Eiffel',
          display_name: 'Tour Eiffel, Avenue Anatole France, Paris, France'
        }
      ]
    }) as unknown as typeof fetch;

    const result = await lookupOsmElementMetadata(
      { elementType: 'way', elementId: '5013364' },
      mockFetch
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      coordinates: { latitude: 48.8583701, longitude: 2.2944813 },
      placeName: 'Tour Eiffel'
    });
  });

  it('geocodes a search or POI query when coordinates are missing', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          lat: '47.6205063',
          lon: '-122.3492774',
          name: 'Space Needle'
        }
      ]
    }) as unknown as typeof fetch;

    const geocoded = await geocodePlaceQuery('Space Needle Seattle', mockFetch);
    expect(geocoded).toEqual({
      coordinates: { latitude: 47.6205063, longitude: -122.3492774 },
      displayName: 'Space Needle'
    });

    const searchIntent: ParsedMapIntent = {
      kind: 'search',
      sourceService: 'google',
      originalUrl: 'https://www.google.com/maps/search/?api=1&query=Space+Needle+Seattle',
      searchQuery: 'Space Needle Seattle'
    };

    const enriched = await enrichMapIntentWithOsm(searchIntent, mockFetch);
    expect(enriched.coordinates).toEqual({
      latitude: 47.6205063,
      longitude: -122.3492774
    });
  });
});
