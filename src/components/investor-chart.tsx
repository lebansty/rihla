"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Validated palette (light surface): Pay Later #0FA3A3, Direct #3B6FC4 — CVD ΔE 16, contrast ≥ 3:1.
const SERIES = [
  { key: "payLater", label: "Rihla Pay Later", color: "#0FA3A3" },
  { key: "direct", label: "Paid directly", color: "#3B6FC4" },
] as const;

export function TripsPerWeekChart({ data }: { data: { week: string; trips: number; payLater: number }[] }) {
  const rows = data.map((d) => ({ week: d.week, payLater: d.payLater, direct: d.trips - d.payLater, total: d.trips }));
  const [table, setTable] = useState(false);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} /> {s.label}
          </span>
        ))}
        <button type="button" className="ms-auto text-xs font-semibold text-brand-700 underline" onClick={() => setTable((t) => !t)}>
          {table ? "Show chart" : "Show table"}
        </button>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-start text-xs text-slate-500">
              <th className="py-1 text-start">Week of</th>
              <th className="text-end">Pay Later</th>
              <th className="text-end">Direct</th>
              <th className="text-end">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.week} className="border-t border-navy-50">
                <td className="py-1">{r.week}</td>
                <td className="text-end tabular-nums">{r.payLater}</td>
                <td className="text-end tabular-nums">{r.direct}</td>
                <td className="text-end font-semibold tabular-nums">{r.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="h-64" role="img" aria-label="Trips per week, split by payment method">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap="28%">
              <CartesianGrid vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="week" tickLine={false} axisLine={{ stroke: "#cbd5e1" }} tick={{ fontSize: 11, fill: "#64748b" }} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
              <Tooltip
                cursor={{ fill: "rgba(15,163,163,0.08)" }}
                contentStyle={{ borderRadius: 8, border: "1px solid #dfe7f2", fontSize: 12 }}
                formatter={(value, name) => [value as number, SERIES.find((s) => s.key === name)?.label ?? String(name)]}
                labelFormatter={(l) => `Week of ${l}`}
              />
              <Bar dataKey="payLater" stackId="t" fill={SERIES[0].color} stroke="#fff" strokeWidth={2} />
              <Bar dataKey="direct" stackId="t" fill={SERIES[1].color} stroke="#fff" strokeWidth={2} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
