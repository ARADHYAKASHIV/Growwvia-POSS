import { z } from 'zod';

// --- Money & Tax-Inclusive Pricing Helpers ---

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface PricedLine {
  unitPrice: number;
  quantity: number;
  taxRatePercent: number;
}

export interface OrderTotals {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  serviceChargeAmount: number;
  totalAmount: number;
}

export function computeOrderTotals(
  lines: PricedLine[],
  discountPercent = 0,
  discountFlat = 0,
  serviceChargePercent = 0,
  serviceChargeFlat = 0,
): OrderTotals {
  let subtotal = 0;
  let taxAmount = 0;

  for (const line of lines) {
    const lineGross = round2(line.unitPrice * line.quantity);
    subtotal = round2(subtotal + lineGross);
    if (line.taxRatePercent > 0) {
      const lineNet = lineGross / (1 + line.taxRatePercent / 100);
      taxAmount = round2(taxAmount + (lineGross - lineNet));
    }
  }

  const pctDiscount = discountPercent > 0 ? round2((subtotal * discountPercent) / 100) : 0;
  const discountAmount = round2(Math.min(subtotal, Math.max(0, pctDiscount + discountFlat)));
  const discountedSubtotal = round2(subtotal - discountAmount);

  const scaledTax =
    subtotal > 0 ? round2((taxAmount * discountedSubtotal) / subtotal) : 0;

  const svcPct =
    serviceChargePercent > 0
      ? round2((discountedSubtotal * serviceChargePercent) / 100)
      : 0;
  const serviceChargeAmount = round2(svcPct + serviceChargeFlat);

  return {
    subtotal,
    discountAmount,
    taxAmount: scaledTax,
    serviceChargeAmount,
    totalAmount: round2(discountedSubtotal + serviceChargeAmount),
  };
}

export interface BillInput {
  lines: PricedLine[];
  discountPercent?: number;
  discountFlat?: number;
  tip?: number;
  serviceChargePercent?: number;
  serviceChargeFlat?: number;
}

export interface BillPreview {
  subtotal: number;
  discountAmount: number;
  discountPercent: number;
  taxAmount: number;
  serviceChargeAmount: number;
  tipAmount: number;
  totalDue: number;
}

export function computeBill(input: BillInput): BillPreview {
  const totals = computeOrderTotals(
    input.lines,
    input.discountPercent ?? 0,
    input.discountFlat ?? 0,
    input.serviceChargePercent ?? 0,
    input.serviceChargeFlat ?? 0,
  );
  const tipAmount = round2(Math.max(0, input.tip ?? 0));
  const discountPercent =
    totals.subtotal > 0 && totals.discountAmount > 0
      ? round2((totals.discountAmount / totals.subtotal) * 100)
      : 0;

  return {
    subtotal: totals.subtotal,
    discountAmount: totals.discountAmount,
    discountPercent,
    taxAmount: totals.taxAmount,
    serviceChargeAmount: totals.serviceChargeAmount,
    tipAmount,
    totalDue: round2(totals.totalAmount + tipAmount),
  };
}

// --- Order & KDS Lifecycle State Machines ---

export type OrderType = 'DINE_IN' | 'TAKEAWAY' | 'QR_ORDER';
export type OrderStatus = 'OPEN' | 'PAID' | 'CANCELLED';
export type OrderAcceptance = 'NOT_REQUIRED' | 'PENDING' | 'ACCEPTED' | 'REJECTED';
export type KotStatus = 'NEW' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'SERVED' | 'REJECTED' | 'CANCELLED';
export type TableStatus = 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING' | 'OUT_OF_SERVICE';
export type PaymentMethod = 'CASH' | 'CARD' | 'UPI' | 'WALLET' | 'GIFT_CARD';
export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'SEATED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
export type WaitlistStatus = 'WAITING' | 'SEATED' | 'CANCELLED';
export type TableRequestType = 'WAITER' | 'BILL' | 'WATER';

export const KOT_TRANSITIONS: Record<KotStatus, KotStatus[]> = {
  NEW: ['ACCEPTED', 'PREPARING', 'REJECTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'REJECTED', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED'],
  SERVED: [],
  REJECTED: [],
  CANCELLED: [],
};

export function canTransitionKot(from: KotStatus, to: KotStatus): boolean {
  if (from === to) return true;
  return KOT_TRANSITIONS[from]?.includes(to) ?? false;
}

// --- RBAC Permissions ---

export const PERMISSIONS = {
  POS_ORDER: 'pos.order',
  BILLS_PRINT: 'bills.print',
  ORDERS_ACCEPT: 'orders.accept',
  ORDERS_CANCEL: 'orders.cancel',
  KDS_MANAGE: 'kds.manage',
  MENU_MANAGE: 'menu.manage',
  TABLES_MANAGE: 'tables.manage',
  INVENTORY_MANAGE: 'inventory.manage',
  REPORTS_VIEW: 'reports.view',
  SETTINGS_MANAGE: 'settings.manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

// --- Shared Zod Schemas ---

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export const PinSwitchSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, 'PIN must be 4 digits'),
});

export const OrderItemInputSchema = z.object({
  menuItemId: z.string().min(1),
  quantity: z.number().int().min(1).max(99),
  kitchenNote: z.string().max(200).optional(),
  modifierIds: z.array(z.string()).default([]),
});

export const CreateOrderSchema = z.object({
  type: z.enum(['DINE_IN', 'TAKEAWAY', 'QR_ORDER']),
  tableId: z.string().optional(),
  guestName: z.string().max(80).optional(),
  notes: z.string().max(300).optional(),
  items: z.array(OrderItemInputSchema).min(1),
});

export const AddOrderItemsSchema = z.object({
  items: z.array(OrderItemInputSchema).min(1),
});

export const BillPreviewSchema = z.object({
  discountPercent: z.number().min(0).max(100).optional(),
  discountFlat: z.number().min(0).optional(),
  tip: z.number().min(0).optional(),
  couponCode: z.string().max(40).optional(),
  customerId: z.string().optional(),
  loyaltyPointsToRedeem: z.number().int().min(0).optional(),
});

export const PaymentLineSchema = z.object({
  method: z.enum(['CASH', 'CARD', 'UPI', 'WALLET', 'GIFT_CARD']),
  amount: z.number().positive(),
  tendered: z.number().positive().optional(),
  reference: z.string().max(100).optional(),
});

export const CheckoutSchema = BillPreviewSchema.extend({
  couponCode: z.string().max(40).optional(),
  customerId: z.string().optional(),
  loyaltyPointsToRedeem: z.number().int().min(0).optional(),
  payments: z.array(PaymentLineSchema).min(1),
});
