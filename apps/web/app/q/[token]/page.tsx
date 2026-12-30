'use client';

import { use, useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BellRing, CheckCircle2, Coffee, Minus, Plus, ShoppingBag } from 'lucide-react';
import { io } from 'socket.io-client';
import { toast } from 'sonner';
import { apiFetch, formatMoney } from '@/lib/api';

interface QrMenuResponse {
  branch: { name: string; currency: string };
  table: { id: string; name: string; floorName: string };
  categories: Array<{
    id: string;
    name: string;
    items: Array<{
      id: string;
      name: string;
      description?: string;
      price: number;
      isVeg: boolean;
    }>;
  }>;
}

export default function GuestQrPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [cart, setCart] = useState<Record<string, { name: string; price: number; qty: number }>>({});
  const [guestName, setGuestName] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<{
    id: string;
    orderNumber: string;
    tokenNumber?: number | null;
  } | null>(null);
  const [orderReady, setOrderReady] = useState(false);

  useEffect(() => {
    if (!submittedOrder) return;
    const url = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const socket = io(url, { transports: ['websocket', 'polling'] });
    socket.on('order.ready', (payload: { orderId: string; tokenNumber?: number | null }) => {
      if (payload.orderId === submittedOrder.id) {
        setOrderReady(true);
        toast.success(
          `Your order (Token #${payload.tokenNumber ?? submittedOrder.tokenNumber ?? ''}) is ready!`,
        );
      }
    });
    return () => {
      socket.disconnect();
    };
  }, [submittedOrder]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['qr-menu', token],
    queryFn: () => apiFetch<QrMenuResponse>(`/v1/public/qr/${token}`),
  });

  const submitMut = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string; orderNumber: string; tokenNumber?: number | null }>(
        `/v1/public/qr/${token}/orders`,
        {
          method: 'POST',
          body: JSON.stringify({
            guestName: guestName || undefined,
            items: Object.entries(cart).map(([menuItemId, c]) => ({
              menuItemId,
              quantity: c.qty,
              modifierIds: [],
            })),
          }),
        },
      ),
    onSuccess: (res) => {
      setSubmittedOrder(res);
      setOrderReady(false);
      setCart({});
      toast.success(
        res.tokenNumber
          ? `Order sent! Your Token is #${res.tokenNumber}`
          : 'Order sent to Growwvia Café!',
      );
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not place order'),
  });

  const reqMut = useMutation({
    mutationFn: (type: 'WAITER' | 'BILL' | 'WATER') =>
      apiFetch(`/v1/public/qr/${token}/request`, {
        method: 'POST',
        body: JSON.stringify({ type }),
      }),
    onSuccess: (_, type) => toast.success(`Request sent: ${type}`),
  });

  if (isLoading) {
    return <div className="p-8 text-center text-sm text-[var(--muted)]">Loading café menu...</div>;
  }

  if (isError || !data) {
    return (
      <div className="p-8 text-center text-sm text-rose-600">
        This table QR code is invalid or expired.
      </div>
    );
  }

  const total = Object.values(cart).reduce((s, c) => s + c.price * c.qty, 0);
  const count = Object.values(cart).reduce((s, c) => s + c.qty, 0);

  return (
    <div className="mx-auto max-w-2xl p-4 pb-28">
      <header className="mb-6 flex items-center justify-between border-b border-[var(--border)] pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-fg)]">
            <Coffee className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">{data.branch.name}</h1>
            <p className="text-xs text-[var(--muted)]">
              Table {data.table.name} · {data.table.floorName}
            </p>
          </div>
        </div>
        <div className="flex gap-1.5">
          {(['WAITER', 'WATER', 'BILL'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => reqMut.mutate(t)}
              className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--sidebar)]"
            >
              {t === 'WAITER' ? 'Call Waiter' : t === 'WATER' ? 'Water' : 'Ask Bill'}
            </button>
          ))}
        </div>
      </header>

      {submittedOrder ? (
        <div
          className={`rounded-2xl border p-6 text-center ${
            orderReady
              ? 'border-emerald-500 bg-emerald-600 text-white'
              : 'border-emerald-300 bg-emerald-50 text-emerald-950'
          }`}
        >
          {orderReady ? (
            <BellRing className="mx-auto mb-2 h-9 w-9 animate-bounce" />
          ) : (
            <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-600" />
          )}
          {submittedOrder.tokenNumber && (
            <div className="my-2 inline-block rounded-xl bg-black/10 px-4 py-1.5 font-mono text-2xl font-bold tabular-nums">
              Token #{submittedOrder.tokenNumber}
            </div>
          )}
          <h2 className="text-base font-semibold">
            {orderReady
              ? 'Your Order is Ready! Please collect at the counter.'
              : `Order ${submittedOrder.orderNumber} Received!`}
          </h2>
          {!orderReady && (
            <p className="mt-1 text-xs">
              Keep this page open — we will notify you here as soon as your order is ready.
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setSubmittedOrder(null);
              setOrderReady(false);
            }}
            className="mt-4 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
          >
            Order More Items
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {data.categories.map((cat) => (
            <section key={cat.id} className="space-y-2.5">
              <h2 className="text-base font-semibold">{cat.name}</h2>
              <div className="space-y-2">
                {cat.items.map((item) => {
                  const qty = cart[item.id]?.qty ?? 0;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 font-medium">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              item.isVeg ? 'bg-emerald-600' : 'bg-rose-600'
                            }`}
                          />
                          {item.name}
                        </div>
                        {item.description && (
                          <p className="mt-0.5 text-xs text-[var(--muted)]">{item.description}</p>
                        )}
                        <div className="mt-1 text-sm font-semibold tabular-nums">
                          {formatMoney(item.price, data.branch.currency)}
                        </div>
                      </div>
                      {qty === 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) => ({
                              ...prev,
                              [item.id]: { name: item.name, price: item.price, qty: 1 },
                            }))
                          }
                          className="rounded-xl border border-[var(--primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--primary)]"
                        >
                          Add
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label="Decrease"
                            onClick={() =>
                              setCart((prev) => {
                                const next = { ...prev };
                                if (qty <= 1) delete next[item.id];
                                else next[item.id] = { ...next[item.id], qty: qty - 1 };
                                return next;
                              })
                            }
                            className="rounded-lg border border-[var(--border)] p-1.5"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-5 text-center text-xs font-semibold tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase"
                            onClick={() =>
                              setCart((prev) => ({
                                ...prev,
                                [item.id]: { ...prev[item.id], qty: qty + 1 },
                              }))
                            }
                            className="rounded-lg border border-[var(--border)] p-1.5"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 border-t border-[var(--border)] bg-[var(--card)] p-4 shadow-lg">
          <div className="mx-auto flex max-w-2xl items-center gap-3">
            <input
              type="text"
              placeholder="Your name (optional)"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              className="w-36 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs sm:w-48"
            />
            <button
              type="button"
              disabled={submitMut.isPending}
              onClick={() => submitMut.mutate()}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]"
            >
              <ShoppingBag className="h-4 w-4" />
              {submitMut.isPending
                ? 'Placing...'
                : `Place Order (${count}) · ${formatMoney(total, data.branch.currency)}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
