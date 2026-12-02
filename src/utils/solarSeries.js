import { parseNoaaTimestamp } from "./noaaTime.js";

// Distância aproximada entre o satélite no ponto L1 e a Terra.
export const SOLAR_WIND_DISTANCE_KM = 1_500_000;
// Pressão dinâmica (nPa) = 1,6726e-6 · n (cm⁻³) · v² (km/s)
const PRESSURE_FACTOR = 1.6726e-6;

export const SERIES_HOURS = [2, 6, 24];

// source: de qual série vem (mag = campo magnético, wind = plasma).
export const METRICS = Object.freeze({
  bz: { source: "mag", key: "bz", unit: "nT", symmetric: true, decimals: 1 },
  by: { source: "mag", key: "by", unit: "nT", symmetric: true, decimals: 1 },
  bt: { source: "mag", key: "bt", unit: "nT", symmetric: false, decimals: 1, floorZero: true },
  speed: { source: "wind", key: "speed", unit: "km/s", symmetric: false, decimals: 0 },
  density: { source: "wind", key: "density", unit: "p/cm³", symmetric: false, decimals: 1, floorZero: true },
  pressure: { source: "wind", key: "pressure", unit: "nPa", symmetric: false, decimals: 2, floorZero: true },
});

const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

// Tempo que o vento solar leva do satélite até a Terra, em minutos. É uma
// estimativa: a velocidade muda pelo caminho e a frente do vento não é plana.
export function travelTimeMinutes(speedKmPerSecond) {
  if (!isNumber(speedKmPerSecond) || speedKmPerSecond <= 0) return null;
  return Math.round(SOLAR_WIND_DISTANCE_KM / speedKmPerSecond / 60);
}

export function dynamicPressureNPa(density, speed) {
  if (!isNumber(density) || !isNumber(speed) || density < 0 || speed <= 0) return null;
  return Math.round(PRESSURE_FACTOR * density * speed * speed * 100) / 100;
}

// Mantém só os registros das últimas `hours` horas (campo `ts` em ms ou `timeTag`).
export function sliceByHours(records, hours, now = Date.now()) {
  if (!Array.isArray(records)) return [];
  const since = now - hours * 60 * 60 * 1000;
  return records.filter((record) => {
    const timestamp = isNumber(record?.ts) ? record.ts : parseNoaaTimestamp(record?.timeTag);
    return Number.isFinite(timestamp) && timestamp >= since;
  });
}

// Pontos do gráfico para uma métrica: só registros com valor numérico.
export function seriesFor(metricName, magHistory, windHistory, hours, now = Date.now()) {
  const metric = METRICS[metricName];
  if (!metric) return [];
  const records = metric.source === "mag" ? magHistory : windHistory;
  return sliceByHours(records, hours, now)
    .filter((record) => isNumber(record[metric.key]))
    .map((record) => ({ ts: record.ts, value: record[metric.key] }));
}

// Limites do eixo vertical. Componentes do campo (Bz, By) ficam simétricos em
// torno do zero; grandezas que não podem ser negativas começam em zero.
export function chartDomain(values, metricName) {
  const metric = METRICS[metricName];
  const valid = (values ?? []).filter(isNumber);
  if (!valid.length || !metric) return [0, 1];
  const minimum = Math.min(...valid);
  const maximum = Math.max(...valid);

  if (metric.symmetric) {
    const limit = Math.max(5, Math.ceil(Math.max(Math.abs(minimum), Math.abs(maximum)) / 5) * 5);
    return [-limit, limit];
  }
  const span = Math.max(maximum - minimum, maximum * 0.1, 1);
  const rawLower = metric.floorZero ? 0 : minimum - span * 0.1;
  const rawUpper = maximum + span * 0.1;
  const step = niceStep((rawUpper - rawLower) / 4);
  const lower = metric.floorZero ? 0 : Math.floor(rawLower / step) * step;
  const upper = Math.ceil(rawUpper / step) * step;
  return [lower, upper > lower ? upper : lower + step];
}

// Passo "redondo" (1, 2, 2,5, 5 ou 10 vezes uma potência de 10) para o eixo ficar legível.
function niceStep(rough) {
  const power = 10 ** Math.floor(Math.log10(rough));
  const fraction = rough / power;
  const factor = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return factor * power;
}

export function latestValue(records, key) {
  if (!Array.isArray(records)) return null;
  for (let index = records.length - 1; index >= 0; index -= 1) {
    if (isNumber(records[index]?.[key])) return records[index][key];
  }
  return null;
}
