import assert from "node:assert/strict";
import test from "node:test";
import {
  chartDomain,
  dynamicPressureNPa,
  latestValue,
  seriesFor,
  sliceByHours,
  travelTimeMinutes,
} from "../src/utils/solarSeries.js";

const now = Date.parse("2026-12-02T12:00:00Z");
const record = (minutesAgo, extra) => ({ ts: now - minutesAgo * 60000, ...extra });

test("tempo de chegada: 1,5 milhão de km dividido pela velocidade", () => {
  assert.equal(travelTimeMinutes(500), 50);
  assert.equal(travelTimeMinutes(750), 33);
  assert.equal(travelTimeMinutes(400), 63);
  for (const invalid of [null, undefined, 0, -5, NaN, "400"]) assert.equal(travelTimeMinutes(invalid), null);
});

test("pressão dinâmica em nPa a partir de densidade e velocidade", () => {
  assert.equal(dynamicPressureNPa(5, 400), 1.34);
  assert.equal(dynamicPressureNPa(10, 800), 10.7);
  assert.equal(dynamicPressureNPa(null, 400), null);
  assert.equal(dynamicPressureNPa(5, 0), null);
  assert.equal(dynamicPressureNPa(-1, 400), null);
});

test("recorte por horas usa o carimbo numérico ou o timeTag", () => {
  const records = [record(30), record(150), record(1500), { timeTag: "2026-12-02T11:00:00" }, {}, null];
  assert.equal(sliceByHours(records, 2, now).length, 2); // 30 min e o timeTag de 1 h atrás
  assert.equal(sliceByHours(records, 6, now).length, 3);
  assert.equal(sliceByHours(records, 24, now).length, 3);
  assert.deepEqual(sliceByHours(null, 6, now), []);
});

test("a série de uma grandeza escolhe a fonte certa e ignora valores ausentes", () => {
  const mag = [record(500, { bz: -1, bt: 2 }), record(20, { bz: null, bt: 4 }), record(10, { bz: -3, bt: 5 })];
  const wind = [record(10, { speed: 420, density: 6, pressure: 1.77 }), record(20, { speed: null })];
  assert.deepEqual(seriesFor("bz", mag, wind, 2, now).map((point) => point.value), [-3]);
  assert.deepEqual(seriesFor("bt", mag, wind, 24, now).map((point) => point.value), [2, 4, 5]);
  assert.deepEqual(seriesFor("speed", mag, wind, 6, now).map((point) => point.value), [420]);
  assert.deepEqual(seriesFor("pressure", mag, wind, 6, now).map((point) => point.value), [1.77]);
  assert.deepEqual(seriesFor("desconhecida", mag, wind, 6, now), []);
});

test("eixo vertical: simétrico para Bz, a partir de zero para densidade", () => {
  assert.deepEqual(chartDomain([-3, 2], "bz"), [-5, 5]);
  assert.deepEqual(chartDomain([-12.4, 3], "bz"), [-15, 15]);
  assert.deepEqual(chartDomain([-30, 28], "by"), [-30, 30]);
  const density = chartDomain([2, 9], "density");
  assert.equal(density[0], 0);
  assert(density[1] >= 9);
  const speed = chartDomain([380, 520], "speed");
  assert(speed[0] <= 380 && speed[1] >= 520);
  assert.deepEqual(chartDomain([], "bz"), [0, 1]);
  const flat = chartDomain([5, 5], "speed");
  assert(flat[1] > flat[0]);
});

test("o último valor ignora registros sem a grandeza", () => {
  const records = [{ speed: 400 }, { speed: 450 }, { speed: null }, {}];
  assert.equal(latestValue(records, "speed"), 450);
  assert.equal(latestValue([], "speed"), null);
  assert.equal(latestValue(null, "speed"), null);
});
