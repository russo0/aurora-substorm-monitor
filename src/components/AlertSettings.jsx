import React from "react";
import { useTranslation } from "react-i18next";

export default function AlertSettings({ alerts }) {
  const { t } = useTranslation();
  const { settings, permission, update, enable, disable } = alerts;

  return (
    <section className="mb-4 w-full rounded-2xl border border-white/15 bg-[#101d27]/80 p-4 text-left" aria-labelledby="alerts-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 id="alerts-heading" className="text-base font-semibold text-white">{t("alerts.title")}</h2>
          <p className="mt-1 text-xs leading-5 text-slate-300">{t("alerts.description")}</p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-white">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[#32FF8F]"
            checked={settings.enabled}
            onChange={(event) => (event.target.checked ? enable() : disable())}
          />
          {t("alerts.enable")}
        </label>
      </div>

      {settings.enabled && (
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-200">
          <label className="flex items-center gap-2">
            {t("alerts.threshold")}
            <select
              value={settings.threshold}
              onChange={(event) => update({ threshold: event.target.value })}
              className="rounded-lg border border-slate-600 bg-slate-950 px-2 py-1 text-white"
            >
              <option value="high">{t("alerts.thresholdHigh")}</option>
              <option value="moderate">{t("alerts.thresholdModerate")}</option>
            </select>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#32FF8F]"
              checked={settings.sound}
              onChange={(event) => update({ sound: event.target.checked })}
            />
            {t("alerts.sound")}
          </label>
        </div>
      )}

      {settings.enabled && permission === "denied" && (
        <p role="status" className="mt-2 text-xs text-amber-200">{t("alerts.denied")}</p>
      )}
      {settings.enabled && permission === "unsupported" && (
        <p role="status" className="mt-2 text-xs text-amber-200">{t("alerts.unsupported")}</p>
      )}
    </section>
  );
}
