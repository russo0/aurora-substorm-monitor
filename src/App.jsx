import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./i18n";
import { useTranslation } from "react-i18next";
import DataCard from "./components/DataCard";
import LocalForecastPanel from "./components/LocalForecastPanel";
import WindyCloudMap from "./components/WindyCloudMap";
import WebcamGallery from "./components/WebcamGallery";
import HuxtForecast from "./components/HuxtForecast";
import LocationSelector from "./components/LocationSelector";
import ViewingNotice from "./components/ViewingNotice";
import AlertSettings from "./components/AlertSettings";
import { OVERKALIX } from "./utils/locations";
import { selectMagnetometers } from "./utils/magnetometerStations";
import { fetchNoaaJson, settle } from "./utils/noaaClient";
import {
  EMPTY_SNAPSHOT,
  buildSolarSnapshot,
  solarFreshness,
} from "./utils/solarData";
import {
  buildWeatherPoints,
  buildGroundAssessment,
  buildObservationAssessment,
  getAuroraChance,
  getMoonInfo,
  buildOvationAssessment,
  buildSolarAssessment,
  buildWeatherAssessment,
} from "./utils/auroraForecast";
import { usePolling } from "./hooks/usePolling";
import { useAuroraAlerts } from "./hooks/useAuroraAlerts";

const SOLAR_REFRESH_MS = 60 * 1000;
const LOCAL_REFRESH_MS = 5 * 60 * 1000;
// O Kp planetário só muda de 3 em 3 horas: consultar a cada 5 min basta.
const KP_REFRESH_MS = 5 * 60 * 1000;

// O gráfico (recharts) e o mapa (d3-geo + contornos dos países) são pesados:
// saem do pacote principal e carregam à parte.
const SolarWindPanel = lazy(() => import("./components/SolarWindPanel"));
const OvalMap = lazy(() => import("./components/OvalMap"));

// The observation journal is intentionally local only. Vite replaces
// import.meta.env.DEV at build time, so the public production site never
// loads the form or exposes a place for visitors to write observations.
const AuroraJournal = import.meta.env.DEV
  ? lazy(() => import("./components/AuroraJournal"))
  : null;

async function fetchWeatherForecast(location, points, signal) {
  const params = new URLSearchParams({
    latitude: points.map((point) => point.latitude.toFixed(4)).join(","),
    longitude: points.map((point) => point.longitude.toFixed(4)).join(","),
    hourly: "cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,is_day",
    forecast_days: "2",
    timezone: location.timezone || "auto",
    timeformat: "unixtime",
  });
  const response = await fetch("https://api.open-meteo.com/v1/forecast?" + params, { signal });

  if (!response.ok) {
    throw new Error("Previsão do tempo respondeu com HTTP " + response.status);
  }

  return response.json();
}

async function fetchGroundActivity(stations, signal) {
  const minuteKey = Math.floor(Date.now() / 60000);
  const params = new URLSearchParams({ minute: minuteKey });
  if (stations) params.set("stations", stations.map(station => station.id).join(","));
  const response = await fetch("/api/magnetometers?" + params, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Magnetômetros responderam com HTTP " + response.status);
  return response.json();
}

function usePWANewVersion() {
  const [waitingWorker, setWaitingWorker] = useState(null);
  const [showBanner, setShowBanner] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return undefined;

    navigator.serviceWorker.getRegistrations().then((registrations) => {
      registrations.forEach((registration) => {
        registration.onupdatefound = () => {
          const newWorker = registration.installing || registration.waiting;
          if (newWorker && newWorker.state === "installed") {
            setWaitingWorker(newWorker);
            setShowBanner(true);
          }
        };
        if (registration.waiting) {
          setWaitingWorker(registration.waiting);
          setShowBanner(true);
        }
      });
    });

    return undefined;
  }, []);

  const updateApp = () => {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
    window.location.reload();
  };

  return showBanner ? updateApp : null;
}

function getColor(type, value) {
  if (!Number.isFinite(value)) return "#FFF";
  if (type === "bz") return value < -2 ? "#32FF8F" : "#FFF";
  if (type === "wind") return value > 400 ? "#32FF8F" : "#FFF";
  if (type === "kp") {
    if (value >= 6) return "#FF3232";
    if (value >= 4) return "#FFD700";
    return "#32FF8F";
  }
  if (type === "bt") {
    if (value >= 10) return "#FF3232";
    if (value >= 7) return "#FFD700";
    return "#32FF8F";
  }
  return "#32FF8F";
}

function numberDisplay(value, formatter) {
  return Number.isFinite(value) ? formatter(value) : "--";
}

function formatAge(minutes, t) {
  if (minutes === null || minutes === undefined) return "--";
  return minutes >= 120
    ? t("data.agoHours", { count: Math.round(minutes / 60) })
    : t("data.agoMinutes", { count: minutes });
}

export default function App() {
  const { t, i18n } = useTranslation();
  const isLocalPage = /^\/local\/?$/.test(window.location.pathname);
  const [location, setLocation] = useState(isLocalPage ? null : OVERKALIX);
  const weatherPoints = useMemo(() => location ? buildWeatherPoints(location, isLocalPage) : [], [location, isLocalPage]);
  const stations = useMemo(() => isLocalPage ? selectMagnetometers(location) : null, [location, isLocalPage]);
  const [data, setData] = useState(EMPTY_SNAPSHOT);
  const [localForecast, setLocalForecast] = useState({
    oval: null,
    weather: null,
    ground: null,
    loading: true,
    error: null,
    updatedAt: null,
  });
  const [lastUpdate, setLastUpdate] = useState(null);
  const dataRef = useRef(EMPTY_SNAPSHOT);
  const kpFetchedAtRef = useRef(0);
  const localRequestRef = useRef(null);
  const updateApp = usePWANewVersion();

  useEffect(() => {
    const placeName = location?.source === "device" ? t("location.yours") : location?.name;
    document.title = isLocalPage
      ? `${t("location.localPage")}${placeName ? `: ${placeName}` : ""} | Aurora Monitor`
      : "Överkalix | Aurora Monitor";
  }, [isLocalPage, location, t]);

  const fetchAll = useCallback(async () => {
    const now = Date.now();
    const kpDue = now - kpFetchedAtRef.current >= KP_REFRESH_MS;

    // O arquivo rtsw_wind_1m traz velocidade e densidade (gráfico do painel) e
    // também serve de reserva quando o resumo de vento falha ou está velho.
    const [kp, wind, windSeries, mag, history] = await Promise.all([
      kpDue ? settle(fetchNoaaJson("/products/noaa-planetary-k-index.json")) : null,
      settle(fetchNoaaJson("/products/summary/solar-wind-speed.json")),
      settle(fetchNoaaJson("/json/rtsw/rtsw_wind_1m.json")),
      settle(fetchNoaaJson("/products/summary/solar-wind-mag-field.json")),
      settle(fetchNoaaJson("/json/rtsw/rtsw_mag_1m.json")),
    ]);
    if (kp?.status === "fulfilled") kpFetchedAtRef.current = now;

    const snapshot = buildSolarSnapshot({ kp, wind, windSeries, mag, history }, dataRef.current, now);
    dataRef.current = snapshot;
    setData(snapshot);
    setLastUpdate(Date.now());
  }, []);

  const fetchLocalForecast = useCallback(async () => {
    if (!location) return;
    localRequestRef.current?.abort();
    const controller = new AbortController();
    localRequestRef.current = controller;
    setLocalForecast((current) => ({ ...current, loading: true, error: null }));

    const [ovalResult, weatherResult, groundResult] = await Promise.allSettled([
      fetchNoaaJson("/json/ovation_aurora_latest.json", controller.signal),
      fetchWeatherForecast(location, weatherPoints, controller.signal),
      stations?.length === 0 ? Promise.resolve(null) : fetchGroundActivity(stations, controller.signal),
    ]);
    if (controller.signal.aborted) return;
    const errors = [];
    const oval =
      ovalResult.status === "fulfilled" ? buildOvationAssessment(ovalResult.value, location, isLocalPage) : null;
    const weather =
      weatherResult.status === "fulfilled" ? buildWeatherAssessment(weatherResult.value, new Date(), weatherPoints) : null;
    const ground =
      groundResult.status === "fulfilled" ? buildGroundAssessment(groundResult.value) : null;

    if (!oval) errors.push("forecast.ovalError");
    if (!weather) errors.push("forecast.weatherError");
    if (groundResult.status === "rejected") errors.push("forecast.groundError");

    setLocalForecast({
      oval,
      weather,
      ground,
      loading: false,
      error: errors,
      updatedAt: Date.now(),
    });
  }, [location, weatherPoints, stations, isLocalPage]);

  // Os dois ciclos pausam com a aba oculta e atualizam ao voltar.
  usePolling(fetchAll, SOLAR_REFRESH_MS);
  usePolling(fetchLocalForecast, LOCAL_REFRESH_MS);

  useEffect(() => () => localRequestRef.current?.abort(), []);

  function handleLocation(next) {
    localRequestRef.current?.abort();
    setLocalForecast({ oval: null, weather: null, ground: null, loading: true, error: null, updatedAt: null });
    setLocation(next);
  }

  const handleManualUpdate = () => {
    kpFetchedAtRef.current = 0;
    fetchAll();
    fetchLocalForecast();
  };

  const solar = buildSolarAssessment(data);
  const observation = location ? buildObservationAssessment({
    oval: localForecast.oval,
    weather: localForecast.weather,
    location,
  }) : null;
  const chance = getAuroraChance({
    solar,
    ground: localForecast.ground,
    oval: localForecast.oval,
  });
  const groundActivityNow =
    localForecast.ground?.fresh && ["elevated", "high"].includes(localForecast.ground.level);
  const portugueseSelected = i18n.language === "pt";
  const englishSelected = i18n.language === "en";

  const freshness = solarFreshness(data);
  const solarDelayed = freshness.magStale || freshness.windStale;
  const failedSources = Object.entries(data.errors)
    .filter(([, failed]) => failed)
    .map(([source]) => t("data.source" + source.charAt(0).toUpperCase() + source.slice(1)));
  const hasAnyData = [data.bz, data.wind, data.kp, data.bt].some(Number.isFinite);
  const moon = location ? getMoonInfo(new Date(), location) : null;

  // Avisos só na página principal (a atividade mostrada ali é a regional).
  const alerts = useAuroraAlerts(isLocalPage ? null : chance, {
    title: t("alerts.notifTitle", { level: t(`chance.${chance}`) }),
    body: t("alerts.notifBody"),
  });

  return (
    <div
      className="min-h-screen flex flex-col items-center px-2 pb-10"
      style={{ background: "radial-gradient(ellipse at 50% 10%, #183153 0%, #0B1C24 100%)" }}
    >
      {updateApp && (
        <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-xl border-2 border-white bg-auroraGreen px-6 py-3 text-black shadow-xl animate-pulse">
          <span>{t("pwa.newVersion")}</span>
          <button
            className="rounded-lg bg-auroraPurple px-3 py-1 font-semibold text-white shadow hover:bg-[#131e28]"
            onClick={updateApp}
          >
            {t("pwa.update")}
          </button>
        </div>
      )}

      <div className="w-full max-w-4xl pt-8 flex flex-col items-center">
        <h1 className="mb-2 select-none bg-gradient-to-r from-auroraGreen to-auroraPurple bg-clip-text text-2xl font-bold text-transparent md:text-4xl">
          {t("Monitor de Aurora")}
        </h1>
        <div className="mb-6 flex gap-2">
          <button
            type="button"
            className={[
              "flex h-9 w-9 items-center justify-center rounded-full border-2 text-2xl transition",
              portugueseSelected ? "border-auroraGreen bg-[#223944]" : "border-gray-400 bg-[#161f27]",
            ].join(" ")}
            aria-label="Trocar para Português"
            onClick={() => i18n.changeLanguage("pt")}
          >
            🇧🇷
          </button>
          <button
            type="button"
            className={[
              "flex h-9 w-9 items-center justify-center rounded-full border-2 text-2xl transition",
              englishSelected ? "border-auroraGreen bg-[#223944]" : "border-gray-400 bg-[#161f27]",
            ].join(" ")}
            aria-label="Switch to English"
            onClick={() => i18n.changeLanguage("en")}
          >
            🇬🇧
          </button>
        </div>

        <nav aria-label={t("location.navigation")} className="mb-5 flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-black/15 px-4 py-3 text-sm">
          <span className="font-semibold text-white">{t(isLocalPage ? "location.localPage" : "location.homeLabel")}</span>
          <a href={isLocalPage ? "/" : "/local/"} className="rounded-lg border border-auroraGreen/50 bg-auroraGreen/10 px-3 py-2 !text-auroraGreen hover:!text-white">{t(isLocalPage ? "location.back" : "location.myLocation")}</a>
        </nav>

        {isLocalPage && <LocationSelector location={location} onSelect={handleLocation} />}

        <ViewingNotice observation={observation} t={t} />

        {data.failedAll && (
          <div role="status" className="mb-3 w-full rounded-xl border border-amber-300/50 bg-amber-300/10 px-4 py-3 text-left text-sm text-amber-100">
            {t(hasAnyData ? "data.failed" : "data.failedEmpty")}
          </div>
        )}
        {!data.failedAll && failedSources.length > 0 && (
          <div role="status" className="mb-3 w-full rounded-xl border border-amber-300/50 bg-amber-300/10 px-4 py-3 text-left text-sm text-amber-100">
            {t("data.partial", { sources: failedSources.join(", ") })}
          </div>
        )}
        {solarDelayed && (
          <div role="status" className="mb-3 w-full rounded-xl border border-amber-300/50 bg-amber-300/10 px-4 py-3 text-left text-sm text-amber-100">
            {t("data.solarStale", { count: Math.max(freshness.ages.mag ?? 0, freshness.ages.wind ?? 0) })}
          </div>
        )}

        <div className="mb-2 grid w-full grid-cols-1 gap-4 md:grid-cols-4">
          <DataCard
            title={t("BZ (IMF)")}
            value={numberDisplay(data.bz, (value) => value.toFixed(1))}
            unit="nT"
            color={freshness.magStale ? "#9AA5B1" : getColor("bz", data.bz)}
            note={freshness.magStale ? `${t("data.stale")} · ${formatAge(freshness.ages.mag, t)}` : null}
          />
          <DataCard
            title={t("Vento Solar")}
            value={numberDisplay(data.wind, (value) => Math.round(value))}
            unit="km/s"
            color={freshness.windStale ? "#9AA5B1" : getColor("wind", data.wind)}
            note={freshness.windStale ? `${t("data.stale")} · ${formatAge(freshness.ages.wind, t)}` : null}
          />
          <DataCard
            title={t("Índice Kp")}
            value={numberDisplay(data.kp, (value) => value.toFixed(1))}
            unit=""
            color={freshness.kpStale ? "#9AA5B1" : getColor("kp", data.kp)}
            note={freshness.kpStale ? t("data.kpStale") : null}
          />
          <DataCard
            title={t("Índice Bt")}
            value={numberDisplay(data.bt, (value) => value.toFixed(1))}
            unit="nT"
            color={freshness.magStale ? "#9AA5B1" : getColor("bt", data.bt)}
            note={freshness.magStale ? `${t("data.stale")} · ${formatAge(freshness.ages.mag, t)}` : null}
          />
        </div>
        <div className="mb-4 flex w-full flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-slate-300">
          <span>
            {data.time
              ? t("data.satellite", { time: data.time.replace("T", " ").slice(11, 16), age: formatAge(freshness.ages.mag, t) })
              : ""}
          </span>
          {moon && (
            <span>
              {t("moon.line", { percent: moon.illumination, state: t(moon.aboveHorizon ? "moon.up" : "moon.down") })}
              {moon.illumination >= 70 && moon.aboveHorizon ? ` · ${t("moon.bright")}` : ""}
            </span>
          )}
        </div>

        {!isLocalPage && chance === "high" && (
          <div className="mb-2 flex w-full flex-col items-center rounded-xl bg-auroraPurple/80 p-4 shadow-lg animate-pulse">
            <div className="text-xl font-bold tracking-wider text-white">{t("ALERTA!")}</div>
            <div className="font-medium text-white">
              {t(groundActivityNow ? "Atividade geomagnética forte detectada na região!" : "Alerta! Alta chance de subtempestade!")}
            </div>
          </div>
        )}

        {!isLocalPage && <div className="mb-3 flex items-center gap-2 text-lg text-white">
          <span>{t("Atividade auroral regional")}:</span>
          <span className="text-xl font-semibold">{t(`chance.${chance}`)}</span>
        </div>}

        {!isLocalPage && <AlertSettings alerts={alerts} />}

        {!isLocalPage && <HuxtForecast />}
        {location && <>
        <LocalForecastPanel
          key={`${location.latitude},${location.longitude}`}
          location={location}
          isLocalPage={isLocalPage}
          stations={stations}
          solar={solar}
          oval={localForecast.oval}
          weather={localForecast.weather}
          observation={observation}
          ground={localForecast.ground}
          loading={localForecast.loading}
          error={localForecast.error}
          updatedAt={localForecast.updatedAt}
        />

        <Suspense fallback={<div className="mt-5 h-[420px] w-full rounded-2xl bg-[#101d27]/90" aria-hidden="true" />}>
          <OvalMap
            key={`${location.latitude},${location.longitude}`}
            location={location}
            oval={localForecast.oval}
            loading={localForecast.loading}
          />
        </Suspense>

        <WindyCloudMap location={location} isLocalPage={isLocalPage} />
        </>}
        {isLocalPage && <HuxtForecast />}
        <Suspense fallback={<div className="mt-4 h-[420px] w-full rounded-2xl bg-[#161f27]" aria-hidden="true" />}>
          <SolarWindPanel data={data} freshness={freshness} />
        </Suspense>
        <div className="mt-4 mb-4 flex w-full justify-center">
          <button
            className="rounded-lg border border-white bg-[#183153] px-3 py-1 text-sm text-white transition hover:bg-auroraGreen hover:text-black"
            onClick={handleManualUpdate}
          >
            {t("Atualizar agora")}
          </button>
        </div>
        <div className="mt-2 text-xs text-white">
          {t("Última atualização")}: {lastUpdate ? new Date(lastUpdate).toLocaleTimeString() : "--"}
        </div>
        {!isLocalPage && AuroraJournal && (
          <div className="mt-6 w-full">
            <Suspense fallback={null}>
              <AuroraJournal data={data} />
            </Suspense>
          </div>
        )}
      </div>
      {isLocalPage && <h2 className="mt-8 mb-4 text-lg font-semibold text-white">{t("location.webcams")}</h2>}
      <WebcamGallery />
    </div>
  );
}
