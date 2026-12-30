'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, formatMoney } from '@/lib/api';
import { ModalDialog } from '@/components/modal-dialog';

interface RecipeLine {
  id?: string;
  ingredientId: string;
  quantity: number;
  ingredient?: { id: string; name: string; unit: string; costPerUnit: number };
}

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
  recipeItems?: RecipeLine[];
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
  const [recipeItem, setRecipeItem] = useState<MenuItem | null>(null);
  const [recipeDraft, setRecipeDraft] = useState<Array<{ ingredientId: string; quantity: number }>>([]);
  const [pickIngId, setPickIngId] = useState('');
  const [pickQty, setPickQty] = useState('10');

  const { data } = useQuery({
    queryKey: ['menu'],
    queryFn: () => apiFetch<{ categories: Category[] }>('/v1/menu'),
  });

  const { data: ingredients } = useQuery({
    queryKey: ['inventory'],
    queryFn: () =>
      apiFetch<Array<{ id: string; name: string; unit: string; costPerUnit: number }>>(
        '/v1/inventory/ingredients',
      ),
  });

  const saveRecipeMut = useMutation({
    mutationFn: () =>
      apiFetch(`/v1/menu/items/${recipeItem?.id}/recipe`, {
        method: 'PUT',
        body: JSON.stringify({ items: recipeDraft }),
      }),
    onSuccess: () => {
      toast.success('Recipe updated');
      setRecipeItem(null);
      qc.invalidateQueries({ queryKey: ['menu'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to save recipe'),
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
          <p className="text-xs text-(--muted)">Toggle item availability or add new café offerings</p>
        </div>
        <button
          type="button"
          onClick={() => setOpenAdd(true)}
          className="flex items-center gap-2 rounded-xl bg-(--primary) px-4 py-2 text-sm font-semibold text-(--primary-fg)"
        >
          <Plus className="h-4 w-4" />
          Add Menu Item
        </button>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="menu-table-caption"
        className="gw-table-wrap rounded-2xl border border-(--border) bg-(--card)"
      >
        <table className="gw-table gw-table-responsive w-full text-left text-sm">
          <caption id="menu-table-caption" className="sr-only">
            Growwvia Café Menu Items
          </caption>
          <thead>
            <tr className="border-b border-(--border) text-xs uppercase tracking-wide text-(--muted)">
              <th className="px-4 py-3">Item</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Station</th>
              <th className="px-4 py-3">Price</th>
              <th className="px-4 py-3">Food Cost / Margin</th>
              <th className="px-4 py-3">Availability</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-(--border)">
            {allItems.map((item) => (
              <tr key={item.id} className="hover:bg-(--sidebar)">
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
                <td data-label="Category" className="px-4 py-3 text-(--muted)">
                  {item.categoryName}
                </td>
                <td data-label="Station" className="px-4 py-3 text-(--muted)">
                  {item.kitchenStation}
                </td>
                <td data-label="Price" className="px-4 py-3 font-semibold tabular-nums">
                  {formatMoney(item.price)}
                </td>
                <td data-label="Food Cost" className="px-4 py-3 text-xs tabular-nums text-(--muted)">
                  <div className="flex items-center gap-2">
                    <span>
                      {item.foodCost && item.foodCost > 0
                        ? `${formatMoney(item.foodCost)} (${item.marginPercent}% margin)`
                        : '—'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRecipeItem(item);
                        setRecipeDraft(
                          (item.recipeItems ?? []).map((r) => ({
                            ingredientId: r.ingredientId,
                            quantity: r.quantity,
                          })),
                        );
                        setPickIngId(ingredients?.[0]?.id ?? '');
                      }}
                      className="rounded-md border border-(--border) px-2 py-0.5 text-[11px] font-medium hover:border-(--primary)"
                    >
                      Recipe
                    </button>
                  </div>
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
            <label htmlFor="item-name" className="mb-1 block text-xs font-medium text-(--muted)">
              Item Name
            </label>
            <input
              id="item-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="gw-input w-full rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="item-cat" className="mb-1 block text-xs font-medium text-(--muted)">
                Category
              </label>
              <select
                id="item-cat"
                value={categoryId || data?.categories[0]?.id || ''}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-sm"
              >
                {(data?.categories ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="item-price" className="mb-1 block text-xs font-medium text-(--muted)">
                Price (incl. GST)
              </label>
              <input
                id="item-price"
                type="number"
                required
                min={1}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="gw-input w-full rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="item-station" className="mb-1 block text-xs font-medium text-(--muted)">
                Kitchen Station
              </label>
              <select
                id="item-station"
                value={station}
                onChange={(e) => setStation(e.target.value)}
                className="w-full rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-sm"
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
              className="w-full rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-sm"
            />
          )}
          <button
            type="submit"
            disabled={createMut.isPending}
            className="w-full rounded-xl bg-(--primary) py-2.5 text-sm font-semibold text-(--primary-fg)"
          >
            {createMut.isPending ? 'Saving...' : 'Save Item'}
          </button>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(recipeItem)}
        onClose={() => setRecipeItem(null)}
        title={recipeItem ? `Recipe for ${recipeItem.name}` : 'Recipe'}
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {recipeDraft.length === 0 ? (
              <p className="text-xs text-(--muted)">No ingredients linked yet.</p>
            ) : (
              recipeDraft.map((line, idx) => {
                const ing = ingredients?.find((i) => i.id === line.ingredientId);
                return (
                  <div
                    key={`${line.ingredientId}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-xs"
                  >
                    <span>
                      {ing?.name ?? line.ingredientId} ·{' '}
                      <strong className="tabular-nums">
                        {line.quantity} {ing?.unit ?? ''}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRecipeDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove ingredient"
                      className="text-rose-600 hover:opacity-80"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex gap-2">
            <select
              value={pickIngId || ingredients?.[0]?.id || ''}
              onChange={(e) => setPickIngId(e.target.value)}
              className="flex-1 rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-xs"
            >
              {(ingredients ?? []).map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.unit})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0.1}
              step="any"
              value={pickQty}
              onChange={(e) => setPickQty(e.target.value)}
              className="w-20 rounded-xl border border-(--border) bg-(--card) px-2 py-2 text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={() => {
                const id = pickIngId || ingredients?.[0]?.id;
                const qty = Number(pickQty);
                if (!id || !(qty > 0)) return;
                setRecipeDraft((prev) => [...prev, { ingredientId: id, quantity: qty }]);
              }}
              className="rounded-xl border border-(--border) px-3 py-2 text-xs font-semibold"
            >
              Add
            </button>
          </div>

          <button
            type="button"
            disabled={saveRecipeMut.isPending}
            onClick={() => saveRecipeMut.mutate()}
            className="w-full rounded-xl bg-(--primary) py-2.5 text-sm font-semibold text-(--primary-fg)"
          >
            {saveRecipeMut.isPending ? 'Saving...' : 'Save Recipe'}
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
