'use client';

import { use, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  BellRing,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coffee,
  Leaf,
  Minus,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { io } from 'socket.io-client';
import { toast } from 'sonner';
import { apiFetch, formatMoney } from '@/lib/api';
import { playChime, unlockAudio } from '@/lib/chime';
import { getSocketUrl } from '@/lib/socket';
import { FeaturedCombosStrip, type ComboItem } from '@/components/featured-combos-strip';
import { GrowwviaReceipt, type ReceiptPayload } from '@/components/growwvia-receipt';
import { getCategoryIcon, MenuDishArtwork } from '@/components/menu-dish-artwork';
import { ModalDialog } from '@/components/modal-dialog';

interface ModifierOption {
  id: string;
  name: string;
  priceDelta: number;
}

interface ModifierGroup {
  id: string;
  name: string;
  required: boolean;
  maxSelect: number;
  modifiers: ModifierOption[];
}

interface QrMenuItem {
  id: string;
  name: string;
  description?: string;
  price: number;
  isVeg: boolean;
  isCombo?: boolean;
  comboSummary?: string | null;
  prepTimeMinutes?: number;
  modifierGroups?: ModifierGroup[];
}

interface QrMenuResponse {
  branch: { name: string; currency: string };
  table: { id: string; name: string; floorName: string };
  categories: Array<{
    id: string;
    name: string;
    items: QrMenuItem[];
  }>;
}

interface QrCartLine {
  key: string;
  menuItemId: string;
  name: string;
  basePrice: number;
  unitPrice: number;
  qty: number;
  modifierIds: string[];
  modifierNames: string[];
  kitchenNote?: string;
}

const QUICK_NOTES = ['Less ice', 'Extra hot', 'No sugar', 'Mild spice', 'On the side'];

export default function GuestQrPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [cart, setCart] = useState<Record<string, QrCartLine>>({});
  const [guestName, setGuestName] = useState('');
  const [activeCatId, setActiveCatId] = useState<string>('ALL');
  const [vegOnly, setVegOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // Tap-to-Customize modal state
  const [customItem, setCustomItem] = useState<{ item: QrMenuItem; categoryName: string } | null>(null);
  const [selectedMods, setSelectedMods] = useState<Record<string, string[]>>({});
  const [kitchenNote, setKitchenNote] = useState('');

  // Slide-up Order Review drawer
  const [reviewOpen, setReviewOpen] = useState(false);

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
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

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
        if (
          s.status === 'PAID' ||
          s.status === 'CANCELLED' ||
          (s.kotStatuses.every((k) => k === 'SERVED') && s.kotStatuses.length > 0)
        ) {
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
            items: Object.values(cart).map((c) => ({
              menuItemId: c.menuItemId,
              quantity: c.qty,
              modifierIds: c.modifierIds,
              kitchenNote: c.kitchenNote || undefined,
            })),
          }),
        },
      ),
    onSuccess: (res) => {
      setSubmittedOrder(res);
      setOrderStage('PENDING');
      setCart({});
      setReviewOpen(false);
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

  const combos: ComboItem[] = useMemo(() => {
    if (!data) return [];
    return data.categories
      .flatMap((c) => c.items)
      .filter((it) => it.isCombo);
  }, [data]);

  const filteredCategories = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.categories
      .filter((c) => activeCatId === 'ALL' || c.id === activeCatId)
      .map((c) => ({
        ...c,
        items: c.items.filter((it) => {
          if (vegOnly && !it.isVeg) return false;
          if (q && !it.name.toLowerCase().includes(q) && !(it.description ?? '').toLowerCase().includes(q)) {
            return false;
          }
          return true;
        }),
      }))
      .filter((c) => c.items.length > 0);
  }, [data, activeCatId, vegOnly, search]);

  const itemQtyMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const line of Object.values(cart)) {
      map[line.menuItemId] = (map[line.menuItemId] ?? 0) + line.qty;
    }
    return map;
  }, [cart]);

  function selectCategory(id: string) {
    setActiveCatId(id);
    tabRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }

  function addLineToCart(
    item: { id: string; name: string; price: number },
    modifierIds: string[] = [],
    modifierNames: string[] = [],
    extraDelta = 0,
    note = '',
  ) {
    const sortedMods = [...modifierIds].sort();
    const cleanNote = note.trim();
    const key = `${item.id}|${sortedMods.join(',')}|${cleanNote}`;
    const unitPrice = item.price + extraDelta;

    setCart((prev) => ({
      ...prev,
      [key]: {
        key,
        menuItemId: item.id,
        name: item.name,
        basePrice: item.price,
        unitPrice,
        qty: (prev[key]?.qty ?? 0) + 1,
        modifierIds: sortedMods,
        modifierNames,
        kitchenNote: cleanNote || undefined,
      },
    }));
    setJustAddedId(item.id);
    setTimeout(() => setJustAddedId((curr) => (curr === item.id ? null : curr)), 260);
  }

  function openCustomize(item: QrMenuItem, categoryName: string) {
    setCustomItem({ item, categoryName });
    setSelectedMods({});
    setKitchenNote('');
  }

  function toggleModifier(group: ModifierGroup, modId: string) {
    setSelectedMods((prev) => {
      const curr = prev[group.id] ?? [];
      if (curr.includes(modId)) {
        return { ...prev, [group.id]: curr.filter((x) => x !== modId) };
      }
      if (group.maxSelect === 1) {
        return { ...prev, [group.id]: [modId] };
      }
      if (curr.length >= group.maxSelect) {
        return { ...prev, [group.id]: [...curr.slice(1), modId] };
      }
      return { ...prev, [group.id]: [...curr, modId] };
    });
  }

  function decrementSimpleItem(menuItemId: string) {
    setCart((prev) => {
      const matchingKey = Object.keys(prev).find((k) => prev[k].menuItemId === menuItemId);
      if (!matchingKey) return prev;
      const next = { ...prev };
      if (next[matchingKey].qty <= 1) delete next[matchingKey];
      else next[matchingKey] = { ...next[matchingKey], qty: next[matchingKey].qty - 1 };
      return next;
    });
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 p-4">
        <div className="h-20 animate-pulse rounded-2xl bg-(--sidebar)" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-44 animate-pulse rounded-2xl bg-(--sidebar)" />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="p-8 text-center text-sm text-rose-600">
        This table QR code is invalid or expired.
      </div>
    );
  }

  const cartLines = Object.values(cart);
  const total = cartLines.reduce((s, c) => s + c.unitPrice * c.qty, 0);
  const count = cartLines.reduce((s, c) => s + c.qty, 0);

  // Compute live price for Customize modal
  const customModsList = customItem
    ? (customItem.item.modifierGroups ?? []).flatMap((g) =>
        (selectedMods[g.id] ?? [])
          .map((id) => g.modifiers.find((m) => m.id === id))
          .filter((m): m is ModifierOption => Boolean(m)),
      )
    : [];
  const customExtra = customModsList.reduce((s, m) => s + m.priceDelta, 0);
  const customTotal = customItem ? customItem.item.price + customExtra : 0;

  return (
    <div className="mx-auto min-h-screen max-w-5xl bg-(--bg) px-4 pt-4 pb-32 text-(--fg)">
      {/* Café Hero Header */}
      <header className="mb-4 rounded-2xl border border-(--border) bg-(--card) p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-(--primary) text-(--primary-fg) shadow-xs">
              <Coffee className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight sm:text-lg">{data.branch.name}</h1>
              <p className="text-xs text-(--muted)">
                Table <span className="font-bold text-(--fg)">{data.table.name}</span> · {data.table.floorName}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                setSoundOn((v) => !v);
              }}
              aria-label={soundOn ? 'Mute ready chime' : 'Enable ready chime'}
              className="rounded-xl border border-(--border) bg-(--bg) p-2 text-(--muted) transition-colors hover:border-(--primary) hover:text-(--fg)"
            >
              {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            {(['WAITER', 'WATER', 'BILL'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => reqMut.mutate(t)}
                className="rounded-xl border border-(--border) bg-(--bg) px-2.5 py-1.5 text-[11px] font-semibold transition-colors hover:border-(--primary) active:scale-95"
              >
                {t === 'WAITER' ? 'Call Waiter' : t === 'WATER' ? 'Water' : 'Ask Bill'}
              </button>
            ))}
          </div>
        </div>
      </header>

      {submittedOrder ? (
        <div
          className={`gw-ticket-enter mx-auto max-w-2xl rounded-2xl border p-6 text-center shadow-sm ${
            orderStage === 'READY'
              ? 'border-emerald-500 bg-emerald-600 text-white'
              : 'border-emerald-300 bg-emerald-50 text-emerald-950'
          }`}
        >
          <div className="mx-auto mb-4 flex max-w-xs items-center justify-between text-[11px] font-semibold">
            {(['PENDING', 'PREPARING', 'READY'] as const).map((step, idx) => {
              const activeIdx =
                orderStage === 'READY' || orderStage === 'DONE' ? 2 : orderStage === 'PREPARING' ? 1 : 0;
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
                className="flex items-center gap-1.5 rounded-xl border border-current/25 bg-white/85 px-3.5 py-2 text-xs font-semibold text-stone-900"
              >
                <Receipt className="h-3.5 w-3.5" />
                View Digital Bill
              </button>
            )}
            {orderDetail && (
              <button
                type="button"
                onClick={() => {
                  const nextCart: Record<string, QrCartLine> = {};
                  for (const it of orderDetail.items) {
                    const matched = data.categories.flatMap((c) => c.items).find((m) => m.name === it.name);
                    if (matched) {
                      nextCart[matched.id] = {
                        key: matched.id,
                        menuItemId: matched.id,
                        name: matched.name,
                        basePrice: matched.price,
                        unitPrice: matched.price,
                        qty: it.quantity,
                        modifierIds: [],
                        modifierNames: [],
                      };
                    }
                  }
                  setCart(nextCart);
                  setSubmittedOrder(null);
                  setOrderStage('PENDING');
                  toast.success('Items loaded into your basket');
                }}
                className="flex items-center gap-1.5 rounded-xl border border-current/25 bg-white/85 px-3.5 py-2 text-xs font-semibold text-stone-900"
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
              className="rounded-xl bg-(--primary) px-4 py-2 text-xs font-semibold text-(--primary-fg)"
            >
              Order More Items
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Featured Combos & Deals Strip */}
          <FeaturedCombosStrip
            combos={combos}
            currency={data.branch.currency}
            onAddCombo={(combo) => {
              addLineToCart(combo);
              toast.success(`${combo.name} added!`);
            }}
          />

          {/* Compact Search + Mobile Category Strip */}
          <div className="sticky top-0 z-20 -mx-4 mb-4 border-b border-(--border) bg-(--bg)/95 px-4 py-2.5 backdrop-blur-sm">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-(--muted)" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search burgers, coffee, croissants, combos..."
                  className="w-full rounded-xl border border-(--border) bg-(--card) py-2 pr-8 pl-8 text-xs focus:border-(--primary) focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch('')}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-(--muted) hover:text-(--fg)"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-pressed={vegOnly}
                onClick={() => setVegOnly((v) => !v)}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  vegOnly
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-(--border) bg-(--card) text-(--fg) hover:border-emerald-600'
                }`}
              >
                <Leaf className="h-3.5 w-3.5" />
                Veg Only
              </button>
            </div>

            {/* Mobile Horizontal Category Strip */}
            <div
              role="tablist"
              aria-label="Menu categories"
              className="gw-hide-scrollbar mt-2 flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 md:hidden"
            >
              <button
                ref={(el) => {
                  tabRefs.current.ALL = el;
                }}
                type="button"
                role="tab"
                aria-selected={activeCatId === 'ALL'}
                onClick={() => selectCategory('ALL')}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                  activeCatId === 'ALL'
                    ? 'bg-(--primary) text-(--primary-fg) shadow-xs'
                    : 'border border-(--border) bg-(--card) text-(--muted)'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                All
              </button>
              {data.categories.map((cat) => {
                const Icon = getCategoryIcon(cat.name);
                const selected = activeCatId === cat.id;
                return (
                  <button
                    key={cat.id}
                    ref={(el) => {
                      tabRefs.current[cat.id] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => selectCategory(cat.id)}
                    className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'bg-(--primary) text-(--primary-fg) shadow-xs'
                        : 'border border-(--border) bg-(--card) text-(--muted)'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kiosk Split: Left Vertical Category Rail (md+) + Main Menu Cards */}
          <div className="flex gap-4">
            <aside
              aria-label="Kiosk category rail"
              className="hidden w-28 shrink-0 flex-col gap-2 md:flex lg:w-32"
            >
              <div className="sticky top-16 space-y-2">
                <button
                  type="button"
                  onClick={() => selectCategory('ALL')}
                  className={`flex w-full flex-col items-center gap-1.5 rounded-2xl border p-3 text-center transition-all ${
                    activeCatId === 'ALL'
                      ? 'border-(--primary) bg-(--primary) text-(--primary-fg) shadow-sm'
                      : 'border-(--border) bg-(--card) text-(--fg) hover:border-(--primary)'
                  }`}
                >
                  <Sparkles className="h-5 w-5" />
                  <span className="text-[11px] font-bold leading-tight">All Menu</span>
                </button>
                {data.categories.map((cat) => {
                  const Icon = getCategoryIcon(cat.name);
                  const selected = activeCatId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => selectCategory(cat.id)}
                      className={`flex w-full flex-col items-center gap-1.5 rounded-2xl border p-3 text-center transition-all ${
                        selected
                          ? 'border-(--primary) bg-(--primary) text-(--primary-fg) shadow-sm'
                          : 'border-(--border) bg-(--card) text-(--fg) hover:border-(--primary)'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                      <span className="text-[11px] font-bold leading-tight">{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </aside>

            <div className="min-w-0 flex-1">
              {filteredCategories.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-(--border) bg-(--card) py-12 text-center text-sm text-(--muted)">
                  No dishes match your filter.{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setVegOnly(false);
                      setActiveCatId('ALL');
                    }}
                    className="font-bold text-(--primary) underline"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <div className="space-y-7">
                  {filteredCategories.map((cat) => {
                    const CatIcon = getCategoryIcon(cat.name);
                    return (
                      <section key={cat.id} className="space-y-3">
                        <div className="flex items-center justify-between border-b border-(--border) pb-2">
                          <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-(--sidebar) text-(--primary)">
                              <CatIcon className="h-4 w-4" />
                            </span>
                            <h2 className="text-base font-extrabold tracking-tight">{cat.name}</h2>
                          </div>
                          <span className="text-[11px] font-semibold text-(--muted) tabular-nums">
                            {cat.items.length} {cat.items.length === 1 ? 'item' : 'items'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                          {cat.items.map((item, idx) => {
                            const qty = itemQtyMap[item.id] ?? 0;
                            const pulsing = justAddedId === item.id;
                            const hasMods = (item.modifierGroups?.length ?? 0) > 0;
                            const badge = item.isCombo ? 'Combo Deal' : idx === 0 ? 'Bestseller' : undefined;
                            return (
                              <article
                                key={item.id}
                                onClick={() => openCustomize(item, cat.name)}
                                className={`gw-menu-card flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border bg-(--card) ${
                                  qty > 0
                                    ? 'border-(--primary) ring-2 ring-(--primary)/25'
                                    : 'border-(--border)'
                                } ${pulsing ? 'scale-[0.985]' : ''}`}
                              >
                                <MenuDishArtwork
                                  name={item.name}
                                  categoryName={cat.name}
                                  isVeg={item.isVeg}
                                  prepMinutes={item.prepTimeMinutes}
                                  badge={badge}
                                  badgeTone={item.isCombo ? 'deal' : 'popular'}
                                  customizable={hasMods}
                                />

                                <div className="flex flex-1 flex-col justify-between p-3.5">
                                  <div>
                                    <h3 className="text-sm font-extrabold leading-snug text-(--fg)">
                                      {item.name}
                                    </h3>
                                    {item.description && (
                                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-(--muted)">
                                        {item.description}
                                      </p>
                                    )}
                                  </div>

                                  <div
                                    className="mt-3.5 flex items-center justify-between gap-2 border-t border-(--border)/60 pt-2.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <span className="rounded-lg bg-(--sidebar) px-2 py-1 text-sm font-black tabular-nums text-(--fg)">
                                      {formatMoney(item.price, data.branch.currency)}
                                    </span>

                                    {qty === 0 ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          hasMods ? openCustomize(item, cat.name) : addLineToCart(item)
                                        }
                                        className="inline-flex items-center gap-1 rounded-xl border border-(--primary)/40 bg-(--sidebar) px-3.5 py-1.5 text-xs font-bold text-(--primary) shadow-2xs transition-all hover:bg-(--primary) hover:text-(--primary-fg) active:scale-95"
                                      >
                                        {hasMods ? (
                                          <>
                                            <SlidersHorizontal className="h-3.5 w-3.5" />
                                            Customize
                                          </>
                                        ) : (
                                          <>
                                            <Plus className="h-3.5 w-3.5" />
                                            Add
                                          </>
                                        )}
                                      </button>
                                    ) : (
                                      <div className="gw-qty-pop inline-flex items-center gap-1.5 rounded-xl bg-(--primary) p-1 text-(--primary-fg) shadow-xs">
                                        <button
                                          type="button"
                                          aria-label={`Decrease ${item.name}`}
                                          onClick={() => decrementSimpleItem(item.id)}
                                          className="rounded-lg p-1 transition-colors hover:bg-black/15 active:scale-90"
                                        >
                                          <Minus className="h-3.5 w-3.5" />
                                        </button>
                                        <span className="min-w-5 text-center text-xs font-black tabular-nums">
                                          {qty}
                                        </span>
                                        <button
                                          type="button"
                                          aria-label={`Increase ${item.name}`}
                                          onClick={() =>
                                            hasMods ? openCustomize(item, cat.name) : addLineToCart(item)
                                          }
                                          className="rounded-lg p-1 transition-colors hover:bg-black/15 active:scale-90"
                                        >
                                          <Plus className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Sticky QSR "View My Order" Bar */}
      {count > 0 && (
        <div className="gw-basket-bar fixed inset-x-0 bottom-0 z-30 border-t border-(--border) bg-(--card)/95 p-3.5 shadow-2xl backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                setReviewOpen(true);
              }}
              className="flex flex-1 items-center justify-between gap-3 rounded-2xl bg-(--primary) px-5 py-3 text-sm font-bold text-(--primary-fg) shadow-md transition-transform hover:opacity-95 active:scale-[0.99]"
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/15 text-xs font-bold tabular-nums">
                  {count}
                </span>
                <span>View My Order</span>
              </span>
              <span className="flex items-center gap-1.5 tabular-nums">
                {formatMoney(total, data.branch.currency)}
                <ChevronRight className="h-4 w-4" />
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Tap-to-Customize Modal */}
      <ModalDialog
        open={Boolean(customItem)}
        onClose={() => setCustomItem(null)}
        title={customItem ? `Customize ${customItem.item.name}` : 'Customize'}
      >
        {customItem && (
          <div className="space-y-4">
            <div className="-mx-5 -mt-5">
              <MenuDishArtwork
                name={customItem.item.name}
                categoryName={customItem.categoryName}
                isVeg={customItem.item.isVeg}
                prepMinutes={customItem.item.prepTimeMinutes}
                badge={customItem.item.isCombo ? 'Combo Deal' : undefined}
                badgeTone="deal"
              />
            </div>

            {customItem.item.description && (
              <p className="text-xs leading-relaxed text-(--muted)">{customItem.item.description}</p>
            )}

            {(customItem.item.modifierGroups ?? []).map((group) => {
              const chosen = selectedMods[group.id] ?? [];
              return (
                <div key={group.id} className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{group.name}</span>
                    <span className="text-[11px] font-medium text-(--muted)">
                      {group.maxSelect === 1 ? 'Pick 1' : `Up to ${group.maxSelect}`}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {group.modifiers.map((mod) => {
                      const active = chosen.includes(mod.id);
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => toggleModifier(group, mod.id)}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-(--primary) bg-(--sidebar) text-(--fg)'
                              : 'border-(--border) bg-(--bg) hover:border-(--primary)'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            {active && <Check className="h-3.5 w-3.5 shrink-0 text-(--primary)" />}
                            <span className="truncate">{mod.name}</span>
                          </span>
                          <span className="ml-1 shrink-0 tabular-nums text-(--muted)">
                            {mod.priceDelta > 0 ? `+${formatMoney(mod.priceDelta, data.branch.currency)}` : 'Free'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="space-y-2">
              <label className="block text-xs font-bold">Special Kitchen Note</label>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_NOTES.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      setKitchenNote((curr) => (curr.includes(chip) ? curr : curr ? `${curr}, ${chip}` : chip))
                    }
                    className="rounded-full border border-(--border) bg-(--sidebar) px-2.5 py-1 text-[11px] font-medium hover:border-(--primary)"
                  >
                    + {chip}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={kitchenNote}
                onChange={(e) => setKitchenNote(e.target.value)}
                placeholder="e.g. Less ice, extra hot, no onions..."
                className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-xs focus:border-(--primary) focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const modIds = customModsList.map((m) => m.id);
                const modNames = customModsList.map((m) => m.name);
                addLineToCart(customItem.item, modIds, modNames, customExtra, kitchenNote);
                toast.success(`${customItem.item.name} added to order`);
                setCustomItem(null);
              }}
              className="flex w-full items-center justify-between rounded-xl bg-(--primary) px-4 py-3 text-sm font-bold text-(--primary-fg) shadow-sm hover:opacity-95 active:scale-[0.99]"
            >
              <span>Add to Order</span>
              <span className="tabular-nums">{formatMoney(customTotal, data.branch.currency)}</span>
            </button>
          </div>
        )}
      </ModalDialog>

      {/* Slide-Up "View My Order" Review Tray */}
      <ModalDialog open={reviewOpen} onClose={() => setReviewOpen(false)} title={`My Order · Table ${data.table.name}`}>
        <div className="space-y-4">
          <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
            {cartLines.map((line) => (
              <div
                key={line.key}
                className="flex items-start justify-between gap-3 rounded-xl border border-(--border) bg-(--bg) p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">{line.name}</div>
                  {line.modifierNames.length > 0 && (
                    <div className="mt-0.5 text-[11px] text-(--muted)">
                      {line.modifierNames.join(' · ')}
                    </div>
                  )}
                  {line.kitchenNote && (
                    <div className="mt-0.5 text-[11px] font-medium text-amber-700">
                      Note: {line.kitchenNote}
                    </div>
                  )}
                  <div className="mt-1 text-xs font-bold tabular-nums text-(--primary)">
                    {formatMoney(line.unitPrice * line.qty, data.branch.currency)}
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-xl bg-(--card) border border-(--border) p-1">
                  <button
                    type="button"
                    aria-label="Decrease"
                    onClick={() =>
                      setCart((prev) => {
                        const next = { ...prev };
                        if (line.qty <= 1) delete next[line.key];
                        else next[line.key] = { ...next[line.key], qty: line.qty - 1 };
                        return next;
                      })
                    }
                    className="rounded-lg p-1 hover:bg-(--sidebar)"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-5 text-center text-xs font-bold tabular-nums">{line.qty}</span>
                  <button
                    type="button"
                    aria-label="Increase"
                    onClick={() =>
                      setCart((prev) => ({
                        ...prev,
                        [line.key]: { ...prev[line.key], qty: line.qty + 1 },
                      }))
                    }
                    className="rounded-lg p-1 hover:bg-(--sidebar)"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-(--muted)">Your Name (optional, for token callout)</label>
            <input
              type="text"
              placeholder="e.g. Aarav"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-sm focus:border-(--primary) focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between border-t border-(--border) pt-3 text-sm font-bold">
            <span>Order Total ({count} items)</span>
            <span className="text-base tabular-nums text-(--primary)">
              {formatMoney(total, data.branch.currency)}
            </span>
          </div>

          <button
            type="button"
            disabled={submitMut.isPending || count === 0}
            onClick={() => {
              unlockAudio();
              submitMut.mutate();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-(--primary) py-3.5 text-sm font-bold text-(--primary-fg) shadow-sm hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
          >
            <ShoppingBag className="h-4 w-4" />
            {submitMut.isPending ? 'Sending to Kitchen...' : 'Confirm & Send to Kitchen'}
          </button>
        </div>
      </ModalDialog>

      <ModalDialog open={showBill} onClose={() => setShowBill(false)} title="Your Digital Bill">
        {orderDetail && <GrowwviaReceipt data={orderDetail} />}
      </ModalDialog>
    </div>
  );
}
