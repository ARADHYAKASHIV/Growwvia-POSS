'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Minus, Monitor, Plus, Printer, Search, ShoppingBag, Trash2, Vault } from 'lucide-react';
import { toast } from 'sonner';
import { computeBill, round2 } from '@growwvia/types';
import { apiFetch, formatMoney } from '@/lib/api';
import { ModalDialog } from '@/components/modal-dialog';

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
  const [cart, setCart] = useState<CartLine[]>([]);
  const [modItem, setModItem] = useState<MenuItem | null>(null);
  const [chosenMods, setChosenMods] = useState<Record<string, string[]>>({});
  const [kitchenNote, setKitchenNote] = useState('');

  // Checkout / settle state
  const [settleOrder, setSettleOrder] = useState<OpenOrder | null>(null);
  const [discountPct, setDiscountPct] = useState(0);
  const [tip, setTip] = useState(0);
  const [payMethod, setPayMethod] = useState<'CASH' | 'CARD' | 'UPI'>('UPI');
  const [tendered, setTendered] = useState('');
  const [receiptOrderId, setReceiptOrderId] = useState<string | null>(null);
  const [transferTableId, setTransferTableId] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [discountFlat, setDiscountFlat] = useState(0);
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
    queryFn: () =>
      apiFetch<{
        orderNumber: string;
        createdAt: string;
        subtotal: number;
        discountAmount: number;
        taxAmount: number;
        tipAmount: number;
        totalAmount: number;
        branch: { name: string; address?: string; phone?: string; gstin?: string; currency: string };
        table?: { name: string } | null;
        items: Array<{ id: string; name: string; quantity: number; unitPrice: number; modifiers: Array<{ name: string }> }>;
        payments: Array<{ id: string; method: string; amount: number; changeGiven?: number | null }>;
      }>(`/v1/orders/${receiptOrderId}/receipt`),
    enabled: Boolean(receiptOrderId),
  });

  const { data: paidOrders } = useQuery({
    queryKey: ['orders', 'PAID'],
    queryFn: () => apiFetch<OpenOrder[]>('/v1/orders?status=PAID'),
  });

  const applyCouponMut = useMutation({
    mutationFn: () =>
      apiFetch<{ code: string; type: 'PERCENT' | 'FIXED'; value: number }>(
        `/v1/coupons/validate?code=${encodeURIComponent(couponInput)}&subtotal=${settleBillPreview?.subtotal ?? 0}`,
      ),
    onSuccess: (c) => {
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
    mutationFn: () =>
      apiFetch<OpenOrder>('/v1/orders', {
        method: 'POST',
        body: JSON.stringify({
          type: orderType,
          tableId: orderType === 'DINE_IN' ? tableId : undefined,
          items: cart.map((c) => ({
            menuItemId: c.menuItem.id,
            quantity: c.quantity,
            kitchenNote: c.kitchenNote || undefined,
            modifierIds: c.modifiers.map((m) => m.id),
          })),
        }),
      }),
    onSuccess: (order) => {
      toast.success(`Order ${order.orderNumber} sent to kitchen`);
      setCart([]);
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
    return computeBill({
      lines: settleOrder.items.map((i) => ({
        unitPrice: i.unitPrice,
        quantity: i.quantity,
        taxRatePercent: i.taxRatePercent,
      })),
      discountPercent: discountPct,
      discountFlat,
      tip,
    });
  }, [settleOrder, discountPct, discountFlat, tip]);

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
            },
          ];

      return apiFetch<{ order: OpenOrder; changeDue: number }>(`/v1/orders/${settleOrder.id}/checkout`, {
        method: 'POST',
        body: JSON.stringify({
          discountPercent: discountPct,
          discountFlat,
          tip,
          payments,
        }),
      });
    },
    onSuccess: (res) => {
      if (!res) return;
      toast.success(
        res.changeDue > 0
          ? `Paid! Change due: ${formatMoney(res.changeDue)}`
          : `Order ${res.order.orderNumber} settled`,
      );
      setReceiptOrderId(res.order.id);
      setSettleOrder(null);
      setTendered('');
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['tables'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Checkout failed'),
  });

  return (
    <div className="no-print grid grid-cols-1 gap-5 lg:grid-cols-[1fr_390px]">
      {/* Left: Menu */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">POS Terminal</h1>
            <p className="text-xs text-[var(--muted)]">
              Shortcuts: <kbd className="rounded bg-[var(--sidebar)] px-1">/</kbd> search ·{' '}
              <kbd className="rounded bg-[var(--sidebar)] px-1">F1</kbd> Dine-In ·{' '}
              <kbd className="rounded bg-[var(--sidebar)] px-1">F2</kbd> Takeaway
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpenModal(true)}
              className="flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-semibold hover:border-[var(--primary)]"
            >
              <Vault className="h-3.5 w-3.5" />
              {cashShift ? 'Cash Shift Open' : 'Open Drawer'}
            </button>
            <Link
              href="/display"
              target="_blank"
              className="flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-semibold hover:border-[var(--primary)]"
            >
              <Monitor className="h-3.5 w-3.5" />
              Guest Display
            </Link>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--muted)]" />
              <input
                ref={searchRef}
                type="search"
                placeholder="Search coffee, brunch..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] py-2 pl-9 pr-3 text-sm outline-none focus:border-[var(--primary)]"
              />
            </div>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCat('ALL')}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
              selectedCat === 'ALL'
                ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--sidebar)]'
            }`}
          >
            All Items
          </button>
          {(menuData?.categories ?? []).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCat(cat.id)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                selectedCat === cat.id
                  ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                  : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--sidebar)]'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Menu Grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {visibleItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleItemClick(item)}
              className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 text-left transition hover:border-[var(--primary)] active:scale-[0.99]"
            >
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span
                    className={`inline-block h-2.5 w-2.5 rounded-full ${
                      item.isVeg ? 'bg-emerald-600' : 'bg-rose-600'
                    }`}
                    title={item.isVeg ? 'Veg' : 'Non-Veg'}
                  />
                  <span className="text-[11px] text-[var(--muted)]">{item.kitchenStation}</span>
                </div>
                <div className="font-medium leading-snug">{item.name}</div>
                {item.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">{item.description}</p>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <span className="font-semibold tabular-nums">{formatMoney(item.price)}</span>
                {item.modifierGroups.length > 0 && (
                  <span className="rounded-md bg-[var(--sidebar)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                    Customize
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Open Bills Strip */}
        {(openOrders?.length ?? 0) > 0 && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <h2 className="mb-2.5 text-sm font-semibold">Open Bills ({openOrders?.length})</h2>
            <div className="flex flex-wrap gap-2">
              {openOrders?.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    setSettleOrder(o);
                    setDiscountPct(0);
                    setTip(0);
                  }}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs hover:border-[var(--primary)]"
                >
                  <span className="font-semibold">{o.table?.name ?? 'Takeaway'}</span>
                  <span className="text-[var(--muted)]">{o.orderNumber}</span>
                  <span className="font-semibold tabular-nums text-[var(--primary)]">
                    {formatMoney(o.totalAmount)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        {/* Recent Paid Bills */}
        {(paidOrders?.length ?? 0) > 0 && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <h2 className="mb-2.5 text-sm font-semibold">Recent Paid Bills</h2>
            <div className="flex flex-wrap gap-2">
              {paidOrders?.slice(0, 6).map((o) => (
                <div
                  key={o.id}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs"
                >
                  <span className="font-semibold">{o.orderNumber}</span>
                  <span className="tabular-nums text-[var(--muted)]">{formatMoney(o.totalAmount)}</span>
                  <button
                    type="button"
                    onClick={() => setReceiptOrderId(o.id)}
                    className="rounded-md bg-[var(--sidebar)] px-2 py-0.5 font-medium hover:text-[var(--primary)]"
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
      <aside className="flex h-fit flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 lg:sticky lg:top-6">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <ShoppingBag className="h-4 w-4 text-[var(--primary)]" />
            <span>Current Order</span>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs text-[var(--muted)] hover:text-rose-600"
            >
              Clear
            </button>
          )}
        </div>

        <div className="mb-3 grid grid-cols-2 rounded-xl bg-[var(--sidebar)] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setOrderType('DINE_IN')}
            className={`rounded-lg py-1.5 ${orderType === 'DINE_IN' ? 'bg-[var(--card)] shadow-xs' : 'text-[var(--muted)]'}`}
          >
            Dine-In
          </button>
          <button
            type="button"
            onClick={() => setOrderType('TAKEAWAY')}
            className={`rounded-lg py-1.5 ${orderType === 'TAKEAWAY' ? 'bg-[var(--card)] shadow-xs' : 'text-[var(--muted)]'}`}
          >
            Takeaway
          </button>
        </div>

        {orderType === 'DINE_IN' && (
          <select
            aria-label="Select table"
            value={tableId}
            onChange={(e) => setTableId(e.target.value)}
            className="mb-3 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="">Choose a table...</option>
            {allTables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.status})
              </option>
            ))}
          </select>
        )}

        <div className="max-h-72 space-y-2.5 overflow-y-auto py-1">
          {cart.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--muted)]">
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
                  className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{line.menuItem.name}</div>
                    {line.modifiers.length > 0 && (
                      <div className="text-xs text-[var(--muted)]">
                        {line.modifiers.map((m) => m.name).join(', ')}
                      </div>
                    )}
                    {line.kitchenNote && (
                      <div className="text-xs italic text-[var(--primary)]">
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
                      className="rounded-lg border border-[var(--border)] p-1 hover:bg-[var(--card)]"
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
                      className="rounded-lg border border-[var(--border)] p-1 hover:bg-[var(--card)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="mt-4 space-y-1.5 border-t border-[var(--border)] pt-3 text-xs">
          <div className="flex justify-between text-[var(--muted)]">
            <span>Subtotal (incl. GST)</span>
            <span className="tabular-nums">{formatMoney(cartBill.subtotal)}</span>
          </div>
          <div className="flex justify-between text-[var(--muted)]">
            <span>GST included</span>
            <span className="tabular-nums">{formatMoney(cartBill.taxAmount)}</span>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatMoney(cartBill.totalDue)}</span>
          </div>
        </div>

        <button
          type="button"
          disabled={
            cart.length === 0 ||
            (orderType === 'DINE_IN' && !tableId) ||
            createOrderMut.isPending
          }
          onClick={() => createOrderMut.mutate()}
          className="mt-4 w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)] hover:opacity-95 disabled:opacity-50"
        >
          {createOrderMut.isPending
            ? 'Sending...'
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
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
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
                              ? 'border-[var(--primary)] bg-[var(--sidebar)]'
                              : 'border-[var(--border)] bg-[var(--bg)]'
                          }`}
                        >
                          <span>{m.name}</span>
                          <span className="tabular-nums text-[var(--muted)]">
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
              <label htmlFor="kitchen-note" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                Kitchen Note (optional)
              </label>
              <input
                id="kitchen-note"
                value={kitchenNote}
                onChange={(e) => setKitchenNote(e.target.value)}
                placeholder="e.g. extra hot, less ice"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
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
              className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]"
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
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Promo / Coupon code"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs uppercase"
              />
              <button
                type="button"
                disabled={!couponInput.trim() || applyCouponMut.isPending}
                onClick={() => applyCouponMut.mutate()}
                className="rounded-xl border border-[var(--border)] bg-[var(--sidebar)] px-3 py-2 text-xs font-semibold hover:border-[var(--primary)]"
              >
                Apply
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="disc-pct" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                  Discount (%)
                </label>
                <input
                  id="disc-pct"
                  type="number"
                  min={0}
                  max={100}
                  value={discountPct}
                  onChange={(e) => setDiscountPct(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="tip-amt" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                  Tip
                </label>
                <input
                  id="tip-amt"
                  type="number"
                  min={0}
                  value={tip}
                  onChange={(e) => setTip(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatMoney(settleBillPreview.subtotal)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span className="tabular-nums">-{formatMoney(settleBillPreview.discountAmount)}</span>
              </div>
              <div className="flex justify-between text-[var(--muted)]">
                <span>GST (included)</span>
                <span className="tabular-nums">{formatMoney(settleBillPreview.taxAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--border)] pt-2 text-base font-semibold">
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
                  <label className="mb-1 block text-xs text-[var(--muted)]">Cash Part</label>
                  <input
                    type="number"
                    min={0}
                    max={settleBillPreview.totalDue}
                    value={splitCashAmt}
                    onChange={(e) => setSplitCashAmt(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--muted)]">UPI Remainder</label>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--sidebar)] px-3 py-2 text-sm font-semibold tabular-nums">
                    {formatMoney(Math.max(0, settleBillPreview.totalDue - (Number(splitCashAmt) || 0)))}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {(['UPI', 'CARD', 'CASH'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPayMethod(m)}
                      className={`rounded-xl border py-2 text-xs font-semibold ${
                        payMethod === m
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                          : 'border-[var(--border)] bg-[var(--bg)]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                {payMethod === 'CASH' && (
                  <div>
                    <label htmlFor="cash-tendered" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                      Cash Tendered
                    </label>
                    <input
                      id="cash-tendered"
                      type="number"
                      min={settleBillPreview.totalDue}
                      placeholder={String(settleBillPreview.totalDue)}
                      value={tendered}
                      onChange={(e) => setTendered(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                )}
              </>
            )}

            <button
              type="button"
              disabled={checkoutMut.isPending}
              onClick={() => checkoutMut.mutate()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]"
            >
              <Check className="h-4 w-4" />
              {checkoutMut.isPending ? 'Processing...' : 'Complete Payment'}
            </button>

            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
              {settleOrder.items.length > 1 && (
                <button
                  type="button"
                  onClick={() => splitFirstMut.mutate()}
                  className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--sidebar)]"
                >
                  Split 1st Item
                </button>
              )}
              <select
                value={transferTableId}
                onChange={(e) => setTransferTableId(e.target.value)}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs"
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
            <div className="mx-auto max-w-xs rounded-xl border border-[var(--border)] bg-white p-4 font-mono text-xs text-stone-900">
              <div className="text-center">
                <div className="text-sm font-bold">{receiptData.branch.name}</div>
                {receiptData.branch.address && <div className="text-[11px] text-stone-600">{receiptData.branch.address}</div>}
                {receiptData.branch.gstin && <div className="text-[11px] text-stone-600">GSTIN: {receiptData.branch.gstin}</div>}
              </div>
              <div className="my-2 border-y border-dashed border-stone-300 py-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span>Bill: {receiptData.orderNumber}</span>
                  <span>{receiptData.table?.name ?? 'Takeaway'}</span>
                </div>
                <div className="text-stone-500">{new Date(receiptData.createdAt).toLocaleString()}</div>
              </div>
              <div className="space-y-1">
                {receiptData.items.map((it) => (
                  <div key={it.id} className="flex justify-between">
                    <span>
                      {it.quantity}× {it.name}
                      {it.modifiers.length > 0 ? ` (${it.modifiers.map((m) => m.name).join(', ')})` : ''}
                    </span>
                    <span className="tabular-nums">{formatMoney(it.unitPrice * it.quantity)}</span>
                  </div>
                ))}
              </div>
              <div className="my-2 space-y-0.5 border-t border-dashed border-stone-300 pt-2">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatMoney(receiptData.subtotal)}</span>
                </div>
                {receiptData.discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span className="tabular-nums">-{formatMoney(receiptData.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-stone-600">
                  <span>GST Included</span>
                  <span className="tabular-nums">{formatMoney(receiptData.taxAmount)}</span>
                </div>
                {receiptData.tipAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Tip</span>
                    <span className="tabular-nums">{formatMoney(receiptData.tipAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-stone-300 pt-1 text-sm font-bold">
                  <span>TOTAL</span>
                  <span className="tabular-nums">{formatMoney(receiptData.totalAmount)}</span>
                </div>
              </div>
              <div className="mt-3 text-center text-[11px] text-stone-500">
                Thank you for visiting Growwvia Café!
              </div>
            </div>
          ) : (
            <p className="text-center text-xs text-[var(--muted)]">Loading receipt...</p>
          )}
          <div className="no-print flex justify-center gap-3">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-fg)]"
            >
              <Printer className="h-4 w-4" />
              Print Receipt
            </button>
            <button
              type="button"
              onClick={() => setReceiptOrderId(null)}
              className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-medium"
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
              <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                Opening Float (Cash in Drawer)
              </label>
              <input
                type="number"
                required
                min={0}
                value={openingFloat}
                onChange={(e) => setOpeningFloat(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={openShiftMut.isPending}
              className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]"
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
            <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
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
              <div className="flex justify-between border-t border-[var(--border)] pt-2 text-sm font-semibold">
                <span>Expected Cash</span>
                <span className="tabular-nums">{formatMoney(cashShift.expectedCash)}</span>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                Counted Cash in Drawer
              </label>
              <input
                type="number"
                required
                min={0}
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                placeholder={String(cashShift.expectedCash)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={closeShiftMut.isPending}
              className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]"
            >
              Close & Reconcile Shift
            </button>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
