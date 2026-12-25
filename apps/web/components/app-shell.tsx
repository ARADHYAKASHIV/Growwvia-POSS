'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  CalendarClock,
  ChefHat,
  Coffee,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  Receipt,
  Users,
  UserCog,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface MeResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    branchName: string;
    currency: string;
    permissions: string[];
  };
}

const NAV_ITEMS = [
  { href: '/pos', label: 'POS Billing', icon: Receipt },
  { href: '/tables', label: 'Tables & QR', icon: LayoutGrid },
  { href: '/reservations', label: 'Reservations', icon: CalendarClock },
  { href: '/kds', label: 'Kitchen (KDS)', icon: ChefHat },
  { href: '/menu', label: 'Menu', icon: UtensilsCrossed },
  { href: '/inventory', label: 'Inventory & POs', icon: Package },
  { href: '/customers', label: 'Customers & Promos', icon: Users },
  { href: '/staff', label: 'Staff & PINs', icon: UserCog },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<MeResponse>('/v1/auth/me'),
    retry: false,
  });

  useEffect(() => {
    if (isError) {
      router.replace('/login');
    }
  }, [isError, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function handleLogout() {
    await apiFetch('/v1/auth/logout', { method: 'POST' });
    qc.clear();
    router.replace('/login');
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-[var(--muted)]">
        Loading Growwvia Café POS...
      </div>
    );
  }

  if (!data?.user) return null;

  const NavList = () => (
    <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Main navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setDrawerOpen(false)}
            className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
              active
                ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                : 'text-[var(--fg)] hover:bg-[var(--card)]'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--fg)]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-60 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--sidebar)] lg:flex">
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-fg)]">
            <Coffee className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">Growwvia</div>
            <div className="truncate text-xs text-[var(--muted)]">Café & Bistro POS</div>
          </div>
        </div>
        <NavList />
        <div className="border-t border-[var(--border)] p-4">
          <div className="mb-2 text-xs font-medium text-[var(--fg)]">{data.user.name}</div>
          <div className="mb-3 text-xs text-[var(--muted)]">{data.user.role}</div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg)]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Switch / Logout
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="fixed inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-[var(--sidebar)] shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-4">
              <div className="flex items-center gap-2">
                <Coffee className="h-5 w-5 text-[var(--primary)]" />
                <span className="font-semibold">Growwvia POS</span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 hover:bg-[var(--card)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavList />
            <div className="border-t border-[var(--border)] p-4">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-medium"
              >
                <LogOut className="h-3.5 w-3.5" />
                Switch / Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4 py-3 lg:hidden">
          <button
            type="button"
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
            className="rounded-lg border border-[var(--border)] p-2"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold">Growwvia Café POS</span>
          <span className="text-xs text-[var(--muted)]">{data.user.name}</span>
        </header>
        {/* Desktop Top Bar */}
        <div className="no-print hidden items-center justify-between border-b border-[var(--border)] bg-[var(--card)]/80 px-6 py-3 backdrop-blur-xs lg:flex">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-medium text-[var(--fg)]">{data.user.branchName}</span>
            <span className="text-[var(--muted)]">· {data.user.currency}</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Link
              href="/pos"
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 font-medium hover:border-[var(--primary)]"
            >
              POS Terminal
            </Link>
            <Link
              href="/kds"
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 font-medium hover:border-[var(--primary)]"
            >
              Kitchen Display
            </Link>
            <span className="ml-2 rounded-full bg-[var(--sidebar)] px-3 py-1 font-medium text-[var(--muted)]">
              {data.user.name} ({data.user.role})
            </span>
          </div>
        </div>
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
