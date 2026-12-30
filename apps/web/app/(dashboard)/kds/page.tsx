'use client';

import { useCallback, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CheckCircle2, Clock, Star, Volume2, VolumeX } from 'lucide-react';
import { io } from 'socket.io-client';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { playChime } from '@/lib/chime';
import { getSocketUrl, useRealtimeEvents } from '@/lib/socket';

interface KotTicket {
  id: string;
  kotNumber: string;
  station: string;
  status: 'NEW' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'SERVED';
  priority: boolean;
  createdAt: string;
  order: {
    id: string;
    orderNumber: string;
    tokenNumber?: number | null;
    type: string;
    guestName?: string | null;
    table?: { name: string } | null;
  };
  items: Array<{
    id: string;
    quantity: number;
    orderItem: {
      name: string;
      kitchenNote?: string | null;
      modifiers: Array<{ name: string }>;
    };
  }>;
}

interface PendingOrder {
  id: string;
  orderNumber: string;
  acceptance: string;
  table?: { name: string } | null;
  items: Array<{ id: string; name: string; quantity: number }>;
}

export default function KdsPage() {
  const qc = useQueryClient();
  const [station, setStation] = useState('ALL');
  const [muted, setMuted] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    try {
      setMuted(localStorage.getItem('gw_kds_muted') === 'true');
    } catch {
      // ignore
    }
    const id = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const socket = io(getSocketUrl(), { withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on('kot.created', () => {
      toast.info('New kitchen ticket received!');
      if (!muted) {
        playChime([523.25, 659.25]);
      }
    });
    return () => {
      socket.disconnect();
    };
  }, [muted]);

  const { data: kots } = useQuery({
    queryKey: ['kds', station],
    queryFn: () => apiFetch<KotTicket[]>(`/v1/kds/kots?station=${encodeURIComponent(station)}`),
  });

  const { data: openOrders } = useQuery({
    queryKey: ['orders', 'OPEN'],
    queryFn: () => apiFetch<PendingOrder[]>('/v1/orders?status=OPEN'),
  });

  const pendingQr = (openOrders ?? []).filter((o) => o.acceptance === 'PENDING');

  const refetchAll = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['kds'] });
    qc.invalidateQueries({ queryKey: ['orders'] });
  }, [qc]);

  useRealtimeEvents(['kot.created', 'kot.updated', 'order.created', 'order.updated'], refetchAll);

  const moveMut = useMutation({
    mutationFn: ({
      id,
      status,
      expectedStatus,
    }: {
      id: string;
      status: KotTicket['status'];
      expectedStatus: KotTicket['status'];
    }) =>
      apiFetch(`/v1/kds/kots/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, expectedStatus }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['kds'] }),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Status conflict'),
  });

  const acceptQrMut = useMutation({
    mutationFn: (orderId: string) =>
      apiFetch(`/v1/orders/${orderId}/accept`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('QR Order accepted & sent to stations');
      refetchAll();
    },
  });

  const priorityMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/v1/kds/kots/${id}/priority`, { method: 'PATCH' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['kds'] }),
  });

  const buzzMut = useMutation({
    mutationFn: (orderId: string) =>
      apiFetch(`/v1/orders/${orderId}/buzz`, { method: 'POST' }),
    onSuccess: () => toast.success('Guest chime & display alert sent'),
  });

  const columns: Array<{ title: string; statuses: KotTicket['status'][]; next?: KotTicket['status']; actionLabel?: string }> = [
    { title: 'New Tickets', statuses: ['NEW', 'ACCEPTED'], next: 'PREPARING', actionLabel: 'Start Preparing' },
    { title: 'Preparing', statuses: ['PREPARING'], next: 'READY', actionLabel: 'Mark Ready' },
    { title: 'Ready to Serve', statuses: ['READY'], next: 'SERVED', actionLabel: 'Mark Served' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Kitchen & Barista Display (KDS)</h1>
          <p className="text-xs text-(--muted)">Live station tickets with compare-and-set status flow</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              try {
                localStorage.setItem('gw_kds_muted', String(next));
              } catch {
                // ignore
              }
            }}
            aria-label={muted ? 'Unmute KDS chime' : 'Mute KDS chime'}
            className="flex items-center gap-1.5 rounded-full border border-(--border) bg-(--card) px-3 py-1.5 text-xs font-medium"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            {muted ? 'Muted' : 'Sound On'}
          </button>
          {['ALL', 'Espresso Bar', 'Hot Kitchen', 'Bakery Counter'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStation(s)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                station === s
                  ? 'border-(--primary) bg-(--primary) text-(--primary-fg)'
                  : 'border-(--border) bg-(--card)'
              }`}
            >
              {s === 'ALL' ? 'All Stations' : s}
            </button>
          ))}
        </div>
      </div>

      {pendingQr.length > 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <div className="mb-2 text-sm font-semibold">
            Incoming QR Orders Waiting Acceptance ({pendingQr.length})
          </div>
          <div className="flex flex-wrap gap-3">
            {pendingQr.map((o) => (
              <div
                key={o.id}
                className="flex items-center gap-3 rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold">{o.table?.name ?? 'QR'}</span> ·{' '}
                  <span>{o.orderNumber}</span> ({o.items.length} items)
                </div>
                <button
                  type="button"
                  onClick={() => acceptQrMut.mutate(o.id)}
                  className="rounded-lg bg-(--primary) px-2.5 py-1 font-semibold text-(--primary-fg)"
                >
                  Accept & Fire KOT
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {columns.map((col) => {
          const tickets = (kots ?? []).filter((k) => col.statuses.includes(k.status));
          return (
            <div key={col.title} className="space-y-3 rounded-2xl border border-(--border) bg-(--card) p-3.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold">{col.title}</h2>
                <span className="rounded-full bg-(--card) px-2 py-0.5 text-xs font-semibold tabular-nums">
                  {tickets.length}
                </span>
              </div>

              {tickets.length === 0 ? (
                <div className="py-12 text-center text-xs text-(--muted)">No tickets</div>
              ) : (
                tickets.map((k) => {
                  const mins = Math.max(
                    0,
                    Math.floor((Date.now() - new Date(k.createdAt).getTime()) / 60000),
                  );
                  return (
                    <div
                      key={k.id}
                      className={`gw-ticket-enter rounded-xl border bg-(--card) p-3.5 shadow-2xs ${
                        k.priority
                          ? 'border-amber-500 ring-2 ring-amber-400/40'
                          : mins >= 15
                            ? 'gw-pulse-soft border-rose-400 ring-2 ring-rose-400/30'
                            : 'border-(--border)'
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2 text-base font-semibold">
                            {k.order.tokenNumber && (
                              <span className="rounded-md bg-(--sidebar) px-2 py-0.5 font-mono text-xs font-bold text-(--primary) tabular-nums">
                                #{k.order.tokenNumber}
                              </span>
                            )}
                            <span>{k.order.table?.name ?? k.order.type} · {k.order.orderNumber}</span>
                          </div>
                          <div className="text-xs text-(--muted)">{k.station}</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label="Toggle priority"
                            onClick={() => priorityMut.mutate(k.id)}
                            className={`rounded-lg p-1 ${k.priority ? 'text-amber-500' : 'text-(--muted)'}`}
                          >
                            <Star className="h-4 w-4" fill={k.priority ? 'currentColor' : 'none'} />
                          </button>
                          <div className="flex items-center gap-1 rounded-lg bg-(--card) px-2 py-1 text-xs font-semibold tabular-nums">
                            <Clock className="h-3.5 w-3.5" />
                            {mins}m
                          </div>
                        </div>
                      </div>

                      <ul className="my-2.5 space-y-1.5 border-y border-(--border) py-2.5 text-sm">
                        {k.items.map((it) => (
                          <li key={it.id}>
                            <div className="font-medium">
                              <span className="tabular-nums font-semibold">{it.quantity}×</span>{' '}
                              {it.orderItem.name}
                            </div>
                            {it.orderItem.modifiers.length > 0 && (
                              <div className="pl-5 text-xs text-(--muted)">
                                + {it.orderItem.modifiers.map((m) => m.name).join(', ')}
                              </div>
                            )}
                            {it.orderItem.kitchenNote && (
                              <div className="pl-5 text-xs font-medium text-(--muted)">
                                Note: {it.orderItem.kitchenNote}
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>

                      {col.next && (
                        <div className="flex gap-2">
                          {k.status === 'READY' && (
                            <button
                              type="button"
                              onClick={() => buzzMut.mutate(k.order.id)}
                              className="flex items-center justify-center gap-1 rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-xs font-semibold hover:border-(--primary)"
                            >
                              <BellRing className="h-3.5 w-3.5" />
                              Buzz
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              moveMut.mutate({
                                id: k.id,
                                status: col.next!,
                                expectedStatus: k.status,
                              })
                            }
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-(--primary) py-2 text-xs font-semibold text-(--primary-fg)"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {col.actionLabel}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
