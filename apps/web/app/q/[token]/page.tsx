'use client';

import { use, useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BellRing, CheckCircle2, Clock, Coffee, Minus, Plus, Receipt, RotateCcw, ShoppingBag, Volume2, VolumeX } from 'lucide-react';
import { io } from 'socket.io-client';
import { toast } from 'sonner';
import { apiFetch, formatMoney } from '@/lib/api';
import { playChime, unlockAudio } from '@/lib/chime';
import { getSocketUrl } from '@/lib/socket';
import { GrowwviaReceipt, type ReceiptPayload } from '@/components/growwvia-receipt';
import { ModalDialog } from '@/components/modal-dialog';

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
  const [orderStage, setOrderStage] = useState<'PENDING' | 'PREPARING' | 'READY' | 'DONE'>('PENDING');
  const [soundOn, setSoundOn] = useState(true);
  const [orderDetail, setOrderDetail] = useState<(ReceiptPayload & { prepMinutes?: number }) | null>(null);
  const [showBill, setShowBill] = useState(false);
  const [etaRemaining, setEtaRemaining] = useState<number | null>(null);

  // Hydrate persisted cart & active order from localStorage on mount
  useEffect(() => {
    try {
      const savedCart = localStorage.getItem(`gw_qr_cart_${token}`);
      if (savedCart) setCart(JSON.parse(savedCart));
      const savedOrder = localStorage.getItem(`gw_qr_order_${token}`);
      if (savedOrder) setSubmittedOrder(JSON.parse(savedOrder));
    } catch {
      // ignore storage errors
    }
  }, [token]);

  useEffect(() => {
    try {
      if (Object.keys(cart).length > 0) {
        localStorage.setItem(`gw_qr_cart_${token}`, JSON.stringify(cart));
      } else {
        localStorage.removeItem(`gw_qr_cart_${token}`);
      }
    } catch {
      // ignore storage errors
    }
  }, [cart, token]);

  useEffect(() => {
    if (!submittedOrder) return;
    let active = true;

    const refreshStatus = async () => {
      try {
        const s = await apiFetch<
          ReceiptPayload & {
            status: string;
            acceptance: string;
            prepMinutes?: number;
            kotStatuses: string[];
          }
        >(`/v1/public/qr/${token}/orders/${submittedOrder.id}`);
        if (!active) return;
        setOrderDetail(s);
        if (s.prepMinutes && s.createdAt) {
          const elapsed = Math.floor((Date.now() - new Date(s.createdAt).getTime()) / 60000);
          setEtaRemaining(Math.max(1, s.prepMinutes - elapsed));
        }
        if (s.status === 'PAID' || s.status === 'CANCELLED' || (s.kotStatuses.every((k) => k === 'SERVED') && s.kotStatuses.length > 0)) {
          setOrderStage('DONE');
          localStorage.removeItem(`gw_qr_order_${token}`);
        } else if (s.kotStatuses.includes('READY')) {
          setOrderStage('READY');
        } else if (s.acceptance === 'PENDING') {
          setOrderStage('PENDING');
        } else {
          setOrderStage('PREPARING');
        }
      } catch {
        // ignore if order no longer found
      }
    };

    void refreshStatus();
    const etaTimer = setInterval(() => void refreshStatus(), 30_000);

    const socket = io(getSocketUrl(), { transports: ['websocket', 'polling'] });
    socket.on('connect', refreshStatus);
    socket.on('kot.created', refreshStatus);
    socket.on('kot.updated', refreshStatus);
    socket.on('order.ready', (payload: { orderId: string; tokenNumber?: number | null }) => {
      if (payload.orderId === submittedOrder.id) {
        setOrderStage('READY');
        if (soundOn) {
          playChime([587.33, 880, 1046.5]);
        }
        try {
          navigator.vibrate?.([200, 100, 200]);
        } catch {
          // ignore
        }
        toast.success(
          `Your order (Token #${payload.tokenNumber ?? submittedOrder.tokenNumber ?? ''}) is ready!`,
        );
      }
    });
    return () => {
      active = false;
      clearInterval(etaTimer);
      socket.disconnect();
    };
  }, [submittedOrder, token, soundOn]);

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
      setOrderStage('PENDING');
      setCart({});
      try {
        localStorage.setItem(`gw_qr_order_${token}`, JSON.stringify(res));
        localStorage.removeItem(`gw_qr_cart_${token}`);
      } catch {
        // ignore storage errors
      }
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
    return <div className="p-8 text-center text-sm text-(--muted)">Loading café menu...</div>;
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
      <header className="mb-6 flex items-center justify-between border-b border-(--border) pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-(--card) text-(--muted)">
            <Coffee className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">{data.branch.name}</h1>
            <p className="text-xs text-(--muted)">
              Table {data.table.name} · {data.table.floorName}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              setSoundOn((v) => !v);
            }}
            aria-label={soundOn ? 'Mute ready chime' : 'Enable ready chime'}
            className="rounded-lg border border-(--border) bg-(--card) px-2 py-1 text-[11px] font-medium"
          >
            {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          {(['WAITER', 'WATER', 'BILL'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => reqMut.mutate(t)}
              className="rounded-lg border border-(--border) bg-(--card) px-2.5 py-1 text-[11px] font-medium hover:bg-(--sidebar)"
            >
              {t === 'WAITER' ? 'Call Waiter' : t === 'WATER' ? 'Water' : 'Ask Bill'}
            </button>
          ))}
        </div>
      </header>

      {submittedOrder ? (
        <div
          className={`gw-ticket-enter rounded-2xl border p-6 text-center shadow-sm ${
            orderStage === 'READY'
              ? 'border-emerald-500 bg-emerald-600 text-white'
              : 'border-emerald-300 bg-emerald-50 text-emerald-950'
          }`}
        >
          <div className="mx-auto mb-4 flex max-w-xs items-center justify-between text-[11px] font-semibold">
            {(['PENDING', 'PREPARING', 'READY'] as const).map((step, idx) => {
              const activeIdx = orderStage === 'READY' || orderStage === 'DONE' ? 2 : orderStage === 'PREPARING' ? 1 : 0;
              const done = idx <= activeIdx;
              return (
                <div key={step} className="flex flex-1 items-center">
                  <div className={`mx-auto flex items-center gap-1 rounded-full px-2.5 py-0.5 ${done ? 'bg-black/15' : 'opacity-45'}`}>
                    <span>{step === 'PENDING' ? '1. Sent' : step === 'PREPARING' ? '2. Prep' : '3. Ready'}</span>
                  </div>
                </div>
              );
            })}
          </div>
          {orderStage === 'READY' ? (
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
            {orderStage === 'READY'
              ? 'Your Order is Ready! Please collect at the counter.'
              : orderStage === 'PREPARING'
                ? `Preparing ${submittedOrder.orderNumber}...`
                : orderStage === 'DONE'
                  ? `Order ${submittedOrder.orderNumber} Completed`
                  : `Order ${submittedOrder.orderNumber} Received!`}
          </h2>
          {orderStage !== 'READY' && orderStage !== 'DONE' && (
            <p className="mt-1 flex items-center justify-center gap-1.5 text-xs">
              <Clock className="h-3.5 w-3.5" />
              {orderStage === 'PENDING'
                ? 'Waiting for café confirmation — safe to refresh this page.'
                : `Preparing fresh (~${etaRemaining ?? 5} min remaining).`}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {orderDetail && (
              <button
                type="button"
                onClick={() => setShowBill(true)}
                className="flex items-center gap-1.5 rounded-xl border border-current/25 bg-white/80 px-3.5 py-2 text-xs font-semibold text-stone-900"
              >
                <Receipt className="h-3.5 w-3.5" />
                View Digital Bill
              </button>
            )}
            {orderDetail && (
              <button
                type="button"
                onClick={() => {
                  const nextCart: Record<string, { name: string; price: number; qty: number }> = {};
                  for (const it of orderDetail.items) {
                    const matched = data.categories.flatMap((c) => c.items).find((m) => m.name === it.name);
                    if (matched) {
                      nextCart[matched.id] = { name: matched.name, price: matched.price, qty: it.quantity };
                    }
                  }
                  setCart(nextCart);
                  setSubmittedOrder(null);
                  setOrderStage('PENDING');
                  toast.success('Items loaded into your basket');
                }}
                className="flex items-center gap-1.5 rounded-xl border border-current/25 bg-white/80 px-3.5 py-2 text-xs font-semibold text-stone-900"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reorder
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSubmittedOrder(null);
                setOrderStage('PENDING');
                try {
                  localStorage.removeItem(`gw_qr_order_${token}`);
                } catch {
                  // ignore
                }
              }}
              className="rounded-xl bg-(--primary) px-4 py-2 text-xs font-semibold text-white"
            >
              Order More Items
            </button>
          </div>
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
                      className="flex items-center justify-between gap-3 rounded-2xl border border-(--border) bg-(--card) p-3.5"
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
                          <p className="mt-0.5 text-xs text-(--muted)">{item.description}</p>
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
                          className="rounded-xl border border-(--border) px-3.5 py-1.5 text-xs font-semibold text-(--muted)"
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
                            className="rounded-lg border border-(--border) p-1.5"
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
                            className="rounded-lg border border-(--border) p-1.5"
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
        <div className="fixed inset-x-0 bottom-0 border-t border-(--border) bg-(--card) p-4 shadow-lg">
          <div className="mx-auto flex max-w-2xl items-center gap-3">
            <input
              type="text"
              placeholder="Your name (optional)"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              className="w-36 rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-xs sm:w-48"
            />
            <button
              type="button"
              disabled={submitMut.isPending}
              onClick={() => {
                unlockAudio();
                submitMut.mutate();
              }}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-(--primary) py-2.5 text-sm font-semibold text-(--primary-fg)"
            >
              <ShoppingBag className="h-4 w-4" />
              {submitMut.isPending
                ? 'Placing...'
                : `Place Order (${count}) · ${formatMoney(total, data.branch.currency)}`}
            </button>
          </div>
        </div>
      )}

      <ModalDialog open={showBill} onClose={() => setShowBill(false)} title="Your Digital Bill">
        {orderDetail && <GrowwviaReceipt data={orderDetail} />}
      </ModalDialog>
    </div>
  );
}
