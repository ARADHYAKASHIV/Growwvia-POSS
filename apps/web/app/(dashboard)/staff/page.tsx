'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { ModalDialog } from '@/components/modal-dialog';

interface StaffMember {
  id: string;
  name: string;
  email: string;
  pin: string | null;
  isActive: boolean;
  role: { id: string; name: string };
}
interface Role {
  id: string;
  name: string;
  permissions: string[];
}

export default function StaffPage() {
  const qc = useQueryClient();
  const [openAdd, setOpenAdd] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('growwvia123');
  const [pin, setPin] = useState('');
  const [roleId, setRoleId] = useState('');

  const { data: staff } = useQuery({
    queryKey: ['staff'],
    queryFn: () => apiFetch<StaffMember[]>('/v1/staff'),
  });
  const { data: roles } = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiFetch<Role[]>('/v1/staff/roles'),
  });

  const addMut = useMutation({
    mutationFn: () =>
      apiFetch('/v1/staff', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          password,
          pin: pin || undefined,
          roleId: roleId || roles?.[0]?.id,
        }),
      }),
    onSuccess: () => {
      toast.success('Staff member created');
      setOpenAdd(false);
      setName('');
      setEmail('');
      setPin('');
      qc.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const toggleMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/v1/staff/${id}/toggle`, { method: 'PATCH' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff'] }),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Staff & PIN Access</h1>
          <p className="text-xs text-[var(--muted)]">Manage café team accounts, roles, and 4-digit terminal PINs</p>
        </div>
        <button
          type="button"
          onClick={() => setOpenAdd(true)}
          className="flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-fg)]"
        >
          <UserPlus className="h-4 w-4" /> Add Staff
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {(staff ?? []).map((s) => (
          <div key={s.id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-semibold">{s.name}</div>
                <div className="text-xs text-[var(--muted)]">{s.email}</div>
              </div>
              <span className="rounded-full bg-[var(--sidebar)] px-2.5 py-0.5 text-xs font-medium">
                {s.role.name}
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs">
              <span className="font-mono text-[var(--muted)]">PIN: {s.pin ?? '—'}</span>
              <button
                type="button"
                onClick={() => toggleMut.mutate(s.id)}
                className={`rounded-full px-3 py-1 font-semibold ${
                  s.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-700'
                }`}
              >
                {s.isActive ? 'Active' : 'Disabled'}
              </button>
            </div>
          </div>
        ))}
      </div>

      <ModalDialog open={openAdd} onClose={() => setOpenAdd(false)} title="Add Staff Member">
        <form onSubmit={(e) => { e.preventDefault(); addMut.mutate(); }} className="space-y-3">
          <input required placeholder="Full Name" value={name} onChange={(e) => setName(e.target.value)} className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
          <input required type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <input required type="password" minLength={4} placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
            <input pattern="\d{4}" maxLength={4} placeholder="4-digit PIN" value={pin} onChange={(e) => setPin(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums" />
          </div>
          <select value={roleId || roles?.[0]?.id || ''} onChange={(e) => setRoleId(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm">
            {(roles ?? []).map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
          <button type="submit" disabled={addMut.isPending} className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]">Create Account</button>
        </form>
      </ModalDialog>
    </div>
  );
}
