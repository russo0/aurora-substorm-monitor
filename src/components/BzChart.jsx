import React from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { useTranslation } from "react-i18next";

// Linhas horizontais a cada 10 (exceto 0, que vai destacado em roxo)
const REFERENCE_LINES = [-30, -20, -10, 10, 20, 30];
const TICKS = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30];

export default function BzChart({ data }) {
  const { t } = useTranslation();

  return (
    <div className="w-full p-2 rounded-2xl bg-[#161f27] mt-4 shadow-md">
      <div className="text-sm mb-2 text-auroraGreen">{t("chart.title")}</div>
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={data}>
          <XAxis dataKey="time" fontSize={12} />
          <YAxis domain={[-30, 30]} ticks={TICKS} fontSize={12} />
          <Tooltip formatter={(value) => [`${value} nT`, t("chart.axisLabel")]} />
          {REFERENCE_LINES.map((y) => (
            <ReferenceLine key={y} y={y} stroke="#888" strokeWidth={1} strokeDasharray="5 5" />
          ))}
          <ReferenceLine y={0} stroke="#9D00FF" strokeWidth={2} strokeDasharray="6 4" />
          <Line type="monotone" dataKey="bz" stroke="#32FF8F" strokeWidth={2.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
