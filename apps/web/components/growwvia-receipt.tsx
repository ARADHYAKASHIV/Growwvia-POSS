'use client';

import { formatMoney } from '@/lib/api';

export interface ReceiptPayload {
  orderNumber: string;
  tokenNumber?: number | null;
  status?: string;
  createdAt: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  tipAmount: number;
  totalAmount: number;
  branch: {
    name: string;
    address?: string | null;
    phone?: string | null;
    gstin?: string | null;
    currency: string;
  };
  table?: { name: string } | null;
  staff?: { name: string } | null;
  items: Array<{
    id: string;
    name: string;
    quantity: number;
    unitPrice: number;
    modifiers: Array<{ name: string; priceDelta?: number }>;
  }>;
  payments: Array<{
    id: string;
    method: string;
    amount: number;
    tendered?: number | null;
    changeGiven?: number | null;
  }>;
}

export function GrowwviaReceipt({ data }: { data: ReceiptPayload }) {
  const halfTax = Math.round((data.taxAmount / 2) * 100) / 100;
  const isPaid = data.status === 'PAID' || data.payments.length > 0;

  return (
    <div className="mx-auto w-full max-w-[320px] rounded-2xl border border-[#E6DDD3] bg-[#FFFDF9] p-5 text-[#1C1410] shadow-xs print:max-w-none print:rounded-none print:border-0 print:bg-white print:p-2 print:shadow-none">
      {/* Brand Emblem + Header */}
      <div className="flex flex-col items-center border-b-2 border-[#1C1410] pb-3 text-center">
        <div className="mb-1.5 flex h-10 w-10 items-center justify-center rounded-full border border-[#B45309]/40 bg-[#FAF3E8]">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-[#92400E]"
          >
            <path
              d="M17 8c0 5-4 9-9 9-1.5 0-2.8-.4-4-1 1-4.5 4.5-8 9-9 1.5-.3 2.8-.1 4 1Z"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M7 17c1.5-2.5 4-4.5 7.5-6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="text-sm font-bold tracking-[0.14em] uppercase">
          Growwvia
        </div>
        <div className="text-[10px] font-semibold tracking-[0.2em] text-[#92400E] uppercase">
          Café &amp; Roastery
        </div>
        {data.branch.address && (
          <div className="mt-1 text-[10px] leading-snug text-[#5C4D42]">
            {data.branch.address}
          </div>
        )}
        <div className="mt-0.5 flex flex-wrap justify-center gap-x-2 text-[10px] text-[#5C4D42]">
          {data.branch.phone && <span>Tel: {data.branch.phone}</span>}
          {data.branch.gstin && <span>GSTIN: {data.branch.gstin}</span>}
        </div>
      </div>

      {/* Token Callout */}
      {data.tokenNumber && (
        <div className="mt-2.5 flex items-center justify-between rounded-lg border border-dashed border-[#B45309] bg-[#FAF3E8] px-3 py-2 text-[#1C1410]">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-[#92400E]">
            Order Token
          </span>
          <span className="font-mono text-xl font-extrabold tracking-tight tabular-nums">
            #{data.tokenNumber}
          </span>
        </div>
      )}

      {/* Ticket Meta */}
      <div className="my-2.5 grid grid-cols-2 gap-y-1 border-b border-dashed border-[#CBBBA9] pb-2.5 text-[11px]">
        <div>
          <span className="text-[#6E5D52]">Bill: </span>
          <span className="font-mono font-semibold">{data.orderNumber}</span>
        </div>
        <div className="text-right">
          <span className="inline-block rounded bg-[#F3EDE4] px-1.5 py-0.5 text-[10px] font-semibold uppercase">
            {data.table ? `Table ${data.table.name}` : 'Takeaway'}
          </span>
        </div>
        <div className="text-[#6E5D52]">
          {new Date(data.createdAt).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })}{' '}
          {new Date(data.createdAt).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
        <div className="text-right text-[10px] font-semibold uppercase tracking-wide text-[#92400E]">
          {isPaid ? 'Tax Invoice' : 'Proforma Bill'}
        </div>
        {data.staff?.name && (
          <div className="col-span-2 text-[10px] text-[#6E5D52]">
            Served by: {data.staff.name}
          </div>
        )}
      </div>

      {/* Items */}
      <table className="w-full text-[11px]">
        <thead>
          <tr className="border-b border-[#E6DDD3] text-[10px] uppercase tracking-wider text-[#6E5D52]">
            <th className="py-1 text-left font-semibold">Item</th>
            <th className="py-1 text-center font-semibold">Qty</th>
            <th className="py-1 text-right font-semibold">Amt</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-dotted divide-[#E6DDD3]">
          {data.items.map((it) => (
            <tr key={it.id}>
              <td className="py-1.5 pr-2 align-top">
                <div className="font-medium leading-tight">{it.name}</div>
                {it.modifiers.length > 0 && (
                  <div className="text-[10px] text-[#6E5D52]">
                    + {it.modifiers.map((m) => m.name).join(', ')}
                  </div>
                )}
              </td>
              <td className="py-1.5 text-center align-top tabular-nums">{it.quantity}</td>
              <td className="py-1.5 text-right align-top font-medium tabular-nums">
                {formatMoney(it.unitPrice * it.quantity, data.branch.currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals */}
      <div className="mt-2.5 space-y-1 border-t border-dashed border-[#CBBBA9] pt-2.5 text-[11px]">
        <div className="flex justify-between text-[#5C4D42]">
          <span>Subtotal (incl. tax)</span>
          <span className="tabular-nums">{formatMoney(data.subtotal, data.branch.currency)}</span>
        </div>
        {data.discountAmount > 0 && (
          <div className="flex justify-between text-emerald-700">
            <span>Discount</span>
            <span className="tabular-nums">
              -{formatMoney(data.discountAmount, data.branch.currency)}
            </span>
          </div>
        )}
        <div className="flex justify-between text-[10px] text-[#6E5D52]">
          <span>CGST (2.5% incl.)</span>
          <span className="tabular-nums">{formatMoney(halfTax, data.branch.currency)}</span>
        </div>
        <div className="flex justify-between text-[10px] text-[#6E5D52]">
          <span>SGST (2.5% incl.)</span>
          <span className="tabular-nums">{formatMoney(halfTax, data.branch.currency)}</span>
        </div>
        {data.tipAmount > 0 && (
          <div className="flex justify-between text-[#5C4D42]">
            <span>Tip</span>
            <span className="tabular-nums">{formatMoney(data.tipAmount, data.branch.currency)}</span>
          </div>
        )}

        <div className="mt-2 flex items-center justify-between rounded-lg bg-[#1C1410] px-3 py-2 text-xs font-bold text-[#FAF7F2]">
          <span>{isPaid ? 'TOTAL PAID' : 'AMOUNT DUE'}</span>
          <span className="text-sm tabular-nums">
            {formatMoney(data.totalAmount, data.branch.currency)}
          </span>
        </div>
      </div>

      {/* Payment Tenders */}
      {data.payments.length > 0 && (
        <div className="mt-2 space-y-0.5 border-t border-dashed border-[#CBBBA9] pt-2 text-[10px] text-[#5C4D42]">
          {data.payments.map((p) => (
            <div key={p.id} className="flex justify-between">
              <span>Paid via {p.method}</span>
              <span className="tabular-nums font-medium">
                {formatMoney(p.amount, data.branch.currency)}
                {p.changeGiven && p.changeGiven > 0
                  ? ` (Chg: ${formatMoney(p.changeGiven, data.branch.currency)})`
                  : ''}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Signature Footer */}
      <div className="mt-3 border-t border-dashed border-[#CBBBA9] pt-2.5 text-center">
        <div className="text-[10px] font-semibold tracking-wide text-[#92400E] uppercase">
          Crafted Fresh · Growwvia Roastery
        </div>
        <div className="mt-0.5 text-[10px] text-[#6E5D52]">
          Thank you for sipping with us!
        </div>
        <div className="mt-1.5 font-mono text-[9px] tracking-[0.25em] text-[#9A8B7E]">
          *{data.orderNumber}*
        </div>
      </div>
    </div>
  );
}
