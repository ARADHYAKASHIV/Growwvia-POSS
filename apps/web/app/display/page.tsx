'use client';

import { useEffect, useState } from 'react';
import { Coffee } from 'lucide-react';
import { io } from 'socket.io-client';
import { formatMoney } from '@/lib/api';

interface DisplayPayload {
  items: Array<{ name: string; quantity: number; unitPrice: number; modifiers?: string[] }>;
  subtotal: number;
  taxAmount: number;
  totalDue: number;
}

interface ReadyCallout {
  orderId: string;
  orderNumber: string;
  tokenNumber: number | null;
  tableName?: string | null;
  guestName?: string | null;
}

export default function CustomerDisplayPage() {
  const [cart, setCart] = useState<DisplayPayload>({
    items: [],
    subtotal: 0,
    taxAmount: 0,
    totalDue: 0,
  });
  const [readyTokens, setReadyTokens] = useState<ReadyCallout[]>([]);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const socket = io(url, { withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on('display.cart', (payload: DisplayPayload) => {
      if (payload && Array.isArray(payload.items)) {
        setCart(payload);
      }
    });
    socket.on('order.ready', (payload: ReadyCallout) => {
      if (!payload?.orderId) return;
      setReadyTokens((prev) => [
        payload,
        ...prev.filter((p) => p.orderId !== payload.orderId).slice(0, 5),
      ]);
      try {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 660;
        gain.gain.value = 0.08;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.18);
      } catch {
        // ignore audio context block
      }
    });
    return () => {
      socket.disconnect();
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[var(--bg)] p-8 text-[var(--fg)]">
      <header className="flex items-center justify-between border-b border-[var(--border)] pb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary)] text-[var(--primary-fg)]">
            <Coffee className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold">Growwvia Café & Bistro</h1>
            <p className="text-sm text-[var(--muted)]">Customer Order Display</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <span className="h-2 w-2 rounded-full bg-emerald-500" /> Live
        </span>
      </header>

      <main className="my-8 flex-1 space-y-6">
        {readyTokens.length > 0 && (
          <section className="mx-auto max-w-2xl rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Ready for Collection — Please Collect at Counter
            </div>
            <div className="flex flex-wrap gap-2.5">
              {readyTokens.map((t) => (
                <div
                  key={t.orderId}
                  className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-white shadow-xs"
                >
                  <span className="font-mono text-xl font-bold tabular-nums">
                    {t.tokenNumber ? `#${t.tokenNumber}` : t.orderNumber}
                  </span>
                  {(t.guestName || t.tableName) && (
                    <span className="text-xs opacity-90">
                      · {t.guestName ?? `Table ${t.tableName}`}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
        {cart.items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-24 text-center">
            <Coffee className="mb-4 h-12 w-12 text-[var(--primary)] opacity-75" />
            <h2 className="text-2xl font-semibold">Welcome to Growwvia Café</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Your freshly brewed order will appear here as our barista rings it up.
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-3">
            {cart.items.map((it, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] px-5 py-4"
              >
                <div>
                  <div className="text-lg font-semibold">
                    <span className="tabular-nums text-[var(--primary)]">{it.quantity}×</span>{' '}
                    {it.name}
                  </div>
                  {it.modifiers && it.modifiers.length > 0 && (
                    <div className="text-xs text-[var(--muted)]">{it.modifiers.join(', ')}</div>
                  )}
                </div>
                <div className="text-lg font-semibold tabular-nums">
                  {formatMoney(it.unitPrice * it.quantity)}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="mx-auto w-full max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
        <div className="flex justify-between text-sm text-[var(--muted)]">
          <span>Subtotal (incl. GST)</span>
          <span className="tabular-nums">{formatMoney(cart.subtotal)}</span>
        </div>
        <div className="mt-1 flex justify-between text-sm text-[var(--muted)]">
          <span>GST Included</span>
          <span className="tabular-nums">{formatMoney(cart.taxAmount)}</span>
        </div>
        <div className="mt-3 flex justify-between border-t border-[var(--border)] pt-3 text-3xl font-bold">
          <span>Total Due</span>
          <span className="tabular-nums text-[var(--primary)]">{formatMoney(cart.totalDue)}</span>
        </div>
      </footer>
    </div>
  );
}
