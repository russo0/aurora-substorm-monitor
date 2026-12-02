import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_SNAPSHOT,
  buildSolarSnapshot,
  needsWindFallback,
  solarFreshness,
} from "../src/utils/solarData.js";

const now = Date.parse("2026-12-02T12:00:00Z");
const iso = (minutesAgo) => new Date(now - minutesAgo * 60000).toISOString().slice(0, 19);
const ok = (value) => ({ status: "fulfilled", value });
const bad = () => ({ status: "rejected", reason: new Error("falhou") });
const magRecord = (minutesAgo, bz = -3) => ({ time_tag: iso(minutesAgo), bz_gsm: bz, by_gsm: 1.5, bt: 6, active: true });

test("a leitura mais recente vale, venha do resumo ou do histórico", () => {
  const snapshot = buildSolarSnapshot({
    mag: ok([{ time_tag: iso(10), bz_gsm: -1, bt: 5 }]),
    history: ok([magRecord(30, -2), magRecord(2, -6)]),
  }, EMPTY_SNAPSHOT, now);
  assert.equal(snapshot.bz, -6);
  assert.equal(snapshot.time, iso(2));
  assert.equal(snapshot.by, 1.5);
  assert.equal(snapshot.bzHistory.length, 2);
  assert.equal(snapshot.errors.mag, false);
});

test("o histórico guarda só as últimas 6 horas", () => {
  const snapshot = buildSolarSnapshot({ history: ok([magRecord(400), magRecord(30)]) }, EMPTY_SNAPSHOT, now);
  assert.equal(snapshot.bzHistory.length, 1);
  assert.equal(snapshot.bzHistory[0].timeTag, iso(30));
});

test("fonte que falha mantém o último valor conhecido e acende o erro", () => {
  const previous = { ...EMPTY_SNAPSHOT, wind: 420, windTime: iso(3), bz: -4, bt: 7, by: 1, time: iso(3), kp: 3, kpTime: iso(60) };
  const snapshot = buildSolarSnapshot({ kp: bad(), wind: bad(), mag: bad(), history: bad() }, previous, now);
  assert.equal(snapshot.failedAll, true);
  assert.equal(snapshot.wind, 420);
  assert.equal(snapshot.bz, -4);
  assert.equal(snapshot.kp, 3);
  assert.deepEqual(snapshot.errors, { kp: true, wind: true, mag: true });
});

test("fonte não consultada (Kp pulado) não é tratada como erro", () => {
  const previous = { ...EMPTY_SNAPSHOT, kp: 4, kpTime: iso(90) };
  const snapshot = buildSolarSnapshot({ kp: null, wind: ok([{ time_tag: iso(1), proton_speed: 400 }]) }, previous, now);
  assert.equal(snapshot.kp, 4);
  assert.equal(snapshot.errors.kp, false);
  assert.equal(snapshot.failedAll, false);
});

test("vento do resumo ausente ou velho pede o arquivo rtsw e usa o mais novo", () => {
  const stale = buildSolarSnapshot({ wind: ok([{ time_tag: iso(40), proton_speed: 380 }]) }, EMPTY_SNAPSHOT, now);
  assert.equal(needsWindFallback(stale, now), true);

  const empty = buildSolarSnapshot({ wind: bad() }, EMPTY_SNAPSHOT, now);
  assert.equal(empty.wind, null);
  assert.equal(needsWindFallback(empty, now), true);

  const rescued = buildSolarSnapshot({
    wind: ok([{ time_tag: iso(40), proton_speed: 380 }]),
    windFallback: ok([
      { time_tag: iso(1), proton_speed: 455, active: true },
      { time_tag: iso(1), proton_speed: 300, active: false },
    ]),
  }, EMPTY_SNAPSHOT, now);
  assert.equal(rescued.wind, 455);
  assert.equal(rescued.windTime, iso(1));
  assert.equal(rescued.errors.wind, false);
  assert.equal(needsWindFallback(rescued, now), false);
});

test("Kp no formato antigo (listas) é sinalizado em vez de virar dado", () => {
  const snapshot = buildSolarSnapshot({ kp: ok([["time_tag", "Kp"], ["2026-12-02 09:00:00", "3"]]) }, EMPTY_SNAPSHOT, now);
  assert.equal(snapshot.kp, null);
  assert.equal(snapshot.errors.kp, true);
});

test("idade dos dados marca satélite atrasado depois de 15 min e Kp depois de 4 h", () => {
  const snapshot = { ...EMPTY_SNAPSHOT, time: iso(20), windTime: iso(5), kpTime: iso(300) };
  const freshness = solarFreshness(snapshot, now);
  assert.equal(freshness.magStale, true);
  assert.equal(freshness.windStale, false);
  assert.equal(freshness.kpStale, true);
  assert.equal(freshness.ages.mag, 20);
});
