'use client';

import { Flame, Plus } from 'lucide-react';
import { formatMoney } from '@/lib/api';

export interface ComboItem {
  id: string;
  name: string;
  description?: string;
  comboSummary?: string | null;
  price: number;
  isVeg: boolean;
}

interface FeaturedCombosStripProps {
  combos: ComboItem[];
  currency?: string;
  onAddCombo: (combo: ComboItem) => void;
}

export function FeaturedCombosStrip({ combos, currency = 'INR', onAddCombo }: FeaturedCombosStripProps) {
  if (combos.length === 0) return null;

  return (
    <section
      aria-label="Featured Combos and Deals"
      className="mb-4 rounded-2xl border border-(--border) bg-(--sidebar) p-3.5 text-(--fg)"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-(--primary) px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-(--primary-fg)">
            <Flame className="h-3 w-3" /> Combos & Deals
          </span>
          <span className="text-xs font-medium text-(--muted)">1-Tap Meal Bundles</span>
        </div>
      </div>

      <div className="gw-hide-scrollbar flex gap-2.5 overflow-x-auto pb-0.5">
        {combos.map((combo) => (
          <div
            key={combo.id}
            className="flex min-w-[235px] flex-1 items-center justify-between gap-3 rounded-xl border border-(--border) bg-(--card) p-3 shadow-2xs"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-(--sidebar) px-1.5 py-0.5 text-[9px] font-bold uppercase text-(--primary)">
                  Combo
                </span>
                <span className="truncate text-xs font-bold">{combo.name}</span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-(--muted)">
                {combo.comboSummary || combo.description}
              </p>
              <div className="mt-1 text-sm font-bold text-(--primary) tabular-nums">
                {formatMoney(combo.price, currency)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onAddCombo(combo)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-(--primary) px-3 py-2 text-xs font-bold text-(--primary-fg) shadow-2xs transition-transform hover:opacity-95 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              Meal
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
