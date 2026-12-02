import assert from "node:assert/strict";
import test from "node:test";
import { buildSolarAssessment, getAuroraChance, getMoonInfo } from "../src/utils/auroraForecast.js";

const now = Date.parse("2026-12-02T12:00:00Z");
const iso = (minutesAgo) => new Date(now - minutesAgo * 60000).toISOString().slice(0, 19);
const strongWind = { bz: -8, by: 2, wind: 700, kp: 2, bzHistory: [] };

test("leitura solar atrasada deixa de sustentar o nível alto", (context) => {
  context.mock.method(Date, "now", () => now);

  const fresh = buildSolarAssessment({ ...strongWind, time: iso(1), windTime: iso(1) });
  assert.equal(fresh.stale, false);
  assert.equal(fresh.level, "high");
  assert.equal(getAuroraChance({ solar: fresh }), "high");

  const stale = buildSolarAssessment({ ...strongWind, time: iso(40), windTime: iso(1) });
  assert.equal(stale.stale, true);
  assert.equal(stale.dataAgeMinutes, 40);
  assert.equal(stale.level, "low");
  assert.equal(getAuroraChance({ solar: stale }), "low");

  // Sem carimbo de tempo (uso antigo da função) nada muda.
  assert.equal(buildSolarAssessment(strongWind).stale, false);
});

test("fase da Lua: nova ≈ 0% e cheia ≈ 100%, com posição no horizonte", () => {
  const newMoon = getMoonInfo(new Date("2000-01-06T18:14:00Z"));
  const fullMoon = getMoonInfo(new Date("2000-01-21T04:40:00Z"));
  assert(newMoon.illumination <= 5, String(newMoon.illumination));
  assert(fullMoon.illumination >= 95, String(fullMoon.illumination));
  assert.equal(typeof fullMoon.aboveHorizon, "boolean");
  assert.equal(getMoonInfo(new Date("2000-01-13T12:00:00Z")).waxing, true);
});
