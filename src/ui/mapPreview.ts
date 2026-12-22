import L from 'leaflet';
import { GeoCoordinates, ParsedMapIntent } from '../core/types';

/**
 * Controller interface returned by `createMapPreviewController` for updating or cleaning up
 * the interactive Leaflet map preview.
 */
export interface MapPreviewController {
  /** Updates the displayed markers/route on the map to match the given `ParsedMapIntent`. */
  updateIntent(intent: ParsedMapIntent | null): void;
  /** Destroys the underlying Leaflet map instance. */
  destroy(): void;
}

/**
 * Creates a custom SVG DivIcon marker so Leaflet pins render crisp vector icons
 * without relying on external PNG asset paths that can break on subpath deployments.
 */
function createPinIcon(accentColor: string, badgeLabel?: string): L.DivIcon {
  const safeBadge = badgeLabel ? badgeLabel.slice(0, 2).toUpperCase() : '';
  const svgHtml = `
    <div class="maplink-pin-wrapper" style="--pin-color: ${accentColor}">
      <svg viewBox="0 0 32 42" width="32" height="42" aria-hidden="true">
        <path d="M16 1C8.268 1 2 7.268 2 15c0 10.5 14 25.5 14 25.5S30 25.5 30 15C30 7.268 23.732 1 16 1z"
              fill="${accentColor}" stroke="#ffffff" stroke-width="2.5"/>
        <circle cx="16" cy="15" r="6" fill="#ffffff"/>
      </svg>
      ${safeBadge ? `<span class="maplink-pin-badge">${safeBadge}</span>` : ''}
    </div>
  `;

  return L.divIcon({
    className: 'maplink-custom-div-icon',
    html: svgHtml,
    iconSize: [32, 42],
    iconAnchor: [16, 41],
    popupAnchor: [0, -36]
  });
}

/**
 * Initializes an interactive Leaflet map inside `containerElement` using OpenStreetMap tiles.
 *
 * Gracefully degrades in headless test environments (such as JSDOM) if layout/canvas APIs
 * are minimal, while still updating DOM state attributes for verification.
 */
export function createMapPreviewController(
  containerElement: HTMLElement
): MapPreviewController {
  let leafletMap: L.Map | null = null;
  let activeLayerGroup: L.LayerGroup | null = null;

  function ensureMapInitialized(): L.Map | null {
    if (leafletMap) {
      return leafletMap;
    }

    try {
      leafletMap = L.map(containerElement, {
        center: [20, 0],
        zoom: 2,
        zoomControl: true,
        attributionControl: true
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
      }).addTo(leafletMap);

      activeLayerGroup = L.layerGroup().addTo(leafletMap);
      return leafletMap;
    } catch {
      return null;
    }
  }

  function renderCoordinateMarker(
    coords: GeoCoordinates,
    title: string,
    color: string,
    badge?: string
  ): L.Marker | null {
    if (!activeLayerGroup) {
      return null;
    }
    const marker = L.marker([coords.latitude, coords.longitude], {
      icon: createPinIcon(color, badge),
      title
    });
    marker.bindPopup(title);
    marker.addTo(activeLayerGroup);
    return marker;
  }

  return {
    updateIntent(intent: ParsedMapIntent | null): void {
      if (!intent) {
        containerElement.dataset.previewState = 'empty';
        if (activeLayerGroup) {
          activeLayerGroup.clearLayers();
        }
        return;
      }

      const mapInstance = ensureMapInitialized();
      if (activeLayerGroup) {
        activeLayerGroup.clearLayers();
      }

      const originCoords = intent.origin?.coordinates;
      const destCoords = intent.destination?.coordinates;

      if (intent.kind === 'directions' && (originCoords || destCoords)) {
        containerElement.dataset.previewState = 'directions';
        const boundsPoints: L.LatLngExpression[] = [];

        if (originCoords) {
          const originTitle = intent.origin?.label
            ? `Origin: ${intent.origin.label}`
            : `Origin (${originCoords.latitude.toFixed(5)}, ${originCoords.longitude.toFixed(5)})`;
          renderCoordinateMarker(originCoords, originTitle, '#16a34a', 'A');
          boundsPoints.push([originCoords.latitude, originCoords.longitude]);
        }

        if (destCoords) {
          const destTitle = intent.destination?.label
            ? `Destination: ${intent.destination.label}`
            : `Destination (${destCoords.latitude.toFixed(5)}, ${destCoords.longitude.toFixed(5)})`;
          renderCoordinateMarker(destCoords, destTitle, '#dc2626', 'B');
          boundsPoints.push([destCoords.latitude, destCoords.longitude]);
        }

        if (originCoords && destCoords && activeLayerGroup) {
          L.polyline(
            [
              [originCoords.latitude, originCoords.longitude],
              [destCoords.latitude, destCoords.longitude]
            ],
            {
              color: '#2563eb',
              weight: 4,
              dashArray: '8, 8'
            }
          ).addTo(activeLayerGroup);
        }

        if (mapInstance && boundsPoints.length >= 2) {
          mapInstance.fitBounds(L.latLngBounds(boundsPoints), {
            padding: [40, 40],
            maxZoom: 16
          });
        } else if (mapInstance && boundsPoints.length === 1) {
          mapInstance.setView(boundsPoints[0], intent.zoom ?? 15);
        }
        return;
      }

      if (intent.coordinates) {
        containerElement.dataset.previewState = 'pinned';
        containerElement.dataset.previewLat = String(intent.coordinates.latitude);
        containerElement.dataset.previewLon = String(intent.coordinates.longitude);

        const label =
          intent.placeName ||
          intent.searchQuery ||
          `${intent.coordinates.latitude.toFixed(5)}, ${intent.coordinates.longitude.toFixed(5)}`;

        const marker = renderCoordinateMarker(intent.coordinates, label, '#2563eb');
        if ( mapInstance ) {
          mapInstance.setView(
            [intent.coordinates.latitude, intent.coordinates.longitude],
            intent.zoom ?? 16
          );
          try {
            marker?.openPopup();
          } catch {
            // Ignore popup errors when container has zero dimensions in tests
          }
        }
        return;
      }

      containerElement.dataset.previewState = 'no-coordinates';
    },

    destroy(): void {
      if (leafletMap) {
        leafletMap.remove();
        leafletMap = null;
        activeLayerGroup = null;
      }
    }
  };
}
