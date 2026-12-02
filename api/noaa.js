import { parseNoaaTimestamp } from "../src/utils/noaaTime.js";

// Proxy de leitura para o NOAA SWPC, pensado para rodar na Vercel.
// - Só aceita caminhos de uma lista fechada (nada de URL arbitrária).
// - Responde com Cache-Control para o CDN compartilhar uma única consulta
//   entre todos os visitantes em vez de uma por aba por minuto.
// - Reduz o tamanho dos arquivos grandes (rtsw 1 dia, oval) antes de enviar.

const UPSTREAM = "https://services.swpc.noaa.gov";
// O painel de vento solar mostra até 24 h; o resto do arquivo não é enviado.
const HISTORY_MS = 24 * 60 * 60 * 1000;

function trimRtsw(fields) {
  return (payload, now) => {
    if (!Array.isArray(payload)) return payload;
    return payload
      .filter((record) => parseNoaaTimestamp(record?.time_tag) >= now - HISTORY_MS)
      .map((record) => Object.fromEntries(fields.filter((field) => field in record).map((field) => [field, record[field]])));
  };
}

// O oval do OVATION traz ~65 mil pontos do globo (longitude 0–360). Ficam:
// - a região coberta pelo app (Europa e Islândia, lat >= 25, lon -40–60), que
//   alimenta o cálculo do sinal local, inclusive os pontos com intensidade 0;
// - a calota polar (lat >= 55) em todas as longitudes, para o mapa do oval
//   não ficar com buraco do outro lado do polo.
export function trimOvation(payload) {
  if (!Array.isArray(payload?.coordinates)) return payload;
  return {
    ...payload,
    coordinates: payload.coordinates.filter((point) => {
      const longitude = point?.[0];
      const latitude = point?.[1];
      if (!(latitude >= 25)) return false;
      return latitude >= 55 || longitude >= 320 || longitude <= 60;
    }),
  };
}

export const NOAA_PATHS = Object.freeze({
  "/products/noaa-planetary-k-index.json": { ttl: 300 },
  "/products/summary/solar-wind-speed.json": { ttl: 30 },
  "/products/summary/solar-wind-mag-field.json": { ttl: 30 },
  "/json/rtsw/rtsw_mag_1m.json": { ttl: 30, trim: trimRtsw(["time_tag", "bx_gsm", "bz_gsm", "by_gsm", "bt", "active", "source"]) },
  "/json/rtsw/rtsw_wind_1m.json": { ttl: 30, trim: trimRtsw(["time_tag", "proton_speed", "proton_density", "active", "source"]) },
  "/json/ovation_aurora_latest.json": { ttl: 120, trim: trimOvation },
});

function fail(response, status, message) {
  response.setHeader("Cache-Control", "no-store");
  return response.status(status).json({ error: message });
}

export default async function handler(request, response) {
  if (request.method && request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return fail(response, 405, "Method not allowed");
  }

  const path = new URL(request.url, "https://aurora.invalid").searchParams.get("path") ?? "";
  if (!Object.hasOwn(NOAA_PATHS, path)) return fail(response, 400, "Unsupported NOAA path.");
  const entry = NOAA_PATHS[path];

  try {
    const upstream = await fetch(UPSTREAM + path, {
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
      headers: { "User-Agent": "Aurora-Monitor/1.0" },
    });
    if (!upstream.ok) return fail(response, 502, `NOAA responded with HTTP ${upstream.status}`);
    const payload = await upstream.json();
    const body = entry.trim ? entry.trim(payload, Date.now()) : payload;
    response.setHeader("Cache-Control", `public, s-maxage=${entry.ttl}, stale-while-revalidate=${entry.ttl * 2}`);
    return response.status(200).json(body);
  } catch {
    return fail(response, 502, "NOAA data is temporarily unavailable.");
  }
}
