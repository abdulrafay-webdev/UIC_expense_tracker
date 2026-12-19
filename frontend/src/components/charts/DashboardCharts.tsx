"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCompactPKR, formatPKR } from "@/lib/format";
import type { CategoryBreakdownItem, MonthlySeriesPoint } from "@/lib/types";

const PIE_COLORS = [
  "#0f5132",
  "#2b794f",
  "#b8892d",
  "#4f976d",
  "#d4ad4d",
  "#7a8f84",
];

export function IncomeVsExpenseBarChart({ data }: { data: MonthlySeriesPoint[] }) {
  if (!data || data.length === 0) {
    return (
      <div className="h-72 flex items-center justify-center text-sm text-gray-400">
        No monthly data for the selected range.
      </div>
    );
  }
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e8eeeb" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "#4b5d54", fontSize: 12 }}
            axisLine={{ stroke: "#e1e8e4" }}
            tickLine={false}
          />
          <YAxis
            tickFormatter={formatCompactPKR}
            tick={{ fill: "#4b5d54", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(value: number) => formatPKR(value, true)}
            contentStyle={{
              borderRadius: "12px",
              border: "1px solid #e1e8e4",
              boxShadow: "0 8px 24px -6px rgba(15,81,50,0.12)",
              fontSize: "12px",
            }}
          />
          <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
          <Bar dataKey="income" name="Income" fill="#0f5132" radius={[6, 6, 0, 0]} maxBarSize={36} />
          <Bar
            dataKey="expenses"
            name="Expenses"
            fill="#b8892d"
            radius={[6, 6, 0, 0]}
            maxBarSize={36}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryExpensePieChart({ data }: { data: CategoryBreakdownItem[] }) {
  const nonZero = data
    .map((d) => ({ ...d, value: Number(d.amount) }))
    .filter((d) => d.value > 0);

  if (nonZero.length === 0) {
    return (
      <div className="h-72 flex items-center justify-center text-sm text-gray-400">
        No expenses recorded in this period.
      </div>
    );
  }
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={nonZero}
            dataKey="value"
            nameKey="label"
            cx="50%"
            cy="50%"
            innerRadius={58}
            outerRadius={92}
            paddingAngle={2}
          >
            {nonZero.map((entry, idx) => (
              <Cell key={entry.category} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            formatter={(value: number) => formatPKR(value, true)}
            contentStyle={{
              borderRadius: "12px",
              border: "1px solid #e1e8e4",
              fontSize: "12px",
            }}
          />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function FinancialTrendLineChart({ data }: { data: MonthlySeriesPoint[] }) {
  if (!data || data.length === 0) {
    return (
      <div className="h-72 flex items-center justify-center text-sm text-gray-400">
        No trend data for the selected range.
      </div>
    );
  }
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e8eeeb" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "#4b5d54", fontSize: 12 }}
            axisLine={{ stroke: "#e1e8e4" }}
            tickLine={false}
          />
          <YAxis
            tickFormatter={formatCompactPKR}
            tick={{ fill: "#4b5d54", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(value: number) => formatPKR(value, true)}
            contentStyle={{
              borderRadius: "12px",
              border: "1px solid #e1e8e4",
              fontSize: "12px",
            }}
          />
          <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
          <Line
            type="monotone"
            dataKey="closing_balance"
            name="Closing Balance"
            stroke="#0f5132"
            strokeWidth={2.5}
            dot={{ r: 3.5, fill: "#0f5132" }}
            activeDot={{ r: 5 }}
          />
          <Line
            type="monotone"
            dataKey="net"
            name="Monthly Net"
            stroke="#b8892d"
            strokeWidth={2}
            strokeDasharray="5 4"
            dot={{ r: 3, fill: "#b8892d" }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
