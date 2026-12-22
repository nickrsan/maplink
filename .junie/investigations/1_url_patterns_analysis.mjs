/**
 * Investigation 1: Map Service URL Patterns & Rewriting Analysis
 *
 * This investigation script tests parsing and building patterns across:
 * 1. Google Maps (POI, Coordinates, Search, Directions, Mobile deep links)
 * 2. Apple Maps (POI, Coordinates, Search, Directions, Mobile deep links)
 * 3. OpenStreetMap (Coordinates, Node/Way/Relation POI, Search, Directions)
 * 4. Cartes.app (Coordinates, OSM element IDs, Search, Directions)
 * 5. Android `geo:` intent URIs and `google.navigation:` / map intent fallbacks
 */

const sampleUrls = {
  googleMaps: {
    poiWithCoords: 'https://www.google.com/maps/place/Eiffel+Tower/@48.8583701,2.2922926,17z/data=!3m1!4b1!4m6!3m5!1s0x47e66e2964e34e2d:0x8ddca9ee380ef7e0!8m2!3d48.8583701!4d2.2944813!16zL20vMDJqODE',
    coordinates: 'https://www.google.com/maps/@37.7749295,-122.4194155,15z',
    searchQuery: 'https://www.google.com/maps/search/?api=1&query=coffee+shops+in+Seattle',
    searchPath: 'https://www.google.com/maps/search/Space+Needle/@47.6205063,-122.3514661,17z',
    directionsQuery: 'https://www.google.com/maps/dir/?api=1&origin=Seattle,+WA&destination=Portland,+OR&travelmode=driving',
    directionsPath: 'https://www.google.com/maps/dir/48.85837,2.29448/48.86061,2.33764/@48.859,2.315,14z/data=!3m1!4b1!4m2!4m1!3e2'
  },
  appleMaps: {
    poiWithCoords: 'https://maps.apple.com/?q=Eiffel+Tower&ll=48.8583701,2.2944813&z=17',
    coordinates: 'https://maps.apple.com/?ll=37.7749295,-122.4194155&z=15',
    searchQuery: 'https://maps.apple.com/?q=coffee+shops+in+Seattle',
    addressQuery: 'https://maps.apple.com/?address=1+Infinite+Loop,Cupertino,CA',
    directions: 'https://maps.apple.com/?saddr=Seattle,+WA&daddr=Portland,+OR&dirflg=d'
  },
  openStreetMap: {
    coordinatesHash: 'https://www.openstreetmap.org/#map=17/48.85837/2.29448',
    coordinatesMarker: 'https://www.openstreetmap.org/?mlat=48.8583701&mlon=2.2944813#map=17/48.8583701/2.2944813',
    poiElement: 'https://www.openstreetmap.org/way/5013364#map=17/48.85837/2.29448',
    searchQuery: 'https://www.openstreetmap.org/search?query=Eiffel+Tower',
    directions: 'https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=48.8584%2C2.2945%3B48.8606%2C2.3376#map=14/48.8595/2.3160'
  },
  cartesApp: {
    coordinatesHash: 'https://cartes.app/#17/48.85837/2.29448',
    coordinatesQuery: 'https://cartes.app/?lat=48.85837&lon=2.29448&zoom=17',
    poiWithName: 'https://cartes.app/?q=Eiffel+Tower&lat=48.85837&lon=2.29448&zoom=17',
    directions: 'https://cartes.app/?from=48.8584,2.2945&to=48.8606,2.3376&mode=car'
  }
};

console.log('Loaded sample URLs for investigation:', Object.keys(sampleUrls));
for (const [service, urls] of Object.entries(sampleUrls)) {
  for (const [kind, url] of Object.entries(urls)) {
    const parsed = new URL(url);
    console.log(`[${service}:${kind}] host=${parsed.hostname} path=${parsed.pathname} search=${parsed.search} hash=${parsed.hash}`);
  }
}
