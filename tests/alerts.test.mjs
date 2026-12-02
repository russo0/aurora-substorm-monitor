import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_ALERT_SETTINGS, loadAlertSettings, saveAlertSettings, shouldNotify } from "../src/utils/alerts.js";

const on = { enabled: true, threshold: "high", sound: false };
const now = 1_000_000_000;

test("avisa só quando a atividade SOBE até o nível escolhido", () => {
  assert.equal(shouldNotify({ previous: "low", current: "high", settings: on, now }), true);
  assert.equal(shouldNotify({ previous: "moderate", current: "high", settings: on, now }), true);
  assert.equal(shouldNotify({ previous: "high", current: "high", settings: on, now }), false);
  assert.equal(shouldNotify({ previous: "low", current: "moderate", settings: on, now }), false);
  assert.equal(shouldNotify({ previous: "high", current: "low", settings: on, now }), false);
});

test("limiar 'moderada' avisa também na subida para moderada", () => {
  const settings = { ...on, threshold: "moderate" };
  assert.equal(shouldNotify({ previous: "low", current: "moderate", settings, now }), true);
  assert.equal(shouldNotify({ previous: "moderate", current: "high", settings, now }), false);
});

test("não avisa na primeira leitura, desligado ou dentro da janela de espera", () => {
  assert.equal(shouldNotify({ previous: null, current: "high", settings: on, now }), false);
  assert.equal(shouldNotify({ previous: "low", current: "high", settings: { ...on, enabled: false }, now }), false);
  assert.equal(shouldNotify({ previous: "low", current: "high", settings: on, lastNotifiedAt: now - 10 * 60000, now }), false);
  assert.equal(shouldNotify({ previous: "low", current: "high", settings: on, lastNotifiedAt: now - 31 * 60000, now }), true);
});

function memoryStorage(initial) {
  const data = new Map(initial === undefined ? [] : [["aurora-alerts-v1", initial]]);
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test("as preferências de aviso são salvas e valores inválidos voltam ao padrão", () => {
  const storage = memoryStorage();
  assert.deepEqual(loadAlertSettings(storage), DEFAULT_ALERT_SETTINGS);
  saveAlertSettings({ enabled: true, threshold: "moderate", sound: true }, storage);
  assert.deepEqual(loadAlertSettings(storage), { enabled: true, threshold: "moderate", sound: true });
  assert.deepEqual(loadAlertSettings(memoryStorage("{não é json")), DEFAULT_ALERT_SETTINGS);
  assert.equal(loadAlertSettings(memoryStorage(JSON.stringify({ enabled: true, threshold: "xyz" }))).threshold, "high");
  assert.deepEqual(loadAlertSettings(null), DEFAULT_ALERT_SETTINGS);
});
