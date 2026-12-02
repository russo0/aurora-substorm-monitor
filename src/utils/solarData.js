import { parseNoaaTimestamp } from "./noaaTime.js";
import { dynamicPressureNPa } from "./solarSeries.js";

// Leituras de satélite com mais de 15 min não são tratadas como "ao vivo".
export const SOLAR_STALE_MINUTES = 15;
// O Kp planetário sai de 3 em 3 horas; acima de 4 h algo está errado.
export const KP_STALE_MINUTES = 240;
// O painel de vento solar mostra até 24 h.
const HISTORY_WINDOW_MS = 24 * 60 * 60 * 1000;

export const EMPTY_SNAPSHOT = Object.freeze({
  bz: null,
  by: null,
  bt: null,
  wind: null,
  kp: null,
  bzHistory: [],
  windHistory: [],
  time: null,
  windTime: null,
  kpTime: null,
  errors: Object.freeze({ kp: false, wind: false, mag: false }),
  failedAll: false,
});

export function numberOrNull(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function latestValidRecord(records, isValid) {
  if (!Array.isArray(records)) return null;

  let best = null;
  let bestTime = -Infinity;
  for (const record of records) {
    if (!record || !isValid(record)) continue;
    const parsed = parseNoaaTimestamp(record.time_tag);
    const time = Number.isFinite(parsed) ? parsed : -Infinity;
    if (best === null || time >= bestTime) {
      best = record;
      bestTime = time;
    }
  }
  return best;
}

export function ageMinutes(timeTag, now = Date.now()) {
  const timestamp = parseNoaaTimestamp(timeTag);
  return Number.isFinite(timestamp) ? Math.max(0, Math.round((now - timestamp) / 60000)) : null;
}

function isNewer(candidateTime, referenceTime) {
  const candidate = parseNoaaTimestamp(candidateTime);
  const reference = parseNoaaTimestamp(referenceTime);
  if (!Number.isFinite(candidate)) return false;
  return !Number.isFinite(reference) || candidate > reference;
}

function newestCandidate(candidates) {
  return candidates.reduce((best, candidate) => (isNewer(candidate.time, best.time) ? candidate : best));
}

const fulfilled = (result) => result?.status === "fulfilled";

function byTime(first, second) {
  return first.ts - second.ts;
}

function buildMagHistory(records, now) {
  return records
    .filter(
      (item) =>
        item?.active !== false &&
        Number.isFinite(parseNoaaTimestamp(item.time_tag)) &&
        numberOrNull(item.bz_gsm) !== null &&
        numberOrNull(item.bt) !== null
    )
    .map((item) => ({
      ts: parseNoaaTimestamp(item.time_tag),
      time: item.time_tag.slice(11, 16),
      timeTag: item.time_tag,
      bx: numberOrNull(item.bx_gsm),
      by: numberOrNull(item.by_gsm),
      bz: numberOrNull(item.bz_gsm),
      bt: numberOrNull(item.bt),
    }))
    .filter((item) => item.ts >= now - HISTORY_WINDOW_MS)
    .sort(byTime);
}

function buildWindHistory(records, now) {
  return records
    .filter((item) => item?.active !== false && Number.isFinite(parseNoaaTimestamp(item.time_tag)))
    .map((item) => {
      const speed = numberOrNull(item.proton_speed);
      const density = numberOrNull(item.proton_density);
      return {
        ts: parseNoaaTimestamp(item.time_tag),
        timeTag: item.time_tag,
        speed,
        density,
        pressure: dynamicPressureNPa(density, speed),
      };
    })
    .filter((item) => (item.speed !== null || item.density !== null) && item.ts >= now - HISTORY_WINDOW_MS)
    .sort(byTime);
}

// Junta as respostas do NOAA (no formato de Promise.allSettled) com o estado
// anterior. Uma fonte que falha NÃO apaga o último valor conhecido: ele fica na
// tela, com a idade crescendo e os avisos de "atrasado" ligados. Uma fonte
// ausente em `results` (null/undefined) significa "não consultada agora".
//   kp        noaa-planetary-k-index.json
//   wind      resumo da velocidade do vento (summary)
//   windSeries rtsw_wind_1m.json (velocidade e densidade, 1 min)
//   mag       resumo do campo magnético (summary)
//   history   rtsw_mag_1m.json (Bx, By, Bz, Bt, 1 min)
export function buildSolarSnapshot(results, previous = EMPTY_SNAPSHOT, now = Date.now()) {
  const { kp: kpResult, wind: windResult, windSeries, mag: magResult, history: historyResult } = results;
  const errors = { kp: false, wind: false, mag: false };
  let { kp, kpTime, wind, windTime, bz, by, bt, time, bzHistory, windHistory } = previous;
  windHistory ??= [];

  if (kpResult) {
    const record = fulfilled(kpResult)
      ? latestValidRecord(kpResult.value, (item) => numberOrNull(item.Kp) !== null)
      : null;
    if (record) {
      kp = numberOrNull(record.Kp);
      kpTime = record.time_tag ?? null;
    } else {
      errors.kp = true;
    }
  }

  if (windResult || windSeries) {
    const candidates = [];
    const summary = fulfilled(windResult)
      ? latestValidRecord(windResult.value, (item) => numberOrNull(item.proton_speed) !== null)
      : null;
    if (summary) candidates.push({ value: numberOrNull(summary.proton_speed), time: summary.time_tag ?? null });

    if (fulfilled(windSeries) && Array.isArray(windSeries.value)) {
      windHistory = buildWindHistory(windSeries.value, now);
      const latest = [...windHistory].reverse().find((item) => item.speed !== null);
      if (latest) candidates.push({ value: latest.speed, time: latest.timeTag });
    }

    if (candidates.length) {
      const best = newestCandidate(candidates);
      wind = best.value;
      windTime = best.time;
    } else {
      errors.wind = true;
    }
  }

  if (magResult || historyResult) {
    const candidates = [];

    const summary = fulfilled(magResult)
      ? latestValidRecord(
          magResult.value,
          (item) => numberOrNull(item.bz_gsm) !== null && numberOrNull(item.bt) !== null
        )
      : null;
    if (summary) {
      candidates.push({
        bz: numberOrNull(summary.bz_gsm),
        by: numberOrNull(summary.by_gsm),
        bt: numberOrNull(summary.bt),
        time: summary.time_tag ?? null,
      });
    }

    if (fulfilled(historyResult) && Array.isArray(historyResult.value)) {
      bzHistory = buildMagHistory(historyResult.value, now);
      const latest = [...bzHistory].reverse().find((item) => item.by !== null);
      if (latest) {
        candidates.push({ bz: latest.bz, by: latest.by, bt: latest.bt, time: latest.timeTag });
      }
    }

    if (candidates.length) {
      // Vale a leitura mais recente, venha do resumo ou do histórico.
      const best = newestCandidate(candidates);
      bz = best.bz;
      bt = best.bt;
      by = best.by ?? candidates.find((candidate) => candidate.by !== null)?.by ?? by;
      time = best.time;
    } else {
      errors.mag = true;
    }
  }

  const requested = [kpResult, windResult, windSeries, magResult, historyResult].filter(Boolean);
  const failedAll = requested.length > 0 && requested.every((result) => result.status === "rejected");

  return { bz, by, bt, wind, kp, bzHistory, windHistory, time, windTime, kpTime, errors, failedAll };
}

export function dataAges(snapshot, now = Date.now()) {
  return {
    mag: ageMinutes(snapshot.time, now),
    wind: ageMinutes(snapshot.windTime, now),
    kp: ageMinutes(snapshot.kpTime, now),
  };
}

export function solarFreshness(snapshot, now = Date.now()) {
  const ages = dataAges(snapshot, now);
  return {
    ages,
    magStale: ages.mag !== null && ages.mag > SOLAR_STALE_MINUTES,
    windStale: ages.wind !== null && ages.wind > SOLAR_STALE_MINUTES,
    kpStale: ages.kp !== null && ages.kp > KP_STALE_MINUTES,
  };
}
