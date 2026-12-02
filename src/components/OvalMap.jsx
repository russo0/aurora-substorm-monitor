import React, { useEffect, useMemo, useRef, useState } from "react";
import { geoAzimuthalEquidistant, geoGraticule, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import world from "world-atlas/countries-110m.json";
import { useTranslation } from "react-i18next";
import { parseNoaaTimestamp } from "../utils/noaaTime";
import {
  LEGEND_STOPS,
  MAP_HEIGHT,
  MAP_RADIUS_DEGREES,
  MAP_WIDTH,
  buildPointIndex,
  formatCoordinates,
  intensityColor,
  mapCenter,
  pointKey,
} from "../utils/ovalMap";

// Contornos em baixa resolução (Natural Earth 1:110m, domínio público).
const LAND = feature(world, world.objects.land);
const BORDERS = mesh(world, world.objects.countries, (a, b) => a !== b);
const GRATICULE = geoGraticule().step([30, 10])();
const LATITUDE_LABELS = [50, 60, 70, 80];
const RADIANS = Math.PI / 180;
const LEGEND_GRADIENT = `linear-gradient(to right, ${LEGEND_STOPS.map((stop) => `${intensityColor(stop)} ${stop}%`).join(", ")})`;

function buildProjection(center) {
  return geoAzimuthalEquidistant()
    .rotate([-center.longitude, -center.latitude])
    .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2])
    .scale(MAP_WIDTH / 2 / (MAP_RADIUS_DEGREES * RADIANS))
    .precision(0.3);
}

function drawMap(canvas, { projection, points, location, name }) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(MAP_WIDTH * ratio);
  canvas.height = Math.round(MAP_HEIGHT * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);

  const path = geoPath(projection, context);
  const inside = (point) => point && point[0] >= -10 && point[0] <= MAP_WIDTH + 10 && point[1] >= -10 && point[1] <= MAP_HEIGHT + 10;

  context.fillStyle = "#0b1c24";
  context.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

  context.beginPath();
  path(LAND);
  context.fillStyle = "#17333f";
  context.fill();

  // Pontos mais fortes por último, para ficarem por cima.
  const radius = Math.max(2.5, projection.scale() * 0.85 * RADIANS);
  const ordered = [...points].sort((first, second) => first[2] - second[2]);
  for (const [longitude, latitude, intensity] of ordered) {
    const point = projection([longitude, latitude]);
    const color = intensityColor(intensity);
    if (!color || !inside(point)) continue;
    context.beginPath();
    context.arc(point[0], point[1], radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  }

  context.lineWidth = 0.7;
  context.strokeStyle = "rgba(255, 255, 255, 0.10)";
  context.beginPath();
  path(GRATICULE);
  context.stroke();

  context.strokeStyle = "rgba(170, 200, 210, 0.55)";
  context.beginPath();
  path(LAND);
  context.stroke();
  context.strokeStyle = "rgba(160, 190, 200, 0.28)";
  context.beginPath();
  path(BORDERS);
  context.stroke();

  context.font = "11px system-ui, sans-serif";
  context.fillStyle = "rgba(226, 232, 240, 0.7)";
  context.textBaseline = "middle";
  for (const latitude of LATITUDE_LABELS) {
    const point = projection([projection.invert([MAP_WIDTH / 2, MAP_HEIGHT / 2])[0], latitude]);
    if (inside(point)) context.fillText(`${latitude}°N`, point[0] + 4, point[1] - 6);
  }

  const marker = projection([location.longitude, location.latitude]);
  if (inside(marker)) {
    context.beginPath();
    context.arc(marker[0], marker[1], 7, 0, Math.PI * 2);
    context.lineWidth = 2;
    context.strokeStyle = "#ffffff";
    context.stroke();
    context.beginPath();
    context.arc(marker[0], marker[1], 3, 0, Math.PI * 2);
    context.fillStyle = "#ffffff";
    context.fill();

    context.font = "bold 12px system-ui, sans-serif";
    context.lineWidth = 3;
    context.strokeStyle = "rgba(11, 28, 36, 0.9)";
    context.strokeText(name, marker[0] + 11, marker[1] + 1);
    context.fillStyle = "#ffffff";
    context.fillText(name, marker[0] + 11, marker[1] + 1);
  }
}

export default function OvalMap({ location, oval, loading }) {
  const { t } = useTranslation();
  const canvasRef = useRef(null);
  const [hover, setHover] = useState(null);

  const name = location.source === "device" ? t("location.yours") : location.name;
  const points = oval?.mapPoints;
  const center = useMemo(() => mapCenter(location), [location]);
  const projection = useMemo(() => buildProjection(center), [center]);
  const index = useMemo(() => buildPointIndex(points), [points]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !points) return;
    try {
      drawMap(canvas, { projection, points, location, name });
    } catch (error) {
      console.error("Erro ao desenhar o mapa do oval:", error);
    }
  }, [projection, points, location, name]);

  function updateHover(event) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = ((event.clientX - box.left) * MAP_WIDTH) / box.width;
    const y = ((event.clientY - box.top) * MAP_HEIGHT) / box.height;
    const coordinates = projection.invert([x, y]);
    if (!coordinates || !Number.isFinite(coordinates[0]) || !Number.isFinite(coordinates[1])) {
      setHover(null);
      return;
    }
    const [longitude, latitude] = coordinates;
    setHover({ longitude, latitude, value: index.get(pointKey(longitude, latitude)) ?? 0 });
  }

  const forecastTimestamp = parseNoaaTimestamp(oval?.forecastTime ?? oval?.observationTime);
  const forecastTime = Number.isFinite(forecastTimestamp)
    ? new Date(forecastTimestamp).toISOString().slice(11, 16) + " UTC"
    : null;

  return (
    <section className="mt-5 w-full rounded-2xl border border-sky-300/30 bg-[#101d27]/90 p-4 text-left shadow-xl" aria-labelledby="oval-map-heading">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <h2 id="oval-map-heading" className="text-lg font-bold text-white">{t("ovalMap.title")}</h2>
          <p className="text-xs text-slate-300">{t("ovalMap.subtitle")}</p>
        </div>
        {forecastTime && <span className="text-xs text-slate-400">{t("ovalMap.forecastFor", { time: forecastTime })}</span>}
      </div>

      {!points ? (
        <div className="mt-3 flex h-[260px] items-center justify-center rounded-xl bg-[#0d1820]/70 px-4 text-center text-sm text-slate-300">
          {t(loading ? "ovalMap.loading" : "ovalMap.unavailable")}
        </div>
      ) : (
        <>
          <div className="mt-3 overflow-hidden rounded-xl border border-white/10">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={t("ovalMap.aria", { name, value: oval.localIntensity })}
              className="block h-auto w-full cursor-crosshair"
              style={{ touchAction: "pan-y", aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}` }}
              onPointerMove={updateHover}
              onPointerDown={updateHover}
              onPointerLeave={() => setHover(null)}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate-300">
            <span aria-live="off">
              {hover
                ? t("ovalMap.hover", { place: formatCoordinates(hover.latitude, hover.longitude), value: hover.value })
                : t("ovalMap.hint")}
            </span>
            <span className="flex items-center gap-2">
              <span>0</span>
              <span className="h-2.5 w-28 rounded-full border border-white/10" style={{ background: LEGEND_GRADIENT }} aria-hidden="true" />
              <span>100</span>
            </span>
          </div>
        </>
      )}

      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{t("ovalMap.note")}</p>
    </section>
  );
}
