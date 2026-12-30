'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Check, Minus, Monitor, Plus, Printer, Search, ShoppingBag, Trash2, Vault } from 'lucide-react';
import { io } from 'socket.io-client';
import { toast } from 'sonner';
import { computeBill, round2 } from '@growwvia/types';
import { apiFetch, formatMoney } from '@/lib/api';
import { getSocketUrl } from '@/lib/socket';
import { FeaturedCombosStrip } from '@/components/featured-combos-strip';
import { ModalDialog } from '@/components/modal-dialog';
import { GrowwviaReceipt, type ReceiptPayload } from '@/components/growwvia-receipt';

interface Modifier {
  id: string;
  name: string;
  priceDelta: number;
}
interface ModifierGroup {
  id: string;
  name: string;
  required: boolean;
  maxSelect: number;
  modifiers: Modifier[];
}
interface MenuItem {
  id: string;
  name: string;
  description?: string;
  price: number;
  taxRatePercent: number;
  isVeg: boolean;
  isAvailable: boolean;
  isCombo?: boolean;
  comboSummary?: string | null;
  prepTimeMinutes?: number;
  kitchenStation: string;
  modifierGroups: ModifierGroup[];
}
interface Category {
  id: string;
  name: string;
  items: MenuItem[];
}
interface TableItem {
  id: string;
  name: string;
  status: string;
}
interface Floor {
  id: string;
  name: string;
  tables: TableItem[];
}

interface CartLine {
  key: string;
  menuItem: MenuItem;
  modifiers: Modifier[];
  quantity: number;
  kitchenNote?: string;
}

interface OpenOrder {
  id: string;
  orderNumber: string;
  tokenNumber?: number | null;
  type: string;
  status: string;
  totalAmount: number;
  paidAmount: number;
  table?: { id: string; name: string } | null;
  items: Array<{
    id: string;
    name: string;
    unitPrice: number;
    taxRatePercent: number;
    quantity: number;
    modifiers: Array<{ name: string; priceDelta: number }>;
  }>;
}

export default function PosPage() {
  const qc = useQueryClient();
  const [selectedCat, setSelectedCat] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [orderType, setOrderType] = useState<'DINE_IN' | 'TAKEAWAY'>('DINE_IN');
  const [tableId, setTableId] = useState<string>('');
  const [forceNewBill, setForceNewBill] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [modItem, setModItem] = useState<MenuItem | null>(null);
  const [chosenMods, setChosenMods] = useState<Record<string, string[]>>({});
  const [kitchenNote, setKitchenNote] = useState('');

  // Checkout / settle state
  const [settleOrder, setSettleOrder] = useState<OpenOrder | null>(null);
  const [discountPct, setDiscountPct] = useState(0);
  const [tip, setTip] = useState(0);
  const [payMethod, setPayMethod] = useState<'CASH' | 'CARD' | 'UPI' | 'GIFT_CARD'>('UPI');
  const [tendered, setTendered] = useState('');
  const [giftCardCode, setGiftCardCode] = useState('');
  const [receiptOrderId, setReceiptOrderId] = useState<string | null>(null);
  const [transferTableId, setTransferTableId] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [discountFlat, setDiscountFlat] = useState(0);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [splitPay, setSplitPay] = useState(false);
  const [splitCashAmt, setSplitCashAmt] = useState('');
  const [drawerOpenModal, setDrawerOpenModal] = useState(false);
  const [openingFloat, setOpeningFloat] = useState('2000');
  const [countedCash, setCountedCash] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  const { data: cashShift } = useQuery({
    queryKey: ['cash-shift'],
    queryFn: () =>
      apiFetch<{ id: string; openingFloat: number; cashSales: number; refunds: number; expectedCash: number } | null>(
        '/v1/cash-shifts/current',
      ),
  });

  const openShiftMut = useMutation({
    mutationFn: () =>
      apiFetch('/v1/cash-shifts/open', {
        method: 'POST',
        body: JSON.stringify({ openingFloat: Number(openingFloat) || 0 }),
      }),
    onSuccess: () => {
      toast.success('Cash drawer opened');
      qc.invalidateQueries({ queryKey: ['cash-shift'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const closeShiftMut = useMutation({
    mutationFn: () =>
      apiFetch<{ variance: number }>('/v1/cash-shifts/close', {
        method: 'POST',
        body: JSON.stringify({ countedCash: Number(countedCash) || 0 }),
      }),
    onSuccess: (res) => {
      toast.success(`Shift closed (variance: ${formatMoney(res.variance ?? 0)})`);
      setDrawerOpenModal(false);
      setCountedCash('');
      qc.invalidateQueries({ queryKey: ['cash-shift'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const { data: receiptData } = useQuery({
    queryKey: ['receipt', receiptOrderId],
    queryFn: () => apiFetch<ReceiptPayload>(`/v1/orders/${receiptOrderId}/receipt`),
    enabled: Boolean(receiptOrderId),
  });

  const { data: paidOrders } = useQuery({
    queryKey: ['orders', 'PAID'],
    queryFn: () => apiFetch<OpenOrder[]>('/v1/orders?status=PAID'),
  });

  const { data: customers } = useQuery({
    queryKey: ['customers'],
    queryFn: () =>
      apiFetch<Array<{ id: string; name: string; phone: string; loyaltyPoints: number }>>(
        '/v1/customers',
      ),
  });

  const selectedCustomer = useMemo(
    () => customers?.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId],
  );

  const applyCouponMut = useMutation({
    mutationFn: () =>
      apiFetch<{ code: string; type: 'PERCENT' | 'FIXED'; value: number }>(
        `/v1/coupons/validate?code=${encodeURIComponent(couponInput)}&subtotal=${settleBillPreview?.subtotal ?? 0}`,
      ),
    onSuccess: (c) => {
      setAppliedCoupon(c.code);
      if (c.type === 'PERCENT') {
        setDiscountPct(c.value);
        setDiscountFlat(0);
      } else {
        setDiscountFlat(c.value);
        setDiscountPct(0);
      }
      toast.success(`Coupon ${c.code} applied`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Invalid coupon'),
  });

  const refundMut = useMutation({
    mutationFn: ({ id, amount }: { id: string; amount: number }) =>
      apiFetch(`/v1/orders/${id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ amount, reason: 'POS cashier refund' }),
      }),
    onSuccess: () => {
      toast.success('Refund recorded');
      qc.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Refund failed'),
  });

  const transferMut = useMutation({
    mutationFn: () =>
      apiFetch(`/v1/orders/${settleOrder?.id}/transfer-table`, {
        method: 'POST',
        body: JSON.stringify({ tableId: transferTableId }),
      }),
    onSuccess: () => {
      toast.success('Table transferred');
      setSettleOrder(null);
      setTransferTableId('');
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['tables'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Transfer failed'),
  });

  const splitFirstMut = useMutation({
    mutationFn: () =>
      apiFetch(`/v1/orders/${settleOrder?.id}/split`, {
        method: 'POST',
        body: JSON.stringify({ itemIds: [settleOrder?.items[0]?.id] }),
      }),
    onSuccess: () => {
      toast.success('Split first item into new bill');
      setSettleOrder(null);
      qc.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Split failed'),
  });

  const { data: menuData } = useQuery({
    queryKey: ['menu'],
    queryFn: () => apiFetch<{ categories: Category[] }>('/v1/menu'),
  });

  const { data: floors } = useQuery({
    queryKey: ['tables'],
    queryFn: () => apiFetch<Floor[]>('/v1/tables'),
  });

  const { data: openOrders } = useQuery({
    queryKey: ['orders', 'OPEN'],
    queryFn: () => apiFetch<OpenOrder[]>('/v1/orders?status=OPEN'),
  });

  const allTables = useMemo(() => floors?.flatMap((f) => f.tables) ?? [], [floors]);

  const activeTableOrder = useMemo(() => {
    if (orderType !== 'DINE_IN' || !tableId) return null;
    return openOrders?.find((o) => o.table?.id === tableId) ?? null;
  }, [orderType, tableId, openOrders]);

  const draftKey = useMemo(
    () => `gw_pos_draft_${orderType === 'DINE_IN' ? tableId || 'none' : 'takeaway'}`,
    [orderType, tableId],
  );

  useEffect(() => {
    setForceNewBill(false);
    try {
      const raw = localStorage.getItem(draftKey);
      setCart(raw ? JSON.parse(raw) : []);
    } catch {
      setCart([]);
    }
  }, [draftKey]);

  useEffect(() => {
    try {
      if (cart.length > 0) {
        localStorage.setItem(draftKey, JSON.stringify(cart));
      } else {
        localStorage.removeItem(draftKey);
      }
    } catch {
      // ignore storage errors
    }
  }, [cart, draftKey]);

  const visibleItems = useMemo(() => {
    const cats = menuData?.categories ?? [];
    const items =
      selectedCat === 'ALL'
        ? cats.flatMap((c) => c.items)
        : cats.find((c) => c.id === selectedCat)?.items ?? [];
    const q = search.trim().toLowerCase();
    return items.filter(
      (i) => i.isAvailable && (!q || i.name.toLowerCase().includes(q)),
    );
  }, [menuData, selectedCat, search]);

  const cartBill = useMemo(
    () =>
      computeBill({
        lines: cart.map((c) => ({
          unitPrice: round2(
            c.menuItem.price + c.modifiers.reduce((s, m) => s + m.priceDelta, 0),
          ),
          quantity: c.quantity,
          taxRatePercent: c.menuItem.taxRatePercent,
        })),
      }),
    [cart],
  );

  // Sync live cart to Guest /display screen
  useEffect(() => {
    apiFetch('/v1/orders/display-sync', {
      method: 'POST',
      body: JSON.stringify({
        items: cart.map((c) => ({
          name: c.menuItem.name,
          quantity: c.quantity,
          unitPrice: round2(c.menuItem.price + c.modifiers.reduce((s, m) => s + m.priceDelta, 0)),
          modifiers: c.modifiers.map((m) => m.name),
        })),
        subtotal: cartBill.subtotal,
        taxAmount: cartBill.taxAmount,
        totalDue: cartBill.totalDue,
      }),
    }).catch(() => {});
  }, [cart, cartBill]);

  // Keyboard shortcuts: / search, F1 Dine-In, F2 Takeaway
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'F1') {
        e.preventDefault();
        setOrderType('DINE_IN');
      } else if (e.key === 'F2') {
        e.preventDefault();
        setOrderType('TAKEAWAY');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Notify counter staff when KDS marks an order READY
  useEffect(() => {
    const socket = io(getSocketUrl(), { withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on(
      'order.ready',
      (p: { orderNumber: string; tokenNumber?: number | null; tableName?: string | null }) => {
        const label = p.tokenNumber ? `Token #${p.tokenNumber}` : p.orderNumber;
        toast.success(
          p.tableName
            ? `${label} (Table ${p.tableName}) is READY!`
            : `${label} is READY — call customer to counter!`,
        );
      },
    );
    return () => {
      socket.disconnect();
    };
  }, []);

  function addItemToCart(item: MenuItem, mods: Modifier[], note?: string) {
    const key = `${item.id}:${mods.map((m) => m.id).sort().join(',')}:${note ?? ''}`;
    setCart((prev) => {
      const idx = prev.findIndex((p) => p.key === key);
      if (idx >= 0) {
        return prev.map((p, i) => (i === idx ? { ...p, quantity: p.quantity + 1 } : p));
      }
      return [...prev, { key, menuItem: item, modifiers: mods, quantity: 1, kitchenNote: note }];
    });
  }

  function handleItemClick(item: MenuItem) {
    if (item.modifierGroups.length > 0) {
      setModItem(item);
      setChosenMods({});
      setKitchenNote('');
    } else {
      addItemToCart(item, []);
    }
  }

  const createOrderMut = useMutation({
    mutationFn: () => {
      const payloadItems = cart.map((c) => ({
        menuItemId: c.menuItem.id,
        quantity: c.quantity,
        kitchenNote: c.kitchenNote || undefined,
        modifierIds: c.modifiers.map((m) => m.id),
      }));

      if (activeTableOrder && !forceNewBill) {
        return apiFetch<OpenOrder>(`/v1/orders/${activeTableOrder.id}/items`, {
          method: 'POST',
          body: JSON.stringify({ items: payloadItems }),
        });
      }

      return apiFetch<OpenOrder>('/v1/orders', {
        method: 'POST',
        body: JSON.stringify({
          type: orderType,
          tableId: orderType === 'DINE_IN' ? tableId : undefined,
          items: payloadItems,
        }),
      });
    },
    onSuccess: (order) => {
      const wasAppend = Boolean(activeTableOrder && !forceNewBill);
      toast.success(
        wasAppend
          ? `Added items to ${order.orderNumber} · KOT fired`
          : order.tokenNumber
            ? `Order ${order.orderNumber} · Token #${order.tokenNumber} sent to kitchen`
            : `Order ${order.orderNumber} sent to kitchen`,
      );
      setCart([]);
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignore
      }
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['tables'] });
      if (orderType === 'TAKEAWAY') {
        setSettleOrder(order);
        setDiscountPct(0);
        setTip(0);
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Order failed'),
  });

  const settleBillPreview = useMemo(() => {
    if (!settleOrder) return null;
    const loyaltyDisc = round2((redeemPoints || 0) * 0.5);
    return computeBill({
      lines: settleOrder.items.map((i) => ({
        unitPrice: i.unitPrice,
        quantity: i.quantity,
        taxRatePercent: i.taxRatePercent,
      })),
      discountPercent: discountPct,
      discountFlat: round2(discountFlat + loyaltyDisc),
      tip,
    });
  }, [settleOrder, discountPct, discountFlat, redeemPoints, tip]);

  const checkoutMut = useMutation({
    mutationFn: async () => {
      if (!settleOrder || !settleBillPreview) return;
      const due = round2(Math.max(0, settleBillPreview.totalDue - settleOrder.paidAmount));
      const cashPart = splitPay ? Math.min(due, Math.max(0, Number(splitCashAmt) || 0)) : 0;
      const remPart = round2(due - cashPart);
      const payments = splitPay
        ? [
            ...(cashPart > 0 ? [{ method: 'CASH' as const, amount: cashPart, tendered: cashPart }] : []),
            ...(remPart > 0 ? [{ method: 'UPI' as const, amount: remPart }] : []),
          ]
        : [
            {
              method: payMethod,
              amount: due,
              ...(payMethod === 'CASH'
                ? { tendered: tendered ? Number(tendered) : due }
                : {}),
              ...(payMethod === 'GIFT_CARD' ? { reference: giftCardCode } : {}),
            },
          ];

      return apiFetch<{ order: OpenOrder; changeDue: number; earnedPoints?: number }>(
        `/v1/orders/${settleOrder.id}/checkout`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...(appliedCoupon ? { couponCode: appliedCoupon } : { discountPercent: discountPct, discountFlat }),
            ...(selectedCustomerId ? { customerId: selectedCustomerId, loyaltyPointsToRedeem: redeemPoints } : {}),
            tip,
            payments,
          }),
        },
      );
    },
    onSuccess: (res) => {
      if (!res) return;
      const ptsMsg = res.earnedPoints ? ` (+${res.earnedPoints} pts)` : '';
      toast.success(
        res.changeDue > 0
          ? `Paid! Change due: ${formatMoney(res.changeDue)}${ptsMsg}`
          : `Order ${res.order.orderNumber} settled${ptsMsg}`,
      );
      setReceiptOrderId(res.order.id);
      setSettleOrder(null);
      setTendered('');
      setGiftCardCode('');
      setAppliedCoupon(null);
      setCouponInput('');
      setDiscountFlat(0);
      setSelectedCustomerId('');
      setRedeemPoints(0);
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['tables'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['gift-cards'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Checkout failed'),
  });

  return (
    <>
    <div className="no-print grid grid-cols-1 gap-5 lg:grid-cols-[1fr_390px]">
      {/* Left: Menu */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">POS Terminal</h1>
            <p className="text-xs text-(--muted)">
              Shortcuts: <kbd className="rounded bg-(--sidebar) px-1">/</kbd> search ·{' '}
              <kbd className="rounded bg-(--sidebar) px-1">F1</kbd> Dine-In ·{' '}
              <kbd className="rounded bg-(--sidebar) px-1">F2</kbd> Takeaway
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpenModal(true)}
              className="flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-xs font-semibold hover:border-(--primary)"
            >
              <Vault className="h-3.5 w-3.5" />
              {cashShift ? 'Cash Shift Open' : 'Open Drawer'}
            </button>
            <Link
              href="/display"
              target="_blank"
              className="flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-xs font-semibold hover:border-(--primary)"
            >
              <Monitor className="h-3.5 w-3.5" />
              Guest Display
            </Link>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-(--muted)" />
              <input
                ref={searchRef}
                type="search"
                placeholder="Search coffee, brunch..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-(--border) bg-(--card) py-2 pl-9 pr-3 text-sm outline-none focus:border-(--primary)"
              />
            </div>
          </div>
        </div>

        {/* Featured Combos & Deals Strip */}
        <FeaturedCombosStrip
          combos={(menuData?.categories ?? []).flatMap((c) => c.items).filter((it) => it.isCombo)}
          onAddCombo={(combo) => {
            const full = (menuData?.categories ?? []).flatMap((c) => c.items).find((it) => it.id === combo.id);
            if (full) handleItemClick(full);
          }}
        />

        {/* Category Pills */}
        <div className="gw-hide-scrollbar flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCat('ALL')}
            className={`shrink-0 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selectedCat === 'ALL'
                ? 'border-(--primary) bg-(--primary) text-(--primary-fg)'
                : 'border-(--border) bg-(--card) hover:bg-(--sidebar)'
            }`}
          >
            All Items
          </button>
          {(menuData?.categories ?? []).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCat(cat.id)}
              className={`shrink-0 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                selectedCat === cat.id
                  ? 'border-(--primary) bg-(--primary) text-(--primary-fg)'
                  : 'border-(--border) bg-(--card) hover:bg-(--sidebar)'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Clean High-Density POS Menu Grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {visibleItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleItemClick(item)}
              className="gw-card-hover flex flex-col justify-between rounded-2xl border border-(--border) bg-(--card) p-3.5 text-left hover:border-(--primary) active:scale-[0.985]"
            >
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span
                    className={`inline-block h-2.5 w-2.5 rounded-full ${
                      item.isVeg ? 'bg-emerald-600' : 'bg-rose-600'
                    }`}
                    title={item.isVeg ? 'Veg' : 'Non-Veg'}
                  />
                  <span className="text-[11px] font-medium text-(--muted)">
                    {item.isCombo ? 'Combo' : item.kitchenStation}
                  </span>
                </div>
                <div className="text-sm font-bold leading-snug">{item.name}</div>
                {item.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-(--muted)">{item.description}</p>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-(--border)/60 pt-2">
                <span className="text-sm font-bold tabular-nums text-(--fg)">{formatMoney(item.price)}</span>
                {item.modifierGroups.length > 0 && (
                  <span className="rounded-md bg-(--sidebar) px-1.5 py-0.5 text-[10px] font-semibold text-(--primary)">
                    Customize
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Open Bills Strip */}
        {(openOrders?.length ?? 0) > 0 && (
          <div className="rounded-2xl border border-(--border) bg-(--card) p-4">
            <h2 className="mb-2.5 text-sm font-semibold">Open Bills ({openOrders?.length})</h2>
            <div className="flex flex-wrap gap-2">
              {openOrders?.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--bg) px-3 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSettleOrder(o);
                      setDiscountPct(0);
                      setTip(0);
                    }}
                    className="flex items-center gap-2 hover:text-(--primary)"
                  >
                    <span className="font-semibold">
                      {o.tokenNumber ? `#${o.tokenNumber} · ` : ''}
                      {o.table?.name ?? 'Takeaway'}
                    </span>
                    <span className="text-(--muted)">{o.orderNumber}</span>
                    <span className="font-semibold tabular-nums text-(--primary)">
                      {formatMoney(o.totalAmount)}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Buzz guest for ${o.orderNumber}`}
                    onClick={() =>
                      apiFetch(`/v1/orders/${o.id}/buzz`, { method: 'POST' })
                        .then(() => toast.success(`Buzzed ${o.tokenNumber ? `Token #${o.tokenNumber}` : o.orderNumber}`))
                        .catch(() => {})
                    }
                    className="rounded-md bg-(--sidebar) p-1 text-(--muted) hover:text-(--primary)"
                  >
                    <BellRing className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Print bill for ${o.orderNumber}`}
                    onClick={() => setReceiptOrderId(o.id)}
                    className="ml-1 rounded-md bg-(--sidebar) p-1 text-(--muted) hover:text-(--primary)"
                  >
                    <Printer className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        {/* Recent Paid Bills */}
        {(paidOrders?.length ?? 0) > 0 && (
          <div className="rounded-2xl border border-(--border) bg-(--card) p-4">
            <h2 className="mb-2.5 text-sm font-semibold">Recent Paid Bills</h2>
            <div className="flex flex-wrap gap-2">
              {paidOrders?.slice(0, 6).map((o) => (
                <div
                  key={o.id}
                  className="flex items-center gap-2 rounded-xl border border-(--border) bg-(--bg) px-3 py-1.5 text-xs"
                >
                  <span className="font-semibold">
                    {o.tokenNumber ? `#${o.tokenNumber} · ` : ''}
                    {o.orderNumber}
                  </span>
                  <span className="tabular-nums text-(--muted)">{formatMoney(o.totalAmount)}</span>
                  <button
                    type="button"
                    onClick={() => setReceiptOrderId(o.id)}
                    className="rounded-md bg-(--sidebar) px-2 py-0.5 font-medium hover:text-(--primary)"
                  >
                    Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => refundMut.mutate({ id: o.id, amount: o.totalAmount })}
                    className="rounded-md bg-rose-100 px-2 py-0.5 font-medium text-rose-800 hover:bg-rose-200"
                  >
                    Refund
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right: Active Cart */}
      <aside className="flex h-fit flex-col rounded-2xl border border-(--border) bg-(--card) p-4 lg:sticky lg:top-6">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <ShoppingBag className="h-4 w-4 text-(--primary)" />
            <span>Current Order</span>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs text-(--muted) hover:text-rose-600"
            >
              Clear
            </button>
          )}
        </div>

        <div className="mb-3 grid grid-cols-2 rounded-xl bg-(--sidebar) p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setOrderType('DINE_IN')}
            className={`rounded-lg py-1.5 ${orderType === 'DINE_IN' ? 'bg-(--card) shadow-xs' : 'text-(--muted)'}`}
          >
            Dine-In
          </button>
          <button
            type="button"
            onClick={() => setOrderType('TAKEAWAY')}
            className={`rounded-lg py-1.5 ${orderType === 'TAKEAWAY' ? 'bg-(--card) shadow-xs' : 'text-(--muted)'}`}
          >
            Takeaway
          </button>
        </div>

        {orderType === 'DINE_IN' && (
          <div className="mb-3 space-y-2">
            <select
              aria-label="Select table"
              value={tableId}
              onChange={(e) => setTableId(e.target.value)}
              className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-sm"
            >
              <option value="">Choose a table...</option>
              {allTables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.status})
                </option>
              ))}
            </select>
            {activeTableOrder && (
              <div className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
                <span>
                  {forceNewBill
                    ? 'Creating new separate bill'
                    : `Adding to ${activeTableOrder.orderNumber}${activeTableOrder.tokenNumber ? ` (#${activeTableOrder.tokenNumber})` : ''}`}
                </span>
                <button
                  type="button"
                  onClick={() => setForceNewBill((v) => !v)}
                  className="font-semibold text-(--primary) underline"
                >
                  {forceNewBill ? 'Add to Open Bill' : 'New Separate Bill'}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="max-h-72 space-y-2.5 overflow-y-auto py-1">
          {cart.length === 0 ? (
            <p className="py-10 text-center text-xs text-(--muted)">
              Cart is empty. Tap menu items to add.
            </p>
          ) : (
            cart.map((line) => {
              const unit = round2(
                line.menuItem.price + line.modifiers.reduce((s, m) => s + m.priceDelta, 0),
              );
              return (
                <div
                  key={line.key}
                  className="flex items-start justify-between gap-2 rounded-xl border border-(--border) bg-(--bg) p-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{line.menuItem.name}</div>
                    {line.modifiers.length > 0 && (
                      <div className="text-xs text-(--muted)">
                        {line.modifiers.map((m) => m.name).join(', ')}
                      </div>
                    )}
                    {line.kitchenNote && (
                      <div className="text-xs italic text-(--primary)">
                        Note: {line.kitchenNote}
                      </div>
                    )}
                    <div className="mt-1 text-xs font-semibold tabular-nums">
                      {formatMoney(unit * line.quantity)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((p) =>
                              p.key === line.key ? { ...p, quantity: p.quantity - 1 } : p,
                            )
                            .filter((p) => p.quantity > 0),
                        )
                      }
                      className="rounded-lg border border-(--border) p-1 hover:bg-(--card)"
                    >
                      {line.quantity === 1 ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                    </button>
                    <span className="w-6 text-center text-xs font-semibold tabular-nums">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((p) =>
                            p.key === line.key ? { ...p, quantity: p.quantity + 1 } : p,
                          ),
                        )
                      }
                      className="rounded-lg border border-(--border) p-1 hover:bg-(--card)"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="mt-4 space-y-1.5 border-t border-(--border) pt-3 text-xs">
          <div className="flex justify-between text-(--muted)">
            <span>Subtotal (incl. GST)</span>
            <span className="tabular-nums">{formatMoney(cartBill.subtotal)}</span>
          </div>
          <div className="flex justify-between text-(--muted)">
            <span>GST included</span>
            <span className="tabular-nums">{formatMoney(cartBill.taxAmount)}</span>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatMoney(cartBill.totalDue)}</span>
          </div>
        </div>

        {orderType === 'DINE_IN' && cart.length > 0 && !tableId && (
          <p className="mt-3 text-center text-xs font-medium text-amber-600 dark:text-amber-400">
            Select a table above (or switch to Takeaway)
          </p>
        )}

        <button
          type="button"
          disabled={cart.length === 0 || createOrderMut.isPending}
          onClick={() => {
            if (orderType === 'DINE_IN' && !tableId) {
              toast.error('Please select a table for Dine-In (or switch to Takeaway)');
              return;
            }
            createOrderMut.mutate();
          }}
          className="mt-3 w-full rounded-xl bg-(--primary) py-2.5 text-sm font-semibold text-(--primary-fg) hover:opacity-95 disabled:opacity-50"
        >
          {createOrderMut.isPending
            ? 'Sending...'
            : activeTableOrder && !forceNewBill
              ? 'Add to Bill & Fire KOT'
              : orderType === 'DINE_IN'
                ? 'Send KOT to Kitchen'
                : 'Place & Checkout'}
        </button>
      </aside>

      {/* Modifier Modal */}
      <ModalDialog
        open={Boolean(modItem)}
        onClose={() => setModItem(null)}
        title={modItem ? `Customize ${modItem.name}` : 'Customize'}
      >
        {modItem && (
          <div className="space-y-4">
            {modItem.modifierGroups.map((group) => {
              const selected = chosenMods[group.id] ?? [];
              return (
                <div key={group.id}>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--muted)">
                    {group.name} (max {group.maxSelect})
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {group.modifiers.map((m) => {
                      const active = selected.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setChosenMods((prev) => {
                              const cur = prev[group.id] ?? [];
                              if (cur.includes(m.id)) {
                                return { ...prev, [group.id]: cur.filter((id) => id !== m.id) };
                              }
                              if (group.maxSelect === 1) {
                                return { ...prev, [group.id]: [m.id] };
                              }
                              if (cur.length >= group.maxSelect) return prev;
                              return { ...prev, [group.id]: [...cur, m.id] };
                            });
                          }}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium ${
                            active
                              ? 'border-(--primary) bg-(--sidebar)'
                              : 'border-(--border) bg-(--bg)'
                          }`}
                        >
                          <span>{m.name}</span>
                          <span className="tabular-nums text-(--muted)">
                            {m.priceDelta > 0 ? `+${formatMoney(m.priceDelta)}` : 'Free'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <div>
              <label htmlFor="kitchen-note" className="mb-1 block text-xs font-medium text-(--muted)">
                Kitchen Note (optional)
              </label>
              <input
                id="kitchen-note"
                value={kitchenNote}
                onChange={(e) => setKitchenNote(e.target.value)}
                placeholder="e.g. extra hot, less ice"
                className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const pickedIds = Object.values(chosenMods).flat();
                const picked = modItem.modifierGroups
                  .flatMap((g) => g.modifiers)
                  .filter((m) => pickedIds.includes(m.id));
                addItemToCart(modItem, picked, kitchenNote.trim() || undefined);
                setModItem(null);
              }}
              className="w-full rounded-xl bg-(--primary) py-2.5 text-sm font-semibold text-(--primary-fg)"
            >
              Add to Order
            </button>
          </div>
        )}
      </ModalDialog>

      {/* Settlement / Checkout Modal */}
      <ModalDialog
        open={Boolean(settleOrder)}
        onClose={() => setSettleOrder(null)}
        title={settleOrder ? `Settle ${settleOrder.orderNumber}` : 'Settle Bill'}
      >
        {settleOrder && settleBillPreview && (
          <div className="space-y-4">
            <div className="space-y-2">
              <select
                aria-label="Attach customer"
                value={selectedCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value);
                  setRedeemPoints(0);
                }}
                className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-xs"
              >
                <option value="">Walk-in Guest (no loyalty)</option>
                {(customers ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone}) · {c.loyaltyPoints} pts
                  </option>
                ))}
              </select>
              {selectedCustomer && selectedCustomer.loyaltyPoints > 0 && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-(--muted)">
                    Redeem pts (₹0.50/pt, max {selectedCustomer.loyaltyPoints}):
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={selectedCustomer.loyaltyPoints}
                    value={redeemPoints}
                    onChange={(e) =>
                      setRedeemPoints(
                        Math.min(selectedCustomer.loyaltyPoints, Math.max(0, Number(e.target.value) || 0)),
                      )
                    }
                    className="w-24 rounded-lg border border-(--border) bg-(--bg) px-2 py-1 text-right tabular-nums"
                  />
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Promo / Coupon code"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                className="flex-1 rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-xs uppercase"
              />
              <button
                type="button"
                disabled={!couponInput.trim() || applyCouponMut.isPending}
                onClick={() => applyCouponMut.mutate()}
                className="rounded-xl border border-(--border) bg-(--sidebar) px-3 py-2 text-xs font-semibold hover:border-(--primary)"
              >
                Apply
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="disc-pct" className="mb-1 block text-xs font-medium text-(--muted)">
                  Discount (%)
                </label>
                <input
                  id="disc-pct"
                  type="number"
                  min={0}
                  max={100}
                  value={discountPct}
                  onChange={(e) => setDiscountPct(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="tip-amt" className="mb-1 block text-xs font-medium text-(--muted)">
                  Tip
                </label>
                <input
                  id="tip-amt"
                  type="number"
                  min={0}
                  value={tip}
                  onChange={(e) => setTip(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1 rounded-xl border border-(--border) bg-(--bg) p-3 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatMoney(settleBillPreview.subtotal)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span className="tabular-nums">-{formatMoney(settleBillPreview.discountAmount)}</span>
              </div>
              <div className="flex justify-between text-(--muted)">
                <span>GST (included)</span>
                <span className="tabular-nums">{formatMoney(settleBillPreview.taxAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-(--border) pt-2 text-base font-semibold">
                <span>Amount Due</span>
                <span className="tabular-nums">{formatMoney(settleBillPreview.totalDue)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={splitPay}
                  onChange={(e) => setSplitPay(e.target.checked)}
                />
                Split Payment (Cash + UPI)
              </label>
            </div>

            {splitPay ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-(--muted)">Cash Part</label>
                  <input
                    type="number"
                    min={0}
                    max={settleBillPreview.totalDue}
                    value={splitCashAmt}
                    onChange={(e) => setSplitCashAmt(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-(--muted)">UPI Remainder</label>
                  <div className="rounded-xl border border-(--border) bg-(--sidebar) px-3 py-2 text-sm font-semibold tabular-nums">
                    {formatMoney(Math.max(0, settleBillPreview.totalDue - (Number(splitCashAmt) || 0)))}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-4 gap-2">
                  {(['UPI', 'CARD', 'CASH', 'GIFT_CARD'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPayMethod(m)}
                      className={`rounded-xl border py-2 text-[11px] font-semibold ${
                        payMethod === m
                          ? 'border-(--primary) bg-(--primary) text-(--primary-fg)'
                          : 'border-(--border) bg-(--bg)'
                      }`}
                    >
                      {m === 'GIFT_CARD' ? 'GIFT CARD' : m}
                    </button>
                  ))}
                </div>

                {payMethod === 'GIFT_CARD' && (
                  <div>
                    <label htmlFor="gc-code" className="mb-1 block text-xs font-medium text-(--muted)">
                      Gift Card Code
                    </label>
                    <input
                      id="gc-code"
                      type="text"
                      placeholder="e.g. GW-GIFT500"
                      value={giftCardCode}
                      onChange={(e) => setGiftCardCode(e.target.value.toUpperCase())}
                      className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 font-mono text-sm uppercase"
                    />
                  </div>
                )}

                {payMethod === 'CASH' && (
                  <div>
                    <label htmlFor="cash-tendered" className="mb-1 block text-xs font-medium text-(--muted)">
                      Cash Tendered
                    </label>
                    <input
                      id="cash-tendered"
                      type="number"
                      min={settleBillPreview.totalDue}
                      placeholder={String(settleBillPreview.totalDue)}
                      value={tendered}
                      onChange={(e) => setTendered(e.target.value)}
                      className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                )}
              </>
            )}

            <button
              type="button"
              disabled={checkoutMut.isPending}
              onClick={() => checkoutMut.mutate()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-(--primary) py-2.5 text-sm font-semibold text-(--primary-fg)"
            >
              <Check className="h-4 w-4" />
              {checkoutMut.isPending ? 'Processing...' : 'Complete Payment'}
            </button>

            <div className="flex flex-wrap items-center gap-2 border-t border-(--border) pt-3">
              {settleOrder.items.length > 1 && (
                <button
                  type="button"
                  onClick={() => splitFirstMut.mutate()}
                  className="rounded-lg border border-(--border) px-2.5 py-1.5 text-xs font-medium hover:bg-(--sidebar)"
                >
                  Split 1st Item
                </button>
              )}
              <select
                value={transferTableId}
                onChange={(e) => setTransferTableId(e.target.value)}
                className="rounded-lg border border-(--border) bg-(--bg) px-2 py-1.5 text-xs"
              >
                <option value="">Transfer table...</option>
                {allTables
                  .filter((t) => t.status === 'AVAILABLE')
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
              {transferTableId && (
                <button
                  type="button"
                  onClick={() => transferMut.mutate()}
                  className="rounded-lg bg-stone-800 px-2.5 py-1.5 text-xs font-semibold text-white"
                >
                  Move
                </button>
              )}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Receipt Print Modal */}
      <ModalDialog
        open={Boolean(receiptOrderId)}
        onClose={() => setReceiptOrderId(null)}
        title="Growwvia Café Receipt"
      >
        <div className="space-y-4">
          {receiptData ? (
            <GrowwviaReceipt data={receiptData} />
          ) : (
            <p className="text-center text-xs text-(--muted)">Loading receipt...</p>
          )}
          <div className="no-print flex justify-center gap-3">
            <button
              type="button"
              disabled={!receiptData}
              onClick={() => window.print()}
              className="flex items-center gap-2 rounded-xl bg-(--primary) px-4 py-2 text-sm font-semibold text-(--primary-fg) disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              Print Receipt
            </button>
            <button
              type="button"
              onClick={() => setReceiptOrderId(null)}
              className="rounded-xl border border-(--border) px-4 py-2 text-sm font-medium"
            >
              Done
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Cash Drawer Shift Modal */}
      <ModalDialog
        open={drawerOpenModal}
        onClose={() => setDrawerOpenModal(false)}
        title={cashShift ? 'Close Cash Shift & Reconcile' : 'Open Cash Drawer Shift'}
      >
        {!cashShift ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              openShiftMut.mutate();
            }}
            className="space-y-4"
          >
            <div>
              <label className="mb-1 block text-xs font-medium text-(--muted)">
                Opening Float (Cash in Drawer)
              </label>
              <input
                type="number"
                required
                min={0}
                value={openingFloat}
                onChange={(e) => setOpeningFloat(e.target.value)}
                className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={openShiftMut.isPending}
              className="w-full rounded-xl bg-(--primary) py-2.5 text-sm font-semibold text-(--primary-fg)"
            >
              Open Cash Shift
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              closeShiftMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5 rounded-xl border border-(--border) bg-(--bg) p-3 text-xs">
              <div className="flex justify-between">
                <span>Opening Float</span>
                <span className="tabular-nums">{formatMoney(cashShift.openingFloat)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Cash Sales</span>
                <span className="tabular-nums">+{formatMoney(cashShift.cashSales)}</span>
              </div>
              <div className="flex justify-between text-rose-700">
                <span>Refunds</span>
                <span className="tabular-nums">-{formatMoney(cashShift.refunds)}</span>
              </div>
              <div className="flex justify-between border-t border-(--border) pt-2 text-sm font-semibold">
                <span>Expected Cash</span>
                <span className="tabular-nums">{formatMoney(cashShift.expectedCash)}</span>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-(--muted)">
                Counted Cash in Drawer
              </label>
              <input
                type="number"
                required
                min={0}
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                placeholder={String(cashShift.expectedCash)}
                className="w-full rounded-xl border border-(--border) bg-(--bg) px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={closeShiftMut.isPending}
              className="w-full rounded-xl bg-(--primary) py-2.5 text-sm font-semibold text-(--primary-fg)"
            >
              Close & Reconcile Shift
            </button>
          </form>
        )}
      </ModalDialog>
    </div>

    {receiptData && (
      <div id="growwvia-print-sheet" className="hidden print:block">
        <GrowwviaReceipt data={receiptData} />
      </div>
    )}
    </>
  );
}
