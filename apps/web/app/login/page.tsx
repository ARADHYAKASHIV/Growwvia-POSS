'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Coffee, Delete, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'pin' | 'email'>('pin');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('owner@growwvia.cafe');
  const [password, setPassword] = useState('growwvia123');
  const [loading, setLoading] = useState(false);

  async function submitPin(nextPin: string) {
    setLoading(true);
    try {
      await apiFetch('/v1/auth/pin-switch', {
        method: 'POST',
        body: JSON.stringify({ pin: nextPin }),
      });
      toast.success('Signed in');
      router.replace('/pos');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid PIN');
      setPin('');
    } finally {
      setLoading(false);
    }
  }

  function pressDigit(d: string) {
    if (loading || pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      void submitPin(next);
    }
  }

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await apiFetch('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      toast.success('Signed in');
      router.replace('/pos');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-fg)]">
            <Coffee className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Growwvia Café & Bistro</h1>
            <p className="text-xs text-[var(--muted)]">Sign in to start POS terminal</p>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-xl bg-[var(--sidebar)] p-1 text-sm">
          <button
            type="button"
            onClick={() => setMode('pin')}
            className={`rounded-lg py-2 font-medium transition-colors ${
              mode === 'pin' ? 'bg-[var(--card)] shadow-xs' : 'text-[var(--muted)]'
            }`}
          >
            Staff PIN
          </button>
          <button
            type="button"
            onClick={() => setMode('email')}
            className={`rounded-lg py-2 font-medium transition-colors ${
              mode === 'email' ? 'bg-[var(--card)] shadow-xs' : 'text-[var(--muted)]'
            }`}
          >
            Email & Password
          </button>
        </div>

        {mode === 'pin' ? (
          <div>
            <div className="mb-5 flex justify-center gap-3" aria-label="PIN display">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className={`flex h-12 w-12 items-center justify-center rounded-xl border text-lg font-semibold tabular-nums ${
                    pin[i]
                      ? 'border-[var(--primary)] bg-[var(--sidebar)]'
                      : 'border-[var(--border)] bg-[var(--bg)]'
                  }`}
                >
                  {pin[i] ? '•' : ''}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={loading}
                  onClick={() => pressDigit(d)}
                  className="h-12 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-base font-semibold tabular-nums hover:bg-[var(--sidebar)] active:scale-[0.98]"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPin('')}
                className="h-12 rounded-xl border border-[var(--border)] text-xs font-medium text-[var(--muted)] hover:bg-[var(--sidebar)]"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => pressDigit('0')}
                className="h-12 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-base font-semibold tabular-nums hover:bg-[var(--sidebar)]"
              >
                0
              </button>
              <button
                type="button"
                aria-label="Backspace"
                onClick={() => setPin((p) => p.slice(0, -1))}
                className="flex h-12 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--sidebar)]"
              >
                <Delete className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-4 text-center text-xs text-[var(--muted)]">
              Seeded PINs: Owner <code className="font-semibold">1111</code> · Cashier{' '}
              <code className="font-semibold">2222</code> · Barista{' '}
              <code className="font-semibold">3333</code>
            </p>
          </div>
        ) : (
          <form onSubmit={submitEmail} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)]"
              />
            </div>
            <div>
              <label htmlFor="login-pw" className="mb-1 block text-xs font-medium text-[var(--muted)]">
                Password
              </label>
              <input
                id="login-pw"
                type="password"
                required
                minLength={4}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--primary)]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)] hover:opacity-95 disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
