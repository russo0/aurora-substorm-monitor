import assert from "node:assert/strict";
import test from "node:test";
import { buildOvationAssessment } from "../src/utils/auroraForecast.js";
import { normalizeLongitude } from "../src/utils/geo.js";
import { OVERKALIX } from "../src/utils/locations.js";
import { buildPointIndex, formatCoordinates, intensityColor, mapCenter, pointKey } from "../src/utils/ovalMap.js";

test("longitude do OVATION (0–360) vira -180–180", () => {
  assert.equal(normalizeLongitude(0), 0);
  assert.equal(normalizeLongitude(22), 22);
  assert.equal(normalizeLongitude(338), -22);
  assert.equal(normalizeLongitude(180), -180);
  assert.equal(normalizeLongitude(359), -1);
});

test("o oval entrega os pontos do mapa só com sinal e com longitude normalizada", () => {
  const payload = {
    "Forecast Time": "2026-12-02T12:30:00Z",
    coordinates: [[22, 66, 20.4], [338, 64, 4], [22, 67, 0], [100, 70, 0.4], [200, 75, 60]],
  };
  const oval = buildOvationAssessment(payload, OVERKALIX);
  assert.deepEqual(oval.mapPoints, [[22, 66, 20], [-22, 64, 4], [-160, 75, 60]]);
  assert.equal(oval.localIntensity, 20);
});

test("a cor cresce em intensidade e some abaixo de 1", () => {
  assert.equal(intensityColor(0), null);
  assert.equal(intensityColor(0.5), null);
  assert.equal(intensityColor(undefined), null);
  const alpha = (value) => Number(intensityColor(value).match(/, ([\d.]+)\)$/)[1]);
  assert(alpha(5) < alpha(30));
  assert(alpha(30) < alpha(90));
  assert.match(intensityColor(100), /^rgba\(255, 60, 130, 0\.95\)$/);
  assert.equal(intensityColor(250), intensityColor(100));
  assert.match(intensityColor(1), /^rgba\(30, 130, 90, 0\.35\)$/);
});

test("o centro do mapa fica um pouco ao norte do local e respeita os limites", () => {
  assert.deepEqual(mapCenter({ latitude: 66.3, longitude: 22.8 }), { longitude: 22.8, latitude: 71.3 });
  assert.equal(mapCenter({ latitude: 83, longitude: 0 }).latitude, 85);
  assert.equal(mapCenter({ latitude: 20, longitude: 0 }).latitude, 35);
});

test("o índice por célula devolve o sinal do ponto sob o cursor", () => {
  const index = buildPointIndex([[22, 66, 20], [-22, 64, 4], [-180, 70, 9]]);
  assert.equal(index.get(pointKey(22.4, 65.6)), 20);
  assert.equal(index.get(pointKey(-21.7, 64.2)), 4);
  assert.equal(index.get(pointKey(180, 70)), 9);
  assert.equal(index.get(pointKey(50, 50)), undefined);
  assert.equal(buildPointIndex(null).size, 0);
});

test("coordenadas no formato do mapa", () => {
  assert.equal(formatCoordinates(69.6, 18.9), "70°N 19°E");
  assert.equal(formatCoordinates(-12, -45), "12°S 45°W");
});
