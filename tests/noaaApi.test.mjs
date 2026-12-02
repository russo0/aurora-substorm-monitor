import assert from "node:assert/strict";
import test from "node:test";
import handler, { trimOvation } from "../api/noaa.js";
import { NOAA_PROXY_URL, fetchNoaaJson } from "../src/utils/noaaClient.js";

async function call(url, method = "GET") {
  const result = { code: null, body: null, headers: {} };
  await handler({ url, method }, {
    setHeader(name, value) { result.headers[name] = value; },
    status(code) { result.code = code; return this; },
    json(body) { result.body = body; },
  });
  return result;
}

test("a API só aceita caminhos da lista e nunca consulta outro endereço", async (context) => {
  let fetched = false;
  context.mock.method(globalThis, "fetch", () => { fetched = true; throw new Error("Unexpected fetch"); });
  for (const path of ["https://example.com/x.json", "/products/../etc/passwd", "", "/json/ovation_aurora_latest.json/../../x"]) {
    const result = await call("/api/noaa?path=" + encodeURIComponent(path));
    assert.equal(result.code, 400, path);
  }
  assert.equal((await call("/api/noaa")).code, 400);
  assert.equal((await call("/api/noaa?path=/json/rtsw/rtsw_mag_1m.json", "POST")).code, 405);
  assert.equal(fetched, false);
});

test("o arquivo rtsw é reduzido a 24 h e aos campos usados, com cache no CDN", async (context) => {
  const recent = new Date(Date.now() - 10 * 60000).toISOString().slice(0, 19);
  const sixHoursAgo = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 19);
  const old = new Date(Date.now() - 25 * 3600000).toISOString().slice(0, 19);
  context.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => [
      { time_tag: old, bz_gsm: -1, bt: 3, extra: "x" },
      { time_tag: sixHoursAgo, bx_gsm: 1, bz_gsm: -2, bt: 4 },
      { time_tag: recent, bx_gsm: 0.5, bz_gsm: -5, by_gsm: 2, bt: 6, active: true, source: "DSCOVR", extra: "x" },
    ],
  }));
  const result = await call("/api/noaa?path=" + encodeURIComponent("/json/rtsw/rtsw_mag_1m.json"));
  assert.equal(result.code, 200);
  assert.deepEqual(result.body, [
    { time_tag: sixHoursAgo, bx_gsm: 1, bz_gsm: -2, bt: 4 },
    { time_tag: recent, bx_gsm: 0.5, bz_gsm: -5, by_gsm: 2, bt: 6, active: true, source: "DSCOVR" },
  ]);
  assert.match(result.headers["Cache-Control"], /s-maxage=30/);
});

test("falha do NOAA vira 502 sem cache", async (context) => {
  context.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 503 }));
  const result = await call("/api/noaa?path=" + encodeURIComponent("/products/noaa-planetary-k-index.json"));
  assert.equal(result.code, 502);
  assert.equal(result.headers["Cache-Control"], "no-store");
  context.mock.method(globalThis, "fetch", async () => { throw new Error("rede"); });
  assert.equal((await call("/api/noaa?path=" + encodeURIComponent("/products/noaa-planetary-k-index.json"))).code, 502);
});

test("o oval mantém a região coberta e a calota polar, e descarta o resto do globo", () => {
  const payload = {
    "Observation Time": "2026-12-02T12:00:00Z",
    "Forecast Time": "2026-12-02T12:30:00Z",
    coordinates: [
      [22.8, 66.3, 20], // Europa
      [338, 64, 4], // Islândia
      [22, 30, 0], // sul da região coberta, ainda dentro (lat >= 25)
      [200, 66, 50], // calota polar, outro lado do polo
      [100, 60, 7], // calota polar
      [100, 40, 3], // fora da região e abaixo da calota
      [22, -40, 9], // hemisfério sul
    ],
  };
  const trimmed = trimOvation(payload);
  assert.deepEqual(trimmed.coordinates, [[22.8, 66.3, 20], [338, 64, 4], [22, 30, 0], [200, 66, 50], [100, 60, 7]]);
  assert.equal(trimmed["Forecast Time"], payload["Forecast Time"]);
  assert.equal(trimOvation(null), null);
});

function fakeFetch(handlers) {
  const urls = [];
  const implementation = async (url) => {
    urls.push(url);
    return handlers[urls.length - 1](url);
  };
  return { urls, implementation };
}

test("o cliente usa /api/noaa e só recorre ao Worker se ela falhar", async () => {
  const path = "/json/ovation_aurora_latest.json";

  const first = fakeFetch([async () => ({ ok: true, json: async () => ({ via: "api" }) })]);
  assert.deepEqual(await fetchNoaaJson(path, undefined, first.implementation), { via: "api" });
  assert.equal(first.urls.length, 1);
  assert.match(first.urls[0], /^\/api\/noaa\?path=/);

  for (const failure of [
    async () => { throw new TypeError("rede"); },
    async () => ({ ok: true, json: async () => { throw new SyntaxError("era HTML"); } }),
    async () => ({ ok: false, status: 404 }),
  ]) {
    const fallback = fakeFetch([failure, async () => ({ ok: true, json: async () => ({ via: "worker" }) })]);
    assert.deepEqual(await fetchNoaaJson(path, undefined, fallback.implementation), { via: "worker" });
    assert(fallback.urls[1].startsWith(NOAA_PROXY_URL + "?url="));
    assert(fallback.urls[1].includes(encodeURIComponent("https://services.swpc.noaa.gov" + path)));
  }
});

test("o cliente não troca de proxy quando a consulta foi cancelada e falha se ambos falharem", async () => {
  const aborted = fakeFetch([async () => { throw new DOMException("cancelado", "AbortError"); }]);
  await assert.rejects(fetchNoaaJson("/x.json", undefined, aborted.implementation), { name: "AbortError" });
  assert.equal(aborted.urls.length, 1);

  const both = fakeFetch([async () => ({ ok: false, status: 500 }), async () => ({ ok: false, status: 502 })]);
  await assert.rejects(fetchNoaaJson("/x.json", undefined, both.implementation), /HTTP 502/);
});
