import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_SNAPSHOT,
  buildSolarSnapshot,
  solarFreshness,
} from "../src/utils/solarData.js";

const now = Date.parse("2026-12-02T12:00:00Z");
const iso = (minutesAgo) => new Date(now - minutesAgo * 60000).toISOString().slice(0, 19);
const ok = (value) => ({ status: "fulfilled", value });
const bad = () => ({ status: "rejected", reason: new Error("falhou") });
const magRecord = (minutesAgo, bz = -3) => ({ time_tag: iso(minutesAgo), bx_gsm: 0.5, bz_gsm: bz, by_gsm: 1.5, bt: 6, active: true });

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

test("o histórico magnético guarda 24 h, em ordem, com carimbo numérico e Bx", () => {
  const snapshot = buildSolarSnapshot({ history: ok([magRecord(30), magRecord(1500), magRecord(400)]) }, EMPTY_SNAPSHOT, now);
  assert.deepEqual(snapshot.bzHistory.map((record) => record.timeTag), [iso(400), iso(30)]);
  assert.equal(snapshot.bzHistory[0].ts, now - 400 * 60000);
  assert.equal(snapshot.bzHistory[0].bx, 0.5);
  assert.equal(snapshot.bzHistory[0].time, iso(400).slice(11, 16));
});

test("o histórico de vento traz velocidade, densidade e pressão dinâmica", () => {
  const snapshot = buildSolarSnapshot({
    windSeries: ok([
      { time_tag: iso(30), proton_speed: 400, proton_density: 5, active: true },
      { time_tag: iso(1), proton_speed: 500, proton_density: null, active: true },
      { time_tag: iso(2), proton_speed: 999, proton_density: 9, active: false },
      { time_tag: iso(1600), proton_speed: 300, proton_density: 4, active: true },
    ]),
  }, EMPTY_SNAPSHOT, now);
  assert.equal(snapshot.windHistory.length, 2);
  assert.deepEqual(
    snapshot.windHistory.map((record) => [record.speed, record.density, record.pressure]),
    [[400, 5, 1.34], [500, null, null]]
  );
  assert.equal(snapshot.wind, 500);
  assert.equal(snapshot.windTime, iso(1));
});

test("fonte que falha mantém o último valor conhecido e acende o erro", () => {
  const previous = {
    ...EMPTY_SNAPSHOT, wind: 420, windTime: iso(3), bz: -4, bt: 7, by: 1, time: iso(3), kp: 3, kpTime: iso(60),
    windHistory: [{ ts: now, speed: 420, density: 5, pressure: 1.5 }],
  };
  const snapshot = buildSolarSnapshot({ kp: bad(), wind: bad(), windSeries: bad(), mag: bad(), history: bad() }, previous, now);
  assert.equal(snapshot.failedAll, true);
  assert.equal(snapshot.wind, 420);
  assert.equal(snapshot.bz, -4);
  assert.equal(snapshot.kp, 3);
  assert.equal(snapshot.windHistory.length, 1);
  assert.deepEqual(snapshot.errors, { kp: true, wind: true, mag: true });
});

test("fonte não consultada (Kp pulado) não é tratada como erro", () => {
  const previous = { ...EMPTY_SNAPSHOT, kp: 4, kpTime: iso(90) };
  const snapshot = buildSolarSnapshot({ kp: null, wind: ok([{ time_tag: iso(1), proton_speed: 400 }]) }, previous, now);
  assert.equal(snapshot.kp, 4);
  assert.equal(snapshot.errors.kp, false);
  assert.equal(snapshot.failedAll, false);
});

test("a velocidade vem da fonte mais recente: resumo velho perde para o arquivo de 1 minuto", () => {
  const rescued = buildSolarSnapshot({
    wind: ok([{ time_tag: iso(40), proton_speed: 380 }]),
    windSeries: ok([
      { time_tag: iso(1), proton_speed: 455, active: true },
      { time_tag: iso(1), proton_speed: 300, active: false },
    ]),
  }, EMPTY_SNAPSHOT, now);
  assert.equal(rescued.wind, 455);
  assert.equal(rescued.windTime, iso(1));
  assert.equal(rescued.errors.wind, false);

  const summaryOnly = buildSolarSnapshot({ wind: ok([{ time_tag: iso(2), proton_speed: 410 }]), windSeries: bad() }, EMPTY_SNAPSHOT, now);
  assert.equal(summaryOnly.wind, 410);
  assert.equal(summaryOnly.errors.wind, false);

  const none = buildSolarSnapshot({ wind: bad(), windSeries: bad() }, EMPTY_SNAPSHOT, now);
  assert.equal(none.wind, null);
  assert.equal(none.errors.wind, true);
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
