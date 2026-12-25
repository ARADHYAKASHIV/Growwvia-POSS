'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, formatMoney } from '@/lib/api';

interface SummaryReport {
  totalRevenue: number;
  orderCount: number;
  avgTicket: number;
  openOrdersCount: number;
  paymentBreakdown: Array<{ method: string; amount: number }>;
  topItems: Array<{ name: string; quantity: number; revenue: number }>;
  hourlySales: Array<{ hour: string; revenue: number; orders: number }>;
}

export default function ReportsPage() {
  const { data } = useQuery({
    queryKey: ['reports-summary'],
    queryFn: () => apiFetch<SummaryReport>('/v1/reports/summary'),
  });

  const kpis = [
    { label: "Today's Revenue", value: formatMoney(data?.totalRevenue ?? 0) },
    { label: 'Settled Orders', value: String(data?.orderCount ?? 0) },
    { label: 'Average Ticket', value: formatMoney(data?.avgTicket ?? 0) },
    { label: 'Open Bills', value: String(data?.openOrdersCount ?? 0) },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Daily Sales & Reports</h1>
        <p className="text-xs text-[var(--muted)]">Live revenue, payment mix, and top-performing café items</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5"
          >
            <div className="text-xs font-medium text-[var(--muted)]">{k.label}</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[2fr_1fr]">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
          <h2 className="mb-4 text-sm font-semibold">Hourly Sales Trend</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.hourlySales ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#B45309"
                  fill="#B45309"
                  fillOpacity={0.18}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
            <h2 className="mb-3 text-sm font-semibold">Payment Methods</h2>
            {(data?.paymentBreakdown.length ?? 0) === 0 ? (
              <p className="text-xs text-[var(--muted)]">No settled payments yet today.</p>
            ) : (
              <div className="space-y-2 text-sm">
                {data?.paymentBreakdown.map((p) => (
                  <div key={p.method} className="flex justify-between">
                    <span className="text-[var(--muted)]">{p.method}</span>
                    <span className="font-semibold tabular-nums">{formatMoney(p.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
            <h2 className="mb-3 text-sm font-semibold">Top Selling Items</h2>
            {(data?.topItems.length ?? 0) === 0 ? (
              <p className="text-xs text-[var(--muted)]">No items sold yet today.</p>
            ) : (
              <div className="space-y-2 text-sm">
                {data?.topItems.map((it) => (
                  <div key={it.name} className="flex justify-between">
                    <span>
                      {it.name}{' '}
                      <span className="text-xs text-[var(--muted)]">×{it.quantity}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{formatMoney(it.revenue)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
