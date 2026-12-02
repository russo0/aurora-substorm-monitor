import { parseNoaaTimestamp } from "./noaaTime.js";

// Leituras de satélite com mais de 15 min não são tratadas como "ao vivo".
export const SOLAR_STALE_MINUTES = 15;
// O Kp planetário sai de 3 em 3 horas; acima de 4 h algo está errado.
export const KP_STALE_MINUTES = 240;
const HISTORY_WINDOW_MS = 6 * 60 * 60 * 1000;

export const EMPTY_SNAPSHOT = Object.freeze({
  bz: null,
  by: null,
  bt: null,
  wind: null,
  kp: null,
  bzHistory: [],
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

// Junta as respostas do NOAA (no formato de Promise.allSettled) com o estado
// anterior. Uma fonte que falha NÃO apaga o último valor conhecido: ele fica na
// tela, com a idade crescendo e os avisos de "atrasado" ligados. Uma fonte
// ausente em `results` (null/undefined) significa "não consultada agora".
export function buildSolarSnapshot(results, previous = EMPTY_SNAPSHOT, now = Date.now()) {
  const { kp: kpResult, wind: windResult, mag: magResult, history: historyResult, windFallback } = results;
  const errors = { kp: false, wind: false, mag: false };
  let { kp, kpTime, wind, windTime, bz, by, bt, time, bzHistory } = previous;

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

  if (windResult || windFallback) {
    let candidate = null;
    const summary = fulfilled(windResult)
      ? latestValidRecord(windResult.value, (item) => numberOrNull(item.proton_speed) !== null)
      : null;
    if (summary) candidate = { value: numberOrNull(summary.proton_speed), time: summary.time_tag ?? null };

    const fallback = fulfilled(windFallback)
      ? latestValidRecord(windFallback.value, (item) => item.active !== false && numberOrNull(item.proton_speed) !== null)
      : null;
    if (fallback) {
      const alternative = { value: numberOrNull(fallback.proton_speed), time: fallback.time_tag ?? null };
      if (!candidate || isNewer(alternative.time, candidate.time)) candidate = alternative;
    }

    if (candidate) {
      wind = candidate.value;
      windTime = candidate.time;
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
      const history = historyResult.value
        .filter(
          (item) =>
            item?.active !== false &&
            Number.isFinite(parseNoaaTimestamp(item.time_tag)) &&
            numberOrNull(item.bz_gsm) !== null &&
            numberOrNull(item.bt) !== null
        )
        .sort((first, second) => parseNoaaTimestamp(first.time_tag) - parseNoaaTimestamp(second.time_tag));

      bzHistory = history
        .filter((item) => parseNoaaTimestamp(item.time_tag) >= now - HISTORY_WINDOW_MS)
        .map((item) => ({
          time: item.time_tag.slice(11, 16),
          timeTag: item.time_tag,
          bz: numberOrNull(item.bz_gsm),
          bt: numberOrNull(item.bt),
          by: numberOrNull(item.by_gsm),
        }));

      const latest = latestValidRecord(history, (item) => numberOrNull(item.by_gsm) !== null);
      if (latest) {
        candidates.push({
          bz: numberOrNull(latest.bz_gsm),
          by: numberOrNull(latest.by_gsm),
          bt: numberOrNull(latest.bt),
          time: latest.time_tag,
        });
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

  const requested = [kpResult, windResult, magResult, historyResult].filter(Boolean);
  const failedAll = requested.length > 0 && requested.every((result) => result.status === "rejected");

  return { bz, by, bt, wind, kp, bzHistory, time, windTime, kpTime, errors, failedAll };
}

export function needsWindFallback(snapshot, now = Date.now()) {
  if (snapshot.wind === null) return true;
  const age = ageMinutes(snapshot.windTime, now);
  return age !== null && age > SOLAR_STALE_MINUTES;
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
