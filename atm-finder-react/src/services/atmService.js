export function getDistance(lat1, lon1, lat2, lon2) {
  const earthRadiusKm = 6371;
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function searchLocation(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(query)}&limit=1`;
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("Location search failed.");
  const results = await response.json();
  if (!results.length) throw new Error("Location not found.");
  return {
    lat: Number(results[0].lat),
    lon: Number(results[0].lon),
    name: results[0].display_name,
  };
}

export async function fetchNearbyATMs(location, radiusMeters) {
  const { lat, lon } = location;
  const query = `
    [out:json][timeout:25];
    (
      node["amenity"="atm"](around:${radiusMeters},${lat},${lon});
      way["amenity"="atm"](around:${radiusMeters},${lat},${lon});
      relation["amenity"="atm"](around:${radiusMeters},${lat},${lon});
    );
    out center;
  `;

  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];

  let payload = null;
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: query,
      });
      if (!response.ok) throw new Error("ATM service unavailable.");
      payload = await response.json();
      break;
    } catch (error) {
      console.warn(`ATM endpoint failed: ${endpoint}`, error);
    }
  }

  if (!payload) throw new Error("Unable to contact the ATM search service. Please try again.");

  return payload.elements
    .map((item) => {
      const atmLat = item.lat ?? item.center?.lat;
      const atmLon = item.lon ?? item.center?.lon;
      if (atmLat == null || atmLon == null) return null;

      const tags = item.tags ?? {};
      return {
        id: `${item.type}-${item.id}`,
        name: tags.name || "ATM",
        bank: tags.brand || tags.operator || "Unknown Bank",
        lat: Number(atmLat),
        lon: Number(atmLon),
        distance: getDistance(lat, lon, Number(atmLat), Number(atmLon)),
        address:
          [tags["addr:street"], tags["addr:suburb"], tags["addr:city"]]
            .filter(Boolean)
            .join(", ") || "Address unavailable",
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.distance - b.distance);
}
