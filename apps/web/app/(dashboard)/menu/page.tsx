'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, formatMoney } from '@/lib/api';
import { ModalDialog } from '@/components/modal-dialog';

interface MenuItem {
  id: string;
  name: string;
  price: number;
  kitchenStation: string;
  isVeg: boolean;
  isAvailable: boolean;
  isCombo?: boolean;
  comboSummary?: string;
  foodCost?: number;
  marginPercent?: number | null;
}
interface Category {
  id: string;
  name: string;
  items: MenuItem[];
}

export default function MenuPage() {
  const qc = useQueryClient();
  const [openAdd, setOpenAdd] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('250');
  const [categoryId, setCategoryId] = useState('');
  const [station, setStation] = useState('Espresso Bar');
  const [isVeg, setIsVeg] = useState(true);
  const [isCombo, setIsCombo] = useState(false);
  const [comboSummary, setComboSummary] = useState('');

  const { data } = useQuery({
    queryKey: ['menu'],
    queryFn: () => apiFetch<{ categories: Category[] }>('/v1/menu'),
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, isAvailable }: { id: string; isAvailable: boolean }) =>
      apiFetch(`/v1/menu/items/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['menu'] }),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/v1/menu/items', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: categoryId || data?.categories[0]?.id,
          name,
          price: Number(price),
          kitchenStation: station,
          isVeg,
          isCombo,
          comboSummary: isCombo ? comboSummary : undefined,
        }),
      }),
    onSuccess: () => {
      toast.success('Menu item added');
      setOpenAdd(false);
      setName('');
      setIsCombo(false);
      setComboSummary('');
      qc.invalidateQueries({ queryKey: ['menu'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to create item'),
  });

  const allItems = (data?.categories ?? []).flatMap((c) =>
    c.items.map((i) => ({ ...i, categoryName: c.name })),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Menu Management</h1>
          <p className="text-xs text-[var(--muted)]">Toggle item availability or add new café offerings</p>
        </div>
        <button
          type="button"
          onClick={() => setOpenAdd(true)}
          className="flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-fg)]"
        >
          <Plus className="h-4 w-4" />
          Add Menu Item
        </button>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="menu-table-caption"
        className="gw-table-wrap rounded-2xl border border-[var(--border)] bg-[var(--card)]"
      >
        <table className="gw-table gw-table-responsive w-full text-left text-sm">
          <caption id="menu-table-caption" className="sr-only">
            Growwvia Café Menu Items
          </caption>
          <thead>
            <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--muted)]">
              <th className="px-4 py-3">Item</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Station</th>
              <th className="px-4 py-3">Price</th>
              <th className="px-4 py-3">Food Cost / Margin</th>
              <th className="px-4 py-3">Availability</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {allItems.map((item) => (
              <tr key={item.id} className="hover:bg-[var(--bg)]">
                <th scope="row" className="px-4 py-3 font-medium">
                  <span className="inline-flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        item.isVeg ? 'bg-emerald-600' : 'bg-rose-600'
                      }`}
                    />
                    {item.name}
                    {item.isCombo && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        COMBO
                      </span>
                    )}
                  </span>
                </th>
                <td data-label="Category" className="px-4 py-3 text-[var(--muted)]">
                  {item.categoryName}
                </td>
                <td data-label="Station" className="px-4 py-3 text-[var(--muted)]">
                  {item.kitchenStation}
                </td>
                <td data-label="Price" className="px-4 py-3 font-semibold tabular-nums">
                  {formatMoney(item.price)}
                </td>
                <td data-label="Food Cost" className="px-4 py-3 text-xs tabular-nums text-[var(--muted)]">
                  {item.foodCost && item.foodCost > 0
                    ? `${formatMoney(item.foodCost)} (${item.marginPercent}% margin)`
                    : '—'}
                </td>
                <td data-label="Availability" className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() =>
                      toggleMut.mutate({ id: item.id, isAvailable: !item.isAvailable })
                    }
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      item.isAvailable
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-stone-200 text-stone-700'
                    }`}
                  >
                    {item.isAvailable ? 'Available' : 'Sold Out'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ModalDialog open={openAdd} onClose={() => setOpenAdd(false)} title="Add Menu Item">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="item-name" className="mb-1 block text-xs font-medium text-[var(--muted)]">
              Item Name
            </label>
            <input
              id="item-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="item-cat" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                Category
              </label>
              <select
                id="item-cat"
                value={categoryId || data?.categories[0]?.id || ''}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
              >
                {(data?.categories ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="item-price" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                Price (incl. GST)
              </label>
              <input
                id="item-price"
                type="number"
                required
                min={1}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="item-station" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                Kitchen Station
              </label>
              <select
                id="item-station"
                value={station}
                onChange={(e) => setStation(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
              >
                <option>Espresso Bar</option>
                <option>Hot Kitchen</option>
                <option>Bakery Counter</option>
              </select>
            </div>
            <label className="flex items-center gap-2 pt-6 text-sm">
              <input
                type="checkbox"
                checked={isVeg}
                onChange={(e) => setIsVeg(e.target.checked)}
              />
              Vegetarian
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isCombo}
              onChange={(e) => setIsCombo(e.target.checked)}
            />
            Combo Meal Bundle
          </label>
          {isCombo && (
            <input
              placeholder="Combo contents (e.g. Flat White + Croissant)"
              value={comboSummary}
              onChange={(e) => setComboSummary(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          )}
          <button
            type="submit"
            disabled={createMut.isPending}
            className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]"
          >
            {createMut.isPending ? 'Saving...' : 'Save Item'}
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
