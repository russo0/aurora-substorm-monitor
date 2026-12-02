// Funções puras do mapa do oval (a parte que desenha fica em OvalMap.jsx).

export const MAP_WIDTH = 640;
export const MAP_HEIGHT = 400;
// Raio angular visível na horizontal, em graus. A vertical mostra menos.
export const MAP_RADIUS_DEGREES = 30;
// O ponto central fica um pouco ao norte do local, onde está o oval.
const NORTH_SHIFT_DEGREES = 5;

const STOPS = [
  { at: 1, color: [30, 130, 90, 0.35] },
  { at: 10, color: [50, 220, 130, 0.6] },
  { at: 25, color: [130, 255, 80, 0.75] },
  { at: 45, color: [255, 230, 60, 0.85] },
  { at: 70, color: [255, 140, 50, 0.9] },
  { at: 100, color: [255, 60, 130, 0.95] },
];

export const LEGEND_STOPS = STOPS.map((stop) => stop.at);

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}

// Cor (rgba) para uma intensidade do oval de 0 a 100, interpolada entre as
// paradas acima. Abaixo de 1 não há cor (o ponto nem é desenhado).
export function intensityColor(value) {
  const intensity = clamp(Number(value) || 0, 0, 100);
  if (intensity < STOPS[0].at) return null;
  for (let index = 1; index < STOPS.length; index += 1) {
    const upper = STOPS[index];
    if (intensity <= upper.at) {
      const lower = STOPS[index - 1];
      const ratio = (intensity - lower.at) / (upper.at - lower.at);
      const [r, g, b, a] = lower.color.map((component, position) => component + (upper.color[position] - component) * ratio);
      return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a.toFixed(2)})`;
    }
  }
  return null;
}

export function mapCenter(location) {
  return {
    longitude: location.longitude,
    latitude: clamp(location.latitude + NORTH_SHIFT_DEGREES, 35, 85),
  };
}

export function pointKey(longitude, latitude) {
  const roundedLongitude = Math.round(longitude);
  return `${roundedLongitude === 180 ? -180 : roundedLongitude},${Math.round(latitude)}`;
}

// Índice por célula de 1° para consultar o sinal ao passar o cursor.
export function buildPointIndex(points) {
  const index = new Map();
  for (const [longitude, latitude, intensity] of points ?? []) {
    index.set(pointKey(longitude, latitude), intensity);
  }
  return index;
}

export function formatCoordinates(latitude, longitude) {
  const northSouth = latitude >= 0 ? "N" : "S";
  const eastWest = longitude >= 0 ? "E" : "W";
  return `${Math.abs(latitude).toFixed(0)}°${northSouth} ${Math.abs(longitude).toFixed(0)}°${eastWest}`;
}
