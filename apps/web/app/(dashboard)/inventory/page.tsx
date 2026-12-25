'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowUpDown } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { ModalDialog } from '@/components/modal-dialog';

interface Ingredient {
  id: string;
  name: string;
  unit: string;
  currentStock: number;
  minStock: number;
  costPerUnit: number;
}

interface Movement {
  id: string;
  type: string;
  delta: number;
  reason: string | null;
  createdAt: string;
  ingredient: { name: string; unit: string };
}

export default function InventoryPage() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<Ingredient | null>(null);
  const [adjType, setAdjType] = useState<'RESTOCK' | 'WASTE'>('RESTOCK');
  const [qty, setQty] = useState('10');
  const [reason, setReason] = useState('');
  const [tab, setTab] = useState<'stock' | 'po'>('stock');
  const [supModal, setSupModal] = useState(false);
  const [poModal, setPoModal] = useState(false);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [poSupId, setPoSupId] = useState('');
  const [poIngId, setPoIngId] = useState('');
  const [poQty, setPoQty] = useState('1000');
  const [poCost, setPoCost] = useState('1.5');

  const { data: suppliers } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => apiFetch<Array<{ id: string; name: string; phone?: string }>>('/v1/procurement/suppliers'),
  });
  const { data: pos } = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: () =>
      apiFetch<Array<{ id: string; poNumber: string; status: string; totalCost: number; supplier: { name: string } }>>(
        '/v1/procurement/purchase-orders',
      ),
  });

  const addSupMut = useMutation({
    mutationFn: () =>
      apiFetch('/v1/procurement/suppliers', {
        method: 'POST',
        body: JSON.stringify({ name: supName, phone: supPhone || undefined }),
      }),
    onSuccess: () => {
      toast.success('Supplier added');
      setSupModal(false);
      setSupName('');
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
  });

  const addPoMut = useMutation({
    mutationFn: () =>
      apiFetch('/v1/procurement/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: poSupId || suppliers?.[0]?.id,
          items: [
            {
              ingredientId: poIngId || ingredients?.[0]?.id,
              quantity: Number(poQty) || 1,
              unitCost: Number(poCost) || 1,
            },
          ],
        }),
      }),
    onSuccess: () => {
      toast.success('Purchase Order created');
      setPoModal(false);
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });

  const receivePoMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/v1/procurement/purchase-orders/${id}/receive`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Goods received & stock updated');
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['inventory-movements'] });
    },
  });

  const { data: ingredients } = useQuery({
    queryKey: ['inventory'],
    queryFn: () => apiFetch<Ingredient[]>('/v1/inventory/ingredients'),
  });

  const { data: movements } = useQuery({
    queryKey: ['inventory-movements'],
    queryFn: () => apiFetch<Movement[]>('/v1/inventory/movements'),
  });

  const adjustMut = useMutation({
    mutationFn: () =>
      apiFetch('/v1/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          ingredientId: selected?.id,
          type: adjType,
          quantity: Number(qty),
          reason: reason || undefined,
        }),
      }),
    onSuccess: () => {
      toast.success('Stock updated');
      setSelected(null);
      setReason('');
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['inventory-movements'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Adjustment failed'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Inventory, Suppliers & POs</h1>
          <p className="text-xs text-[var(--muted)]">
            Recipe ingredients auto-deduct on checkout; receive Purchase Orders or log waste here
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`rounded-full border px-4 py-1.5 text-xs font-semibold ${
              tab === 'stock'
                ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                : 'border-[var(--border)] bg-[var(--card)]'
            }`}
          >
            Stock & Ledger
          </button>
          <button
            type="button"
            onClick={() => setTab('po')}
            className={`rounded-full border px-4 py-1.5 text-xs font-semibold ${
              tab === 'po'
                ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                : 'border-[var(--border)] bg-[var(--card)]'
            }`}
          >
            Suppliers & POs
          </button>
        </div>
      </div>

      {tab === 'po' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSupModal(true)}
              className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold"
            >
              + Add Supplier
            </button>
            <button
              type="button"
              onClick={() => setPoModal(true)}
              className="rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-fg)]"
            >
              + Create Purchase Order
            </button>
          </div>
          <div className="space-y-2">
            {(pos ?? []).map((po) => (
              <div key={po.id} className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">
                <div>
                  <div className="font-semibold">{po.poNumber} · {po.supplier.name}</div>
                  <div className="text-xs text-[var(--muted)]">Status: {po.status} · Total: {po.totalCost}</div>
                </div>
                {po.status !== 'RECEIVED' && (
                  <button
                    type="button"
                    onClick={() => receivePoMut.mutate(po.id)}
                    className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Receive GRN
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'stock' && (
      <>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="inv-table-caption"
        className="gw-table-wrap rounded-2xl border border-[var(--border)] bg-[var(--card)]"
      >
        <table className="gw-table gw-table-responsive w-full text-left text-sm">
          <caption id="inv-table-caption" className="sr-only">
            Ingredient Stock Levels
          </caption>
          <thead>
            <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--muted)]">
              <th className="px-4 py-3">Ingredient</th>
              <th className="px-4 py-3">Current Stock</th>
              <th className="px-4 py-3">Min Threshold</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {(ingredients ?? []).map((ing) => {
              const low = ing.currentStock <= ing.minStock;
              return (
                <tr key={ing.id} className="hover:bg-[var(--bg)]">
                  <th scope="row" className="px-4 py-3 font-medium">
                    {ing.name}
                  </th>
                  <td data-label="Current Stock" className="px-4 py-3 font-semibold tabular-nums">
                    {ing.currentStock} {ing.unit}
                  </td>
                  <td data-label="Min Threshold" className="px-4 py-3 tabular-nums text-[var(--muted)]">
                    {ing.minStock} {ing.unit}
                  </td>
                  <td data-label="Status" className="px-4 py-3">
                    {low ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                        <AlertTriangle className="h-3 w-3" /> Low Stock
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        Healthy
                      </span>
                    )}
                  </td>
                  <td data-label="Action" className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setSelected(ing)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--sidebar)]"
                    >
                      <ArrowUpDown className="h-3 w-3" />
                      Adjust
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Recent Stock Movements</h2>
        <div className="space-y-2 text-xs">
          {(movements ?? []).slice(0, 8).map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between border-b border-[var(--border)] pb-2 last:border-0 last:pb-0"
            >
              <div>
                <span className="font-medium">{m.ingredient.name}</span>{' '}
                <span className="text-[var(--muted)]">· {m.reason ?? m.type}</span>
              </div>
              <span
                className={`font-semibold tabular-nums ${
                  m.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {m.delta >= 0 ? `+${m.delta}` : m.delta} {m.ingredient.unit}
              </span>
            </div>
          ))}
        </div>
      </section>
      </>
      )}

      <ModalDialog open={supModal} onClose={() => setSupModal(false)} title="Add Supplier">
        <form onSubmit={(e) => { e.preventDefault(); addSupMut.mutate(); }} className="space-y-3">
          <input required placeholder="Supplier Name" value={supName} onChange={(e) => setSupName(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
          <input placeholder="Phone" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
          <button type="submit" className="w-full rounded-xl bg-[var(--primary)] py-2 text-sm font-semibold text-[var(--primary-fg)]">Save Supplier</button>
        </form>
      </ModalDialog>

      <ModalDialog open={poModal} onClose={() => setPoModal(false)} title="Create Purchase Order">
        <form onSubmit={(e) => { e.preventDefault(); addPoMut.mutate(); }} className="space-y-3">
          <select value={poSupId || suppliers?.[0]?.id || ''} onChange={(e) => setPoSupId(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm">
            {(suppliers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={poIngId || ingredients?.[0]?.id || ''} onChange={(e) => setPoIngId(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm">
            {(ingredients ?? []).map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input type="number" min={1} value={poQty} onChange={(e) => setPoQty(e.target.value)} placeholder="Qty" className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
            <input type="number" min={0.1} step="any" value={poCost} onChange={(e) => setPoCost(e.target.value)} placeholder="Unit Cost" className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="w-full rounded-xl bg-[var(--primary)] py-2 text-sm font-semibold text-[var(--primary-fg)]">Create PO</button>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Adjust ${selected.name}` : 'Adjust Stock'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjustMut.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-2">
            {(['RESTOCK', 'WASTE'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setAdjType(t)}
                className={`rounded-xl border py-2 text-xs font-semibold ${
                  adjType === t
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                    : 'border-[var(--border)] bg-[var(--bg)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="adj-qty" className="mb-1 block text-xs font-medium text-[var(--muted)]">
              Quantity ({selected?.unit})
            </label>
            <input
              id="adj-qty"
              type="number"
              required
              min={0.1}
              step="any"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="adj-reason" className="mb-1 block text-xs font-medium text-[var(--muted)]">
              Reason / Supplier Note
            </label>
            <input
              id="adj-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Morning delivery"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={adjustMut.isPending}
            className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]"
          >
            {adjustMut.isPending ? 'Updating...' : 'Apply Adjustment'}
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
