export function nozawaRoutes(ways) {
  const difficulty = {
    novice: '#087657', easy: '#087657', intermediate: '#bf5322',
    advanced: '#26364e', expert: '#26364e',
  };
  return {
    type: 'FeatureCollection',
    features: ways.map(({ name, lift, grade, line }) => ({
      type: 'Feature',
      properties: { name, lift, color: lift ? '#67509c' : difficulty[grade] ?? '#35778e' },
      geometry: { type: 'LineString', coordinates: line.map(([lat, lon]) => [lon, lat]) },
    })),
  };
}

export function reliefCorners({ x0, y0, x1, y1 }) {
  const tileCount = 2 ** 14;
  const corner = (x, y) => [x / tileCount * 360 - 180,
    Math.atan(Math.sinh(Math.PI * (1 - 2 * y / tileCount))) * 180 / Math.PI];
  return [corner(x0, y0), corner(x1, y0), corner(x1, y1), corner(x0, y1)];
}

export function mapPoint(position) {
  if (!position || !Number.isFinite(position.lon) || !Number.isFinite(position.lat)) return null;
  if (Math.abs(position.lon) > 180 || Math.abs(position.lat) > 85) return null;
  return [position.lon, position.lat];
}
