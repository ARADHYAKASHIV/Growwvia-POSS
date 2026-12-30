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
  Moon,
  Package,
  Receipt,
  Sun,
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
  const [scheme, setScheme] = useState<'light' | 'dark'>('light');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<MeResponse>('/v1/auth/me'),
    retry: false,
  });

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    const current = document.documentElement.getAttribute('data-theme') || meta?.content;
    if (current === 'dark') setScheme('dark');
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'gw_color_scheme' && (e.newValue === 'light' || e.newValue === 'dark')) {
        setScheme(e.newValue);
        if (meta) meta.content = e.newValue;
        document.documentElement.setAttribute('data-theme', e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function toggleTheme() {
    const next = scheme === 'light' ? 'dark' : 'light';
    setScheme(next);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (meta) meta.content = next;
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('gw_color_scheme', next);
    } catch {
      // ignore storage errors
    }
  }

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
      <div className="flex min-h-screen items-center justify-center text-sm text-(--muted)">
        Loading Growwvia Café POS...
      </div>
    );
  }

  if (!data?.user) return null;

  const NavList = () => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="Main navigation">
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
                ? 'bg-(--primary) text-(--primary-fg) shadow-xs'
                : 'text-(--fg) hover:bg-(--card)'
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
    <div className="flex min-h-screen bg-(--bg) text-(--fg)">
      {/* Desktop Sidebar */}
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-(--border) bg-(--sidebar) lg:flex">
        <div className="flex items-center gap-2.5 border-b border-(--border) px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-(--primary) text-(--primary-fg)">
            <Coffee className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">Growwvia</div>
            <div className="truncate text-xs text-(--muted)">Café & Bistro POS</div>
          </div>
        </div>
        <NavList />
        <div className="border-t border-(--border) p-4">
          <div className="mb-1 text-xs font-medium text-(--fg)">{data.user.name}</div>
          <div className="mb-3 text-xs text-(--muted)">{data.user.role}</div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              title={scheme === 'light' ? 'Switch to Dark Espresso' : 'Switch to Light Café'}
              aria-label={scheme === 'light' ? 'Switch to Dark Espresso theme' : 'Switch to Light Café theme'}
              className="flex items-center justify-center rounded-lg border border-(--border) bg-(--card) px-2.5 py-2 text-xs font-medium text-(--fg) transition-colors hover:border-(--primary)"
            >
              {scheme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-(--border) bg-(--card) px-3 py-2 text-xs font-medium transition-colors hover:border-(--primary)"
            >
              <LogOut className="h-3.5 w-3.5" />
              Switch / Logout
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="fixed inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-(--sidebar) shadow-xl">
            <div className="flex items-center justify-between border-b border-(--border) px-4 py-4">
              <div className="flex items-center gap-2">
                <Coffee className="h-5 w-5 text-(--primary)" />
                <span className="font-semibold">Growwvia POS</span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 hover:bg-(--card)"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavList />
            <div className="flex gap-2 border-t border-(--border) p-4">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={scheme === 'light' ? 'Switch to Dark Espresso theme' : 'Switch to Light Café theme'}
                className="flex items-center justify-center rounded-lg border border-(--border) bg-(--card) px-2.5 py-2 text-xs font-medium"
              >
                {scheme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-(--border) bg-(--card) px-3 py-2 text-xs font-medium"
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
        <header className="no-print flex items-center justify-between border-b border-(--border) bg-(--card) px-4 py-3 lg:hidden">
          <button
            type="button"
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
            className="rounded-lg border border-(--border) p-2"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold">Growwvia Café POS</span>
          <span className="text-xs text-(--muted)">{data.user.name}</span>
        </header>
        {/* Desktop Top Bar */}
        <div className="no-print hidden items-center justify-between border-b border-(--border) bg-(--card)/85 px-6 py-3 backdrop-blur-xs lg:flex">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-medium text-(--fg)">{data.user.branchName}</span>
            <span className="text-(--muted)">· {data.user.currency}</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Link
              href="/pos"
              className="rounded-lg border border-(--border) bg-(--card) px-3 py-1.5 font-medium transition-colors hover:border-(--primary)"
            >
              POS Terminal
            </Link>
            <Link
              href="/kds"
              className="rounded-lg border border-(--border) bg-(--card) px-3 py-1.5 font-medium transition-colors hover:border-(--primary)"
            >
              Kitchen Display
            </Link>
            <span className="ml-2 rounded-full bg-(--sidebar) px-3 py-1 font-medium text-(--fg)">
              {data.user.name} ({data.user.role})
            </span>
          </div>
        </div>
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
