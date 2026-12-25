'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, Plus, Tag, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, formatMoney } from '@/lib/api';
import { ModalDialog } from '@/components/modal-dialog';

interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  loyaltyPoints: number;
  coffeePassBalance: number;
  _count: { orders: number };
}
interface Coupon {
  id: string;
  code: string;
  type: string;
  value: number;
  minOrder: number;
  isActive: boolean;
}
interface GiftCard {
  id: string;
  code: string;
  balance: number;
  isActive: boolean;
}

export default function CustomersPage() {
  const qc = useQueryClient();
  const [modal, setModal] = useState<'customer' | 'coupon' | 'giftcard' | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [cType, setCType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [cVal, setCVal] = useState('10');
  const [gcBal, setGcBal] = useState('500');

  const { data: customers } = useQuery({
    queryKey: ['customers'],
    queryFn: () => apiFetch<Customer[]>('/v1/customers'),
  });
  const { data: coupons } = useQuery({
    queryKey: ['coupons'],
    queryFn: () => apiFetch<Coupon[]>('/v1/coupons'),
  });
  const { data: giftCards } = useQuery({
    queryKey: ['gift-cards'],
    queryFn: () => apiFetch<GiftCard[]>('/v1/gift-cards'),
  });
  const { data: happyHour } = useQuery({
    queryKey: ['happy-hour'],
    queryFn: () =>
      apiFetch<{
        happyHourEnabled: boolean;
        happyHourStart: string;
        happyHourEnd: string;
        happyHourPercent: number;
      }>('/v1/happy-hour'),
  });

  const passTopupMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/v1/customers/${id}/coffee-pass/topup`, {
        method: 'POST',
        body: JSON.stringify({ cups: 10 }),
      }),
    onSuccess: () => {
      toast.success('+10 Coffee Pass cups added');
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
  });

  const passRedeemMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/v1/customers/${id}/coffee-pass/redeem`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('1 Coffee Pass cup redeemed');
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'No cups left'),
  });

  const hhMut = useMutation({
    mutationFn: (patch: { happyHourEnabled?: boolean; happyHourPercent?: number }) =>
      apiFetch('/v1/happy-hour', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      toast.success('Happy Hour updated');
      qc.invalidateQueries({ queryKey: ['happy-hour'] });
    },
  });

  const addCust = useMutation({
    mutationFn: () =>
      apiFetch('/v1/customers', {
        method: 'POST',
        body: JSON.stringify({ name, phone, email: email || undefined }),
      }),
    onSuccess: () => {
      toast.success('Customer saved');
      setModal(null);
      setName('');
      setPhone('');
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const addCoupon = useMutation({
    mutationFn: () =>
      apiFetch('/v1/coupons', {
        method: 'POST',
        body: JSON.stringify({ code, type: cType, value: Number(cVal) }),
      }),
    onSuccess: () => {
      toast.success('Coupon created');
      setModal(null);
      setCode('');
      qc.invalidateQueries({ queryKey: ['coupons'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const addGc = useMutation({
    mutationFn: () =>
      apiFetch('/v1/gift-cards', {
        method: 'POST',
        body: JSON.stringify({ balance: Number(gcBal) }),
      }),
    onSuccess: () => {
      toast.success('Gift card issued');
      setModal(null);
      qc.invalidateQueries({ queryKey: ['gift-cards'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Customers, Coupons & Gift Cards</h1>
          <p className="text-xs text-[var(--muted)]">CRM profiles, loyalty points, promo codes, and gift vouchers</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setModal('customer')}
            className="flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-fg)]"
          >
            <UserPlus className="h-4 w-4" /> Add Customer
          </button>
          <button
            type="button"
            onClick={() => setModal('coupon')}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold"
          >
            <Tag className="h-4 w-4" /> New Coupon
          </button>
          <button
            type="button"
            onClick={() => setModal('giftcard')}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold"
          >
            <Gift className="h-4 w-4" /> Issue Gift Card
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold">Customers ({customers?.length ?? 0})</h2>
          <div className="space-y-2 text-sm">
            {(customers ?? []).map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
                <div>
                  <div className="font-medium">{c.name}</div>
                  <div className="text-xs text-[var(--muted)]">{c.phone} {c.email ? `· ${c.email}` : ''}</div>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <div className="mr-2 text-right">
                    <div className="font-semibold tabular-nums text-[var(--primary)]">{c.coffeePassBalance} cups pass</div>
                    <div className="text-[var(--muted)]">{c.loyaltyPoints} pts · {c._count.orders} orders</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => passTopupMut.mutate(c.id)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1 font-medium hover:border-[var(--primary)]"
                  >
                    +10 Cups
                  </button>
                  <button
                    type="button"
                    disabled={c.coffeePassBalance < 1}
                    onClick={() => passRedeemMut.mutate(c.id)}
                    className="rounded-lg bg-[var(--primary)] px-2 py-1 font-semibold text-[var(--primary-fg)] disabled:opacity-40"
                  >
                    Redeem 1
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <h2 className="mb-2 text-sm font-semibold">Dynamic Happy Hour</h2>
            {happyHour && (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--muted)]">
                    {happyHour.happyHourStart} – {happyHour.happyHourEnd} ({happyHour.happyHourPercent}% off)
                  </span>
                  <button
                    type="button"
                    onClick={() => hhMut.mutate({ happyHourEnabled: !happyHour.happyHourEnabled })}
                    className={`rounded-full px-3 py-1 font-semibold ${
                      happyHour.happyHourEnabled
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-[var(--sidebar)] text-[var(--muted)]'
                    }`}
                  >
                    {happyHour.happyHourEnabled ? 'Active' : 'Off'}
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <h2 className="mb-3 text-sm font-semibold">Active Coupons</h2>
            <div className="space-y-2 text-xs">
              {(coupons ?? []).map((cp) => (
                <div key={cp.id} className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <span className="font-mono font-semibold">{cp.code}</span>
                  <span className="tabular-nums font-medium">
                    {cp.type === 'PERCENT' ? `${cp.value}% OFF` : `${formatMoney(cp.value)} OFF`}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <h2 className="mb-3 text-sm font-semibold">Gift Cards</h2>
            <div className="space-y-2 text-xs">
              {(giftCards ?? []).map((g) => (
                <div key={g.id} className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <span className="font-mono font-semibold">{g.code}</span>
                  <span className="tabular-nums font-semibold">{formatMoney(g.balance)}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      <ModalDialog open={modal === 'customer'} onClose={() => setModal(null)} title="Add Customer">
        <form onSubmit={(e) => { e.preventDefault(); addCust.mutate(); }} className="space-y-3">
          <input required placeholder="Full Name" value={name} onChange={(e) => setName(e.target.value)} className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
          <input required placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
          <input type="email" placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
          <button type="submit" className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]">Save Customer</button>
        </form>
      </ModalDialog>

      <ModalDialog open={modal === 'coupon'} onClose={() => setModal(null)} title="Create Coupon">
        <form onSubmit={(e) => { e.preventDefault(); addCoupon.mutate(); }} className="space-y-3">
          <input required placeholder="Code (e.g. CAFE10)" value={code} onChange={(e) => setCode(e.target.value)} className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm uppercase" />
          <div className="grid grid-cols-2 gap-3">
            <select value={cType} onChange={(e) => setCType(e.target.value as 'PERCENT' | 'FIXED')} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm">
              <option value="PERCENT">Percent (%)</option>
              <option value="FIXED">Flat Amount</option>
            </select>
            <input type="number" required min={1} value={cVal} onChange={(e) => setCVal(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums" />
          </div>
          <button type="submit" className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]">Create Coupon</button>
        </form>
      </ModalDialog>

      <ModalDialog open={modal === 'giftcard'} onClose={() => setModal(null)} title="Issue Gift Card">
        <form onSubmit={(e) => { e.preventDefault(); addGc.mutate(); }} className="space-y-3">
          <input type="number" required min={50} value={gcBal} onChange={(e) => setGcBal(e.target.value)} placeholder="Initial Balance" className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums" />
          <button type="submit" className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]">
            <Plus className="mr-1 inline h-4 w-4" /> Issue Card
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
