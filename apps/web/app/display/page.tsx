'use client';

import { useCallback, useEffect, useState } from 'react';
import { Coffee, Volume2, VolumeX, X } from 'lucide-react';
import { io } from 'socket.io-client';
import { apiFetch, formatMoney } from '@/lib/api';
import { playChime, speakTokenReady, unlockAudio } from '@/lib/chime';
import { getSocketUrl } from '@/lib/socket';

interface DisplayPayload {
  items: Array<{ name: string; quantity: number; unitPrice: number; modifiers?: string[] }>;
  subtotal: number;
  taxAmount: number;
  totalDue: number;
}

interface TokenEntry {
  orderId: string;
  orderNumber: string;
  tokenNumber: number | null;
  tableName?: string | null;
  guestName?: string | null;
}

interface DisplaySnapshot {
  readyTokens: TokenEntry[];
  preparingTokens: TokenEntry[];
  lastCart: DisplayPayload;
}

export default function CustomerDisplayPage() {
  const [cart, setCart] = useState<DisplayPayload>({
    items: [],
    subtotal: 0,
    taxAmount: 0,
    totalDue: 0,
  });
  const [readyTokens, setReadyTokens] = useState<TokenEntry[]>([]);
  const [preparingTokens, setPreparingTokens] = useState<TokenEntry[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [voiceOn, setVoiceOn] = useState(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('gw_display_voice');
      if (saved !== null) setVoiceOn(saved === 'true');
    } catch {
      // ignore
    }
  }, []);

  const hydrate = useCallback(async () => {
    try {
      const snap = await apiFetch<DisplaySnapshot>('/v1/public/display');
      setReadyTokens(snap.readyTokens ?? []);
      setPreparingTokens(snap.preparingTokens ?? []);
      if (snap.lastCart && Array.isArray(snap.lastCart.items)) {
        setCart(snap.lastCart);
      }
    } catch {
      // keep current state if offline briefly
    }
  }, []);

  useEffect(() => {
    void hydrate();

    const socket = io(getSocketUrl(), {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', hydrate);
    socket.on('kot.created', hydrate);
    socket.on('kot.updated', hydrate);
    socket.on('order.served', (p: { orderId: string }) => {
      setReadyTokens((prev) => prev.filter((t) => t.orderId !== p.orderId));
      void hydrate();
    });
    socket.on('display.cart', (payload: DisplayPayload) => {
      if (payload && Array.isArray(payload.items)) {
        setCart(payload);
      }
    });
    socket.on('order.ready', (payload: TokenEntry) => {
      if (!payload?.orderId) return;
      setDismissedIds((prev) => {
        const next = new Set(prev);
        next.delete(payload.orderId);
        return next;
      });
      void hydrate();
      playChime([587.33, 880]);
      if (voiceOn) {
        speakTokenReady(payload.tokenNumber, payload.orderNumber);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [hydrate, voiceOn]);

  const visibleReady = readyTokens.filter((t) => !dismissedIds.has(t.orderId));

  return (
    <div className="flex min-h-screen flex-col justify-between bg-(--bg) p-6 text-(--fg) md:p-8">
      <header className="flex items-center justify-between border-b border-(--border) pb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-(--primary) text-(--primary-fg)">
            <Coffee className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold">Growwvia Café &amp; Bistro</h1>
            <p className="text-sm text-(--muted)">Live Token &amp; Order Display</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              const next = !voiceOn;
              setVoiceOn(next);
              try {
                localStorage.setItem('gw_display_voice', String(next));
              } catch {
                // ignore
              }
            }}
            className="flex items-center gap-1.5 rounded-full border border-(--border) bg-(--card) px-3 py-1 text-xs font-medium"
          >
            {voiceOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {voiceOn ? 'Voice On' : 'Voice Off'}
          </button>
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Live
          </span>
        </div>
      </header>

      <main className="my-6 flex-1 space-y-6">
        {(visibleReady.length > 0 || preparingTokens.length > 0) && (
          <div className="mx-auto grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-2">
            {/* Preparing Board */}
            <section className="rounded-2xl border border-(--border) bg-(--card) p-4">
              <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-(--muted)">
                Preparing ({preparingTokens.length})
              </div>
              {preparingTokens.length === 0 ? (
                <p className="text-xs text-(--muted)">No orders currently in preparation.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {preparingTokens.map((t) => (
                    <div
                      key={t.orderId}
                      className="rounded-xl border border-(--border) bg-(--sidebar) px-3.5 py-2 text-sm font-semibold tabular-nums"
                    >
                      {t.tokenNumber ? `#${t.tokenNumber}` : t.orderNumber}
                      {(t.guestName || t.tableName) && (
                        <span className="ml-1.5 text-xs font-normal text-(--muted)">
                          · {t.guestName ?? `T-${t.tableName}`}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Ready for Collection Board */}
            <section className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
              <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Ready for Collection ({visibleReady.length})
              </div>
              {visibleReady.length === 0 ? (
                <p className="text-xs text-(--muted)">Ready tokens will appear here.</p>
              ) : (
                <div className="flex flex-wrap gap-2.5">
                  {visibleReady.map((t) => (
                    <div
                      key={t.orderId}
                      className="gw-ticket-enter gw-pulse-soft flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-white shadow-sm"
                    >
                      <span className="font-mono text-xl font-bold tabular-nums">
                        {t.tokenNumber ? `#${t.tokenNumber}` : t.orderNumber}
                      </span>
                      {(t.guestName || t.tableName) && (
                        <span className="text-xs opacity-90">
                          · {t.guestName ?? `Table ${t.tableName}`}
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label="Dismiss token"
                        onClick={() =>
                          setDismissedIds((prev) => new Set(prev).add(t.orderId))
                        }
                        className="ml-1 rounded p-0.5 opacity-75 hover:bg-black/15 hover:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {cart.items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Coffee className="mb-4 h-12 w-12 text-(--primary) opacity-75" />
            <h2 className="text-2xl font-semibold">Welcome to Growwvia Café</h2>
            <p className="mt-2 text-sm text-(--muted)">
              Your freshly brewed order will appear here as our barista rings it up.
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-3">
            {cart.items.map((it, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-2xl border border-(--border) bg-(--card) px-5 py-4"
              >
                <div>
                  <div className="text-lg font-semibold">
                    <span className="tabular-nums text-(--primary)">{it.quantity}×</span>{' '}
                    {it.name}
                  </div>
                  {it.modifiers && it.modifiers.length > 0 && (
                    <div className="text-xs text-(--muted)">{it.modifiers.join(', ')}</div>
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

      <footer className="mx-auto w-full max-w-2xl rounded-2xl border border-(--border) bg-(--card) p-6">
        <div className="flex justify-between text-sm text-(--muted)">
          <span>Subtotal (incl. GST)</span>
          <span className="tabular-nums">{formatMoney(cart.subtotal)}</span>
        </div>
        <div className="mt-1 flex justify-between text-sm text-(--muted)">
          <span>GST Included</span>
          <span className="tabular-nums">{formatMoney(cart.taxAmount)}</span>
        </div>
        <div className="mt-3 flex justify-between border-t border-(--border) pt-3 text-3xl font-bold">
          <span>Total Due</span>
          <span className="tabular-nums text-(--primary)">{formatMoney(cart.totalDue)}</span>
        </div>
      </footer>
    </div>
  );
}
