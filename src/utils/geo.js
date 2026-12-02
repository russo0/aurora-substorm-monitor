// Converte longitude 0–360 (formato do OVATION) para -180–180.
export function normalizeLongitude(value) {
  return ((value + 540) % 360) - 180;
}

export function distanceKm(from, to) {
  const radians = value => value * Math.PI / 180;
  const deltaLatitude = radians(to.latitude - from.latitude);
  const deltaLongitude = radians(to.longitude - from.longitude);
  const a = Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(deltaLongitude / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
