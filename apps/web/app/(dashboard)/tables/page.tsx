'use client';

import { useCallback, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Bell, Map as MapIcon, Move, Plus, QrCode, RefreshCw, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, formatMoney } from '@/lib/api';
import { useRealtimeEvents } from '@/lib/socket';
import { ModalDialog } from '@/components/modal-dialog';

interface TableRequest {
  id: string;
  type: 'WAITER' | 'BILL' | 'WATER';
  createdAt: string;
}

interface TableNode {
  id: string;
  name: string;
  capacity: number;
  shape: string;
  posX: number;
  posY: number;
  status: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING' | 'OUT_OF_SERVICE';
  qrToken: string;
  occupiedAt: string | null;
  orders: Array<{ id: string; orderNumber: string; totalAmount: number }>;
  requests: TableRequest[];
}
interface Floor {
  id: string;
  name: string;
  tables: TableNode[];
}

const STATUS_BADGE: Record<TableNode['status'], { dot: string; pill: string; border: string }> = {
  AVAILABLE: {
    dot: 'bg-emerald-500',
    pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    border: 'border-emerald-500/35',
  },
  OCCUPIED: {
    dot: 'bg-amber-500',
    pill: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    border: 'border-amber-500/50',
  },
  RESERVED: {
    dot: 'bg-sky-500',
    pill: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    border: 'border-sky-500/35',
  },
  CLEANING: {
    dot: 'bg-stone-400',
    pill: 'bg-stone-500/15 text-stone-700 dark:text-stone-300',
    border: 'border-(--border)',
  },
  OUT_OF_SERVICE: {
    dot: 'bg-rose-500',
    pill: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    border: 'border-rose-500/35',
  },
};

function TableShapeIcon({ shape }: { shape: string }) {
  if (shape === 'round') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="text-(--muted)">
        <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  }
  if (shape === 'rect') {
    return (
      <svg width="18" height="16" viewBox="0 0 18 16" aria-hidden="true" className="text-(--muted)">
        <rect x="1.5" y="3" width="15" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="text-(--muted)">
      <rect x="2.5" y="2.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export default function TablesPage() {
  const qc = useQueryClient();
  const [qrTable, setQrTable] = useState<TableNode | null>(null);
  const [addTableOpen, setAddTableOpen] = useState(false);
  const [addFloorOpen, setAddFloorOpen] = useState(false);
  const [floorName, setFloorName] = useState('');
  const [newTableName, setNewTableName] = useState('');
  const [newTableFloorId, setNewTableFloorId] = useState('');
  const [newTableCap, setNewTableCap] = useState('4');
  const [newTableShape, setNewTableShape] = useState('square');
  const [layoutMode, setLayoutMode] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'map'>('grid');
  const [dragPos, setDragPos] = useState<Record<string, { x: number; y: number }>>({});
  const [dragging, setDragging] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [, setTick] = useState(0);

  const moveTableMut = useMutation({
    mutationFn: ({ id, posX, posY }: { id: string; posX: number; posY: number }) =>
      apiFetch(`/v1/tables/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ posX, posY }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tables'] });
      toast.success('Table position saved');
    },
  });

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const { data: floors } = useQuery({
    queryKey: ['tables'],
    queryFn: () => apiFetch<Floor[]>('/v1/tables'),
  });

  const refetchTables = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['tables'] });
  }, [qc]);

  useRealtimeEvents(['table.updated', 'order.created', 'order.updated'], refetchTables);

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TableNode['status'] }) =>
      apiFetch(`/v1/tables/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tables'] });
      toast.success('Table status updated');
    },
  });

  const rotateMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<TableNode>(`/v1/tables/${id}/rotate-qr`, { method: 'POST' }),
    onSuccess: (updated) => {
      setQrTable(updated);
      qc.invalidateQueries({ queryKey: ['tables'] });
      toast.success('QR code rotated');
    },
  });

  const createFloorMut = useMutation({
    mutationFn: () =>
      apiFetch('/v1/tables/floors', {
        method: 'POST',
        body: JSON.stringify({ name: floorName }),
      }),
    onSuccess: () => {
      toast.success('Floor added');
      setFloorName('');
      setAddFloorOpen(false);
      qc.invalidateQueries({ queryKey: ['tables'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const createTableMut = useMutation({
    mutationFn: () =>
      apiFetch('/v1/tables', {
        method: 'POST',
        body: JSON.stringify({
          floorId: newTableFloorId || floors?.[0]?.id,
          name: newTableName,
          capacity: Number(newTableCap) || 4,
          shape: newTableShape,
        }),
      }),
    onSuccess: () => {
      toast.success('Table added');
      setNewTableName('');
      setAddTableOpen(false);
      qc.invalidateQueries({ queryKey: ['tables'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const deleteTableMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/v1/tables/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Table removed');
      qc.invalidateQueries({ queryKey: ['tables'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Cannot delete table'),
  });

  const resolveReqMut = useMutation({
    mutationFn: (requestId: string) =>
      apiFetch(`/v1/tables/requests/${requestId}/resolve`, { method: 'PATCH' }),
    onSuccess: () => {
      toast.success('Request resolved');
      qc.invalidateQueries({ queryKey: ['tables'] });
    },
  });

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tables & QR Ordering</h1>
          <p className="text-xs text-(--muted)">
            Add floors/tables, track live occupancy, resolve guest requests, and generate QR codes
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'grid' ? 'map' : 'grid'))}
            className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              viewMode === 'map'
                ? 'border-(--primary) bg-(--primary) text-(--primary-fg)'
                : 'border-(--border) bg-(--card) hover:bg-(--sidebar)'
            }`}
          >
            <MapIcon className="h-4 w-4" />
            {viewMode === 'map' ? 'Grid View' : 'Floor Map'}
          </button>
          <button
            type="button"
            onClick={() => {
              setLayoutMode((v) => {
                const next = !v;
                if (next) setViewMode('map');
                return next;
              });
            }}
            className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              layoutMode
                ? 'border-(--primary) bg-(--primary) text-(--primary-fg)'
                : 'border-(--border) bg-(--card) hover:bg-(--sidebar)'
            }`}
          >
            <Move className="h-4 w-4" />
            {layoutMode ? 'Done Arranging' : 'Arrange Layout'}
          </button>
          <button
            type="button"
            onClick={() => setAddFloorOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--card) px-3.5 py-2 text-xs font-semibold hover:bg-(--sidebar)"
          >
            <Plus className="h-4 w-4" />
            Add Floor
          </button>
          <button
            type="button"
            onClick={() => setAddTableOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-(--primary) px-3.5 py-2 text-xs font-semibold text-(--primary-fg)"
          >
            <Plus className="h-4 w-4" />
            Add Table
          </button>
        </div>
      </div>

      {(floors ?? []).map((floor) => (
        <section key={floor.id} className="space-y-3">
          <h2 className="text-base font-semibold">{floor.name}</h2>
          {layoutMode || viewMode === 'map' ? (
            <div
              onPointerMove={(e) => {
                if (!dragging || !layoutMode) return;
                const posX = Math.max(0, Math.round(dragging.origX + (e.clientX - dragging.startX)));
                const posY = Math.max(0, Math.round(dragging.origY + (e.clientY - dragging.startY)));
                setDragPos((prev) => ({ ...prev, [dragging.id]: { x: posX, y: posY } }));
              }}
              onPointerUp={() => {
                if (!dragging || !layoutMode) return;
                const finalPos = dragPos[dragging.id];
                setDragging(null);
                if (finalPos) {
                  moveTableMut.mutate({ id: dragging.id, posX: finalPos.x, posY: finalPos.y });
                }
              }}
              className="relative h-96 w-full overflow-auto rounded-2xl border-2 border-dashed border-(--border) bg-(--sidebar)/50 p-4"
            >
              <span className="text-xs text-(--muted)">
                {layoutMode
                  ? 'Drag tables with mouse or touch to arrange your floor plan'
                  : 'Spatial Floor Map (click Arrange Layout to reposition)'}
              </span>
              {floor.tables.map((t, idx) => {
                const baseX = t.posX || (idx % 5) * 140 + 16;
                const baseY = t.posY || Math.floor(idx / 5) * 110 + 36;
                const live = dragPos[t.id];
                const left = live?.x ?? baseX;
                const top = live?.y ?? baseY;
                const activeOrder = t.orders[0];
                return (
                  <div
                    key={t.id}
                    onPointerDown={(e) => {
                      if (!layoutMode) return;
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                      setDragging({
                        id: t.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: left,
                        origY: top,
                      });
                    }}
                    style={{ left, top, touchAction: layoutMode ? 'none' : 'auto' }}
                    className={`absolute flex h-24 w-32 flex-col items-center justify-center rounded-xl border bg-(--card) p-2 shadow-sm select-none ${
                      STATUS_BADGE[t.status].border
                    } ${layoutMode ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  >
                    <TableShapeIcon shape={t.shape} />
                    <span className="mt-1 text-sm font-semibold">{t.name}</span>
                    {activeOrder ? (
                      <span className="text-[10px] font-semibold tabular-nums text-(--primary)">
                        {formatMoney(activeOrder.totalAmount)}
                      </span>
                    ) : (
                      <span className="text-[10px] text-(--muted)">
                        {t.capacity} seats · {t.status}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {floor.tables.map((t) => {
              const activeOrder = t.orders[0];
              const mins = t.occupiedAt
                ? Math.max(0, Math.floor((Date.now() - new Date(t.occupiedAt).getTime()) / 60000))
                : null;
              return (
                <div
                  key={t.id}
                  className={`flex flex-col justify-between rounded-2xl border bg-(--card) p-4 transition hover:shadow-xs ${STATUS_BADGE[t.status].border}`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-1.5 text-lg font-semibold">
                        <TableShapeIcon shape={t.shape} />
                        <span>{t.name}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 text-xs text-(--muted)">
                        <Users className="h-3 w-3" />
                        <span>{t.capacity} seats</span>
                        {mins !== null && <span className="tabular-nums font-medium text-(--muted)">· {mins}m</span>}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        aria-label={`Show QR code for ${t.name}`}
                        onClick={() => setQrTable(t)}
                        className="rounded-lg border border-(--border) bg-(--card) p-1.5 hover:border-(--primary)"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${t.name}`}
                        onClick={() => deleteTableMut.mutate(t.id)}
                        className="rounded-lg border border-(--border) bg-(--card) p-1.5 text-rose-600 hover:border-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {t.requests?.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {t.requests.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => resolveReqMut.mutate(r.id)}
                          className="flex w-full items-center justify-between rounded-lg bg-(--primary) px-2.5 py-1 text-[11px] font-semibold text-(--primary-fg)"
                        >
                          <span className="flex items-center gap-1">
                            <Bell className="h-3 w-3" /> {r.type}
                          </span>
                          <span>Resolve</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="my-3 text-xs font-medium">
                    {activeOrder ? (
                      <div className="tabular-nums font-semibold text-(--muted)">
                        {activeOrder.orderNumber} · {formatMoney(activeOrder.totalAmount)}
                      </div>
                    ) : (
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[t.status].pill}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${STATUS_BADGE[t.status].dot}`} />
                        {t.status}
                      </span>
                    )}
                  </div>

                  <select
                    aria-label={`Change status for ${t.name}`}
                    value={t.status}
                    onChange={(e) =>
                      statusMut.mutate({
                        id: t.id,
                        status: e.target.value as TableNode['status'],
                      })
                    }
                    className="w-full rounded-lg border border-(--border) bg-(--primary) px-2 py-1.5 text-xs text-(--primary-fg)"
                  >
                    <option value="AVAILABLE">Available</option>
                    <option value="OCCUPIED">Occupied</option>
                    <option value="RESERVED">Reserved</option>
                    <option value="CLEANING">Cleaning</option>
                    <option value="OUT_OF_SERVICE">Out of Service</option>
                  </select>
                </div>
              );
            })}
          </div>
          )}
        </section>
      ))}

      <ModalDialog open={addFloorOpen} onClose={() => setAddFloorOpen(false)} title="Add Floor / Section">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createFloorMut.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="floor-name" className="mb-1 block text-xs font-medium text-(--muted)">
              Floor / Area Name
            </label>
            <input
              id="floor-name"
              required
              placeholder="e.g. Rooftop Lounge"
              value={floorName}
              onChange={(e) => setFloorName(e.target.value)}
              className="gw-input w-full rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={createFloorMut.isPending}
            className="w-full rounded-xl bg-(--primary) py-2.5 text-sm font-semibold text-(--primary-fg)"
          >
            Create Floor
          </button>
        </form>
      </ModalDialog>

      <ModalDialog open={addTableOpen} onClose={() => setAddTableOpen(false)} title="Add New Table">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTableMut.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="tbl-floor" className="mb-1 block text-xs font-medium text-(--muted)">
              Floor
            </label>
            <select
              id="tbl-floor"
              value={newTableFloorId || floors?.[0]?.id || ''}
              onChange={(e) => setNewTableFloorId(e.target.value)}
              className="w-full rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-sm"
            >
              {(floors ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tbl-name" className="mb-1 block text-xs font-medium text-(--muted)">
              Table Name / Number
            </label>
            <input
              id="tbl-name"
              required
              placeholder="e.g. T6"
              value={newTableName}
              onChange={(e) => setNewTableName(e.target.value)}
              className="gw-input w-full rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tbl-cap" className="mb-1 block text-xs font-medium text-(--muted)">
                Seats
              </label>
              <input
                id="tbl-cap"
                type="number"
                min={1}
                max={24}
                value={newTableCap}
                onChange={(e) => setNewTableCap(e.target.value)}
                className="w-full rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="tbl-shape" className="mb-1 block text-xs font-medium text-(--muted)">
                Shape
              </label>
              <select
                id="tbl-shape"
                value={newTableShape}
                onChange={(e) => setNewTableShape(e.target.value)}
                className="w-full rounded-xl border border-(--border) bg-(--card) px-3 py-2 text-sm"
              >
                <option value="square">Square</option>
                <option value="round">Round</option>
                <option value="rect">Rectangle</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={createTableMut.isPending}
            className="w-full rounded-xl bg-(--primary) py-2.5 text-sm font-semibold text-(--primary-fg)"
          >
            Create Table
          </button>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(qrTable)}
        onClose={() => setQrTable(null)}
        title={qrTable ? `Table ${qrTable.name} QR Code` : 'Table QR'}
      >
        {qrTable && (
          <div className="flex flex-col items-center space-y-4 text-center">
            <div className="rounded-2xl border border-(--border) bg-white p-4">
              <QRCodeSVG value={`${origin}/q/${qrTable.qrToken}`} size={196} />
            </div>
            <div className="text-xs text-(--muted)">
              Guests scan to order or call waiter:
              <div className="mt-1 font-mono text-[11px] text-(--muted)">
                {`${origin}/q/${qrTable.qrToken}`}
              </div>
            </div>
            <div className="flex gap-2">
              <a
                href={`/q/${qrTable.qrToken}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl bg-(--primary) px-4 py-2 text-xs font-semibold text-(--primary-fg)"
              >
                Open Guest Menu
              </a>
              <button
                type="button"
                onClick={() => rotateMut.mutate(qrTable.id)}
                className="flex items-center gap-1.5 rounded-xl border border-(--border) px-3 py-2 text-xs font-medium"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Rotate Token
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
