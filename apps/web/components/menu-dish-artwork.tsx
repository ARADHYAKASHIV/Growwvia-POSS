'use client';

import { Coffee, Croissant, CupSoda, Sparkles, Utensils } from 'lucide-react';

interface MenuDishArtworkProps {
  name: string;
  categoryName: string;
  isVeg: boolean;
  prepMinutes?: number;
  badge?: string;
  badgeTone?: 'deal' | 'popular';
  customizable?: boolean;
  compact?: boolean;
}

type ThemePalette = {
  bg: string;
  accent: string;
  ink: string;
  kind: 'coffee' | 'iced' | 'pastry' | 'cake' | 'brunch' | 'combo';
};

export function getCategoryIcon(name: string) {
  const n = name.toLowerCase();
  if (n.includes('combo') || n.includes('deal')) return Sparkles;
  if (n.includes('cold') || n.includes('cooler') || n.includes('juice') || n.includes('iced')) return CupSoda;
  if (n.includes('bakery') || n.includes('pastry') || n.includes('dessert') || n.includes('cake')) return Croissant;
  if (n.includes('brunch') || n.includes('food') || n.includes('kitchen') || n.includes('snack')) return Utensils;
  return Coffee;
}

function resolveTheme(name: string, categoryName: string): ThemePalette {
  const n = `${categoryName} ${name}`.toLowerCase();
  if (n.includes('combo') || n.includes('breakfast')) {
    return { bg: 'from-rose-100 via-amber-100 to-orange-50', accent: '#E11D48', ink: '#881337', kind: 'combo' };
  }
  if (n.includes('cold') || n.includes('iced') || n.includes('fizz') || n.includes('matcha') || n.includes('tonic')) {
    return { bg: 'from-teal-100/85 via-emerald-50 to-amber-50', accent: '#0F766E', ink: '#134E4A', kind: 'iced' };
  }
  if (n.includes('cheesecake') || n.includes('tiramisu') || n.includes('cake')) {
    return { bg: 'from-rose-100/75 via-amber-50 to-orange-50', accent: '#9F1239', ink: '#881337', kind: 'cake' };
  }
  if (n.includes('croissant') || n.includes('bakery') || n.includes('pain')) {
    return { bg: 'from-amber-100/90 via-yellow-50 to-orange-50', accent: '#B45309', ink: '#78350F', kind: 'pastry' };
  }
  if (
    n.includes('brunch') ||
    n.includes('avocado') ||
    n.includes('brioche') ||
    n.includes('panini') ||
    n.includes('bagel') ||
    n.includes('burrata') ||
    n.includes('shakshuka')
  ) {
    return { bg: 'from-lime-100/80 via-emerald-50 to-amber-50', accent: '#3F6212', ink: '#365314', kind: 'brunch' };
  }
  return { bg: 'from-amber-100/85 via-stone-100 to-orange-50', accent: '#92400E', ink: '#451A03', kind: 'coffee' };
}

function DishSvg({
  kind,
  accent,
  ink,
  compact,
}: {
  kind: ThemePalette['kind'];
  accent: string;
  ink: string;
  compact?: boolean;
}) {
  const cls = compact ? 'h-12 w-16 drop-shadow-xs' : 'h-16 w-20 drop-shadow-xs';
  if (kind === 'iced') {
    return (
      <svg viewBox="0 0 96 72" className={cls} aria-hidden="true">
        <path d="M32 14h32l-4 46a4 4 0 0 1-4 4H40a4 4 0 0 1-4-4L32 14Z" fill="#FFFFFF" stroke={ink} strokeWidth="2.2" />
        <path d="M34 26h28l-2.5 31a2 2 0 0 1-2 2h-19a2 2 0 0 1-2-2L34 26Z" fill={accent} opacity="0.22" />
        <rect x="39" y="30" width="8" height="8" rx="1.5" fill="#FFFFFF" stroke={ink} strokeWidth="1.5" transform="rotate(-12 43 34)" />
        <rect x="50" y="36" width="8" height="8" rx="1.5" fill="#FFFFFF" stroke={ink} strokeWidth="1.5" transform="rotate(14 54 40)" />
        <path d="M54 8l-6 26" stroke={accent} strokeWidth="2.8" strokeLinecap="round" />
        <circle cx="62" cy="18" r="7" fill="#F59E0B" opacity="0.85" stroke={ink} strokeWidth="1.8" />
      </svg>
    );
  }
  if (kind === 'pastry') {
    return (
      <svg viewBox="0 0 96 72" className={cls} aria-hidden="true">
        <ellipse cx="48" cy="54" rx="30" ry="7" fill="#FFFFFF" stroke={ink} strokeWidth="2" />
        <path d="M22 44c4-14 14-22 26-22s22 8 26 22c-6 4-14 6-26 6s-20-2-26-6Z" fill="#F59E0B" opacity="0.85" stroke={ink} strokeWidth="2.2" />
        <path d="M36 25c2 7 2 17 0 24M48 22v28M60 25c-2 7-2 17 0 24" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'cake') {
    return (
      <svg viewBox="0 0 96 72" className={cls} aria-hidden="true">
        <ellipse cx="48" cy="56" rx="30" ry="6.5" fill="#FFFFFF" stroke={ink} strokeWidth="2" />
        <path d="M24 34l42-12 6 12v18H24V34Z" fill="#FDE68A" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M24 34h48v6H24v-6Z" fill={accent} opacity="0.75" />
        <circle cx="48" cy="21" r="4.5" fill="#E11D48" stroke={ink} strokeWidth="1.6" />
      </svg>
    );
  }
  if (kind === 'brunch') {
    return (
      <svg viewBox="0 0 96 72" className={cls} aria-hidden="true">
        <circle cx="48" cy="38" r="24" fill="#FFFFFF" stroke={ink} strokeWidth="2.2" />
        <circle cx="48" cy="38" r="18" fill="#ECFCCB" stroke={accent} strokeWidth="1.4" strokeDasharray="3 3" />
        <rect x="35" y="29" width="26" height="19" rx="5" fill="#D97706" opacity="0.75" stroke={ink} strokeWidth="1.8" />
        <circle cx="45" cy="37" r="5" fill="#84CC16" stroke={ink} strokeWidth="1.5" />
        <circle cx="53" cy="40" r="4" fill="#FACC15" stroke={ink} strokeWidth="1.5" />
      </svg>
    );
  }
  if (kind === 'combo') {
    return (
      <svg viewBox="0 0 96 72" className={cls} aria-hidden="true">
        <path d="M18 28h24v15a10 10 0 0 1-10 10h-4a10 10 0 0 1-10-10V28Z" fill="#FFFFFF" stroke={ink} strokeWidth="2.1" />
        <path d="M42 32h4a4.5 4.5 0 0 1 0 9h-4" fill="none" stroke={ink} strokeWidth="2.1" />
        <path d="M22 33h16" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
        <path d="M48 47c3-10 10-16 18-16s15 6 18 16c-5 3-10 4-18 4s-13-1-18-4Z" fill="#F59E0B" opacity="0.92" stroke={ink} strokeWidth="2.1" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 96 72" className={cls} aria-hidden="true">
      <ellipse cx="46" cy="55" rx="26" ry="6" fill="#FFFFFF" stroke={ink} strokeWidth="2" />
      <path d="M26 24h36v16a14 14 0 0 1-14 14h-8a14 14 0 0 1-14-14V24Z" fill="#FFFFFF" stroke={ink} strokeWidth="2.2" />
      <path d="M62 28h6a6 6 0 0 1 0 12h-6" fill="none" stroke={ink} strokeWidth="2.2" />
      <ellipse cx="44" cy="24" rx="18" ry="4.5" fill={accent} opacity="0.85" stroke={ink} strokeWidth="1.8" />
      <path d="M38 14c0-3 3-4 3-7M48 14c0-3 3-4 3-7" stroke={accent} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

export function MenuDishArtwork({
  name,
  categoryName,
  isVeg,
  prepMinutes,
  badge,
  badgeTone = 'popular',
  customizable,
  compact,
}: MenuDishArtworkProps) {
  const theme = resolveTheme(name, categoryName);

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br ${theme.bg} px-3 ${
        compact ? 'h-20 rounded-t-xl' : 'h-28 rounded-t-2xl'
      }`}
    >
      <div className="pointer-events-none absolute inset-0 opacity-20 [background-image:radial-gradient(#78350F_0.75px,transparent_0.75px)] [background-size:10px_10px]" />

      {/* Top-left Veg / Non-Veg + Prep Time */}
      <div className="absolute top-2 left-2 flex items-center gap-1">
        <span
          className={`inline-flex h-4 w-4 items-center justify-center rounded-xs border bg-white/95 ${
            isVeg ? 'border-emerald-600' : 'border-rose-600'
          }`}
          title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
        >
          <span className={`h-2 w-2 rounded-full ${isVeg ? 'bg-emerald-600' : 'bg-rose-600'}`} />
        </span>
        {prepMinutes && (
          <span className="rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-stone-700 tabular-nums shadow-2xs">
            ~{prepMinutes}m
          </span>
        )}
      </div>

      {/* Top-right Badge */}
      {badge && (
        <span
          className={`absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shadow-2xs ${
            badgeTone === 'deal'
              ? 'bg-(--primary) text-(--primary-fg)'
              : 'bg-white/95 text-stone-800'
          }`}
        >
          {badge}
        </span>
      )}

      {/* Bottom-right Customizable hint */}
      {customizable && (
        <span className="absolute right-2 bottom-1.5 rounded-md bg-white/90 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-stone-700 shadow-2xs">
          Customize
        </span>
      )}

      <DishSvg kind={theme.kind} accent={theme.accent} ink={theme.ink} compact={compact} />
    </div>
  );
}
