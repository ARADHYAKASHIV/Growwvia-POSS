'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Clock, Users } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { ModalDialog } from '@/components/modal-dialog';

interface Reservation {
  id: string;
  guestName: string;
  guestPhone: string;
  partySize: number;
  reservedAt: string;
  status: string;
  depositAmount: number;
  notes?: string;
  table?: { id: string; name: string } | null;
}

interface WaitlistEntry {
  id: string;
  guestName: string;
  guestPhone: string;
  partySize: number;
  quotedWaitMinutes: number;
  status: string;
}

interface Floor {
  id: string;
  name: string;
  tables: Array<{ id: string; name: string; status: string }>;
}

export default function ReservationsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'reservations' | 'waitlist'>('reservations');
  const [openRes, setOpenRes] = useState(false);
  const [openWait, setOpenWait] = useState(false);

  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [partySize, setPartySize] = useState('2');
  const [reservedAt, setReservedAt] = useState(() => new Date(Date.now() + 3600_000).toISOString().slice(0, 16));
  const [tableId, setTableId] = useState('');
  const [quotedWait, setQuotedWait] = useState('15');

  const { data: reservations } = useQuery({
    queryKey: ['reservations'],
    queryFn: () => apiFetch<Reservation[]>('/v1/reservations'),
  });

  const { data: waitlist } = useQuery({
    queryKey: ['waitlist'],
    queryFn: () => apiFetch<WaitlistEntry[]>('/v1/waitlist'),
  });

  const { data: floors } = useQuery({
    queryKey: ['tables'],
    queryFn: () => apiFetch<Floor[]>('/v1/tables'),
  });

  const allTables = floors?.flatMap((f) => f.tables) ?? [];

  const createResMut = useMutation({
    mutationFn: () =>
      apiFetch('/v1/reservations', {
        method: 'POST',
        body: JSON.stringify({
          guestName,
          guestPhone,
          partySize: Number(partySize) || 2,
          reservedAt: new Date(reservedAt).toISOString(),
          tableId: tableId || undefined,
        }),
      }),
    onSuccess: () => {
      toast.success('Reservation booked');
      setOpenRes(false);
      setGuestName('');
      setGuestPhone('');
      qc.invalidateQueries({ queryKey: ['reservations'] });
      qc.invalidateQueries({ queryKey: ['tables'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Booking failed'),
  });

  const resStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/v1/reservations/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reservations'] });
      qc.invalidateQueries({ queryKey: ['tables'] });
    },
  });

  const createWaitMut = useMutation({
    mutationFn: () =>
      apiFetch('/v1/waitlist', {
        method: 'POST',
        body: JSON.stringify({
          guestName,
          guestPhone,
          partySize: Number(partySize) || 2,
          quotedWaitMinutes: Number(quotedWait) || 15,
        }),
      }),
    onSuccess: () => {
      toast.success('Added to waitlist');
      setOpenWait(false);
      setGuestName('');
      setGuestPhone('');
      qc.invalidateQueries({ queryKey: ['waitlist'] });
    },
  });

  const waitStatusMut = useMutation({
    mutationFn: ({ id, status, tId }: { id: string; status: string; tId?: string }) =>
      apiFetch(`/v1/waitlist/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, tableId: tId }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['waitlist'] });
      qc.invalidateQueries({ queryKey: ['tables'] });
    },
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reservations & Waitlist</h1>
          <p className="text-xs text-[var(--muted)]">Book tables in advance or manage walk-in queues</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setOpenWait(true)}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold"
          >
            <Clock className="h-4 w-4" />
            Add to Waitlist
          </button>
          <button
            type="button"
            onClick={() => setOpenRes(true)}
            className="flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-fg)]"
          >
            <CalendarPlus className="h-4 w-4" />
            New Reservation
          </button>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('reservations')}
          className={`rounded-full border px-4 py-1.5 text-xs font-semibold ${
            tab === 'reservations'
              ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
              : 'border-[var(--border)] bg-[var(--card)]'
          }`}
        >
          Reservations ({reservations?.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('waitlist')}
          className={`rounded-full border px-4 py-1.5 text-xs font-semibold ${
            tab === 'waitlist'
              ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
              : 'border-[var(--border)] bg-[var(--card)]'
          }`}
        >
          Walk-in Waitlist ({waitlist?.filter((w) => w.status === 'WAITING').length ?? 0})
        </button>
      </div>

      {tab === 'reservations' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {(reservations ?? []).map((r) => (
            <div key={r.id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold">{r.guestName}</div>
                  <div className="text-xs text-[var(--muted)]">{r.guestPhone}</div>
                </div>
                <span className="rounded-full bg-[var(--sidebar)] px-2.5 py-0.5 text-[11px] font-semibold">
                  {r.status}
                </span>
              </div>
              <div className="my-3 flex items-center gap-4 text-xs text-[var(--muted)]">
                <span className="flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> {r.partySize} guests
                </span>
                <span>Table: {r.table?.name ?? 'Unassigned'}</span>
              </div>
              <div className="mb-3 text-xs font-medium tabular-nums">
                {new Date(r.reservedAt).toLocaleString()}
              </div>
              <div className="flex gap-2">
                {r.status === 'CONFIRMED' && (
                  <button
                    type="button"
                    onClick={() => resStatusMut.mutate({ id: r.id, status: 'SEATED' })}
                    className="flex-1 rounded-xl bg-[var(--primary)] py-1.5 text-xs font-semibold text-[var(--primary-fg)]"
                  >
                    Seat Guest
                  </button>
                )}
                {r.status === 'SEATED' && (
                  <button
                    type="button"
                    onClick={() => resStatusMut.mutate({ id: r.id, status: 'COMPLETED' })}
                    className="flex-1 rounded-xl bg-emerald-600 py-1.5 text-xs font-semibold text-white"
                  >
                    Complete
                  </button>
                )}
                {['CONFIRMED', 'PENDING'].includes(r.status) && (
                  <button
                    type="button"
                    onClick={() => resStatusMut.mutate({ id: r.id, status: 'CANCELLED' })}
                    className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {(waitlist ?? []).map((w) => (
            <div
              key={w.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
            >
              <div>
                <div className="font-semibold">
                  {w.guestName} · <span className="text-xs text-[var(--muted)]">{w.partySize} guests</span>
                </div>
                <div className="text-xs text-[var(--muted)]">
                  {w.guestPhone} · Quoted {w.quotedWaitMinutes}m · {w.status}
                </div>
              </div>
              {w.status === 'WAITING' && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      waitStatusMut.mutate({
                        id: w.id,
                        status: 'SEATED',
                        tId: allTables.find((t) => t.status === 'AVAILABLE')?.id,
                      })
                    }
                    className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-fg)]"
                  >
                    Seat Next Free Table
                  </button>
                  <button
                    type="button"
                    onClick={() => waitStatusMut.mutate({ id: w.id, status: 'CANCELLED' })}
                    className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ModalDialog open={openRes} onClose={() => setOpenRes(false)} title="New Table Reservation">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createResMut.mutate();
          }}
          className="space-y-3"
        >
          <input
            required
            placeholder="Guest Name"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Phone Number"
            value={guestPhone}
            onChange={(e) => setGuestPhone(e.target.value)}
            className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              min={1}
              value={partySize}
              onChange={(e) => setPartySize(e.target.value)}
              placeholder="Party Size"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
            />
            <select
              value={tableId}
              onChange={(e) => setTableId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            >
              <option value="">Any Table</option>
              {allTables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <input
            type="datetime-local"
            required
            value={reservedAt}
            onChange={(e) => setReservedAt(e.target.value)}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={createResMut.isPending}
            className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]"
          >
            Confirm Reservation
          </button>
        </form>
      </ModalDialog>

      <ModalDialog open={openWait} onClose={() => setOpenWait(false)} title="Add Walk-in to Waitlist">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createWaitMut.mutate();
          }}
          className="space-y-3"
        >
          <input
            required
            placeholder="Guest Name"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Phone Number"
            value={guestPhone}
            onChange={(e) => setGuestPhone(e.target.value)}
            className="gw-input w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              min={1}
              value={partySize}
              onChange={(e) => setPartySize(e.target.value)}
              placeholder="Party Size"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={5}
              value={quotedWait}
              onChange={(e) => setQuotedWait(e.target.value)}
              placeholder="Wait (mins)"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={createWaitMut.isPending}
            className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-sm font-semibold text-[var(--primary-fg)]"
          >
            Add to Queue
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
