import React, { useMemo, useState } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { useTranslation } from "react-i18next";
import {
  METRICS,
  SERIES_HOURS,
  chartDomain,
  latestValue,
  seriesFor,
  travelTimeMinutes,
} from "../utils/solarSeries";

const METRIC_ORDER = ["bz", "by", "bt", "speed", "density", "pressure"];
const COLORS = {
  bz: "#32FF8F",
  by: "#5CE1E6",
  bt: "#FFD700",
  speed: "#C77DFF",
  density: "#7DB7FF",
  pressure: "#FF9F5A",
};
const HOUR_MS = 60 * 60 * 1000;
// Intervalo entre marcas do eixo (em minutos, alinhado ao UTC).
const TICK_MINUTES = { 2: 30, 6: 60, 24: 240 };

function formatUtcTime(timestamp) {
  return new Date(timestamp).toISOString().slice(11, 16);
}

function formatUtcDateTime(timestamp) {
  return new Date(timestamp).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function buildTicks(start, end, hours) {
  const step = (TICK_MINUTES[hours] ?? 60) * 60 * 1000;
  const ticks = [];
  for (let tick = Math.ceil(start / step) * step; tick <= end; tick += step) ticks.push(tick);
  return ticks;
}

function Stat({ label, value, unit, note }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#0d1820]/80 p-3">
      <div className="text-xs uppercase tracking-wide text-slate-300">{label}</div>
      <div className="mt-1 flex items-end gap-1">
        <span className="text-2xl font-bold text-white">{value}</span>
        {unit && <span className="pb-0.5 text-sm text-slate-300">{unit}</span>}
      </div>
      {note && <div className="mt-1 text-[11px] leading-snug text-slate-400">{note}</div>}
    </div>
  );
}

function ToggleGroup({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={[
            "rounded-lg border px-3 py-1.5 text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-auroraGreen",
            value === option.id
              ? "border-auroraGreen bg-auroraGreen/15 font-semibold text-white"
              : "border-white/20 bg-[#0b1822] text-slate-300 hover:border-auroraGreen/60",
          ].join(" ")}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default function SolarWindPanel({ data, freshness }) {
  const { t } = useTranslation();
  const [metricName, setMetricName] = useState("bz");
  const [hours, setHours] = useState(6);
  const metric = METRICS[metricName];

  const { points, domain, ticks, start, end } = useMemo(() => {
    const records = metric.source === "mag" ? data.bzHistory : data.windHistory;
    const last = records?.length ? records[records.length - 1].ts : null;
    if (last === null) return { points: [], domain: [0, 1], ticks: [], start: 0, end: 0 };
    const windowStart = last - hours * HOUR_MS;
    const series = seriesFor(metricName, data.bzHistory, data.windHistory, hours, last);
    return {
      points: series,
      domain: chartDomain(series.map((point) => point.value), metricName),
      ticks: buildTicks(windowStart, last, hours),
      start: windowStart,
      end: last,
    };
  }, [data.bzHistory, data.windHistory, metric, metricName, hours]);

  const speed = latestValue(data.windHistory, "speed") ?? data.wind;
  const density = latestValue(data.windHistory, "density");
  const pressure = latestValue(data.windHistory, "pressure");
  const travel = travelTimeMinutes(data.wind);
  const format = (value, decimals) => (Number.isFinite(value) ? value.toFixed(decimals) : "--");
  const windNote = freshness?.windStale ? t("data.stale") : null;

  const metricOptions = METRIC_ORDER.map((id) => ({ id, label: t(`solarWind.metric.${id}`) }));
  const hourOptions = SERIES_HOURS.map((value) => ({ id: value, label: t("solarWind.hours", { count: value }) }));
  const unit = metric.unit;

  return (
    <section className="mt-4 w-full rounded-2xl border border-white/15 bg-[#161f27] p-4 text-left shadow-md" aria-labelledby="solar-wind-heading">
      <div>
        <h2 id="solar-wind-heading" className="text-lg font-bold text-white">{t("solarWind.title")}</h2>
        <p className="mt-1 text-xs leading-5 text-slate-300">{t("solarWind.subtitle")}</p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t("solarWind.metric.speed")} value={format(speed, 0)} unit="km/s" note={windNote} />
        <Stat label={t("solarWind.metric.density")} value={format(density, 1)} unit="p/cm³" note={windNote} />
        <Stat label={t("solarWind.metric.pressure")} value={format(pressure, 2)} unit="nPa" note={windNote} />
        <Stat
          label={t("solarWind.travel")}
          value={travel === null ? "--" : `~${travel}`}
          unit={travel === null ? "" : "min"}
          note={t("solarWind.travelNote")}
        />
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <ToggleGroup label={t("solarWind.parameter")} options={metricOptions} value={metricName} onChange={setMetricName} />
        <ToggleGroup label={t("solarWind.period")} options={hourOptions} value={hours} onChange={setHours} />
      </div>

      <div className="mt-3">
        {points.length === 0 ? (
          <div className="flex h-[260px] items-center justify-center rounded-xl bg-[#0d1820]/60 px-4 text-center text-sm text-slate-300">
            {t("solarWind.empty")}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <XAxis
                dataKey="ts"
                type="number"
                scale="linear"
                domain={[start, end]}
                ticks={ticks}
                tickFormatter={formatUtcTime}
                fontSize={12}
              />
              <YAxis domain={domain} tickCount={5} fontSize={12} width={44} allowDecimals={metric.decimals > 0} />
              <Tooltip
                labelFormatter={formatUtcDateTime}
                formatter={(value) => [`${Number(value).toFixed(metric.decimals)} ${unit}`, t(`solarWind.metric.${metricName}`)]}
                contentStyle={{ background: "#0d1820", border: "1px solid #334155", color: "#fff" }}
              />
              {metric.symmetric && <ReferenceLine y={0} stroke="#9D00FF" strokeWidth={2} strokeDasharray="6 4" />}
              <Line
                type="monotone"
                dataKey="value"
                stroke={COLORS[metricName]}
                strokeWidth={2.2}
                dot={false}
                isAnimationActive={false}
                connectNulls={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <p className="mt-2 text-[11px] text-slate-400">
        {t("solarWind.axisNote", { unit })}{metricName === "bz" ? ` ${t("solarWind.bzNote")}` : ""}
      </p>
    </section>
  );
}
