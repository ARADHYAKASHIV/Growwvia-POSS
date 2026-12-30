import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { KotStatus, OrderAcceptance, OrderType } from '@prisma/client';
import {
  AddOrderItemsSchema,
  BillPreviewSchema,
  CheckoutSchema,
  computeBill,
  CreateOrderSchema,
  round2,
} from '@growwvia/types';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async listOrders(branchId: string, status?: 'OPEN' | 'PAID' | 'CANCELLED') {
    return this.prisma.order.findMany({
      where: { branchId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        table: true,
        items: { include: { modifiers: true } },
        payments: true,
        kots: true,
      },
    });
  }

  async createOrder(branchId: string, staffId: string | null, rawInput: unknown) {
    const parsed = CreateOrderSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const input = parsed.data;

    if (input.type === 'DINE_IN' && !input.tableId) {
      throw new BadRequestException('tableId is required for DINE_IN orders');
    }

    const menuItemIds = [...new Set(input.items.map((i) => i.menuItemId))];
    const dbItems = await this.prisma.menuItem.findMany({
      where: { id: { in: menuItemIds }, isAvailable: true },
      include: { modifierGroups: { include: { modifiers: true } } },
    });
    const itemMap = new Map(dbItems.map((i) => [i.id, i]));

    const resolvedLines = input.items.map((line) => {
      const dbItem = itemMap.get(line.menuItemId);
      if (!dbItem) {
        throw new BadRequestException(`Menu item ${line.menuItemId} is unavailable`);
      }
      const allowedMods = new Map(
        dbItem.modifierGroups.flatMap((g) => g.modifiers.map((m) => [m.id, m])),
      );
      const mods = line.modifierIds.map((mid) => {
        const mod = allowedMods.get(mid);
        if (!mod) throw new BadRequestException(`Invalid modifier ${mid} for ${dbItem.name}`);
        return mod;
      });
      const modSum = mods.reduce((s, m) => round2(s + m.priceDelta), 0);
      const unitPrice = round2(dbItem.price + modSum);
      return {
        dbItem,
        mods,
        unitPrice,
        quantity: line.quantity,
        kitchenNote: line.kitchenNote,
      };
    });

    const bill = computeBill({
      lines: resolvedLines.map((l) => ({
        unitPrice: l.unitPrice,
        quantity: l.quantity,
        taxRatePercent: l.dbItem.taxRatePercent,
      })),
    });

    const isQr = input.type === 'QR_ORDER';
    const orderNumber = `GW-${Date.now().toString().slice(-6)}`;

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const todayCount = await this.prisma.order.count({
      where: { branchId, createdAt: { gte: startOfDay } },
    });
    const tokenNumber = 101 + todayCount;

    const order = await this.prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          orderNumber,
          tokenNumber,
          branchId,
          tableId: input.tableId ?? null,
          staffId,
          type: input.type as OrderType,
          status: 'OPEN',
          acceptance: isQr ? OrderAcceptance.PENDING : OrderAcceptance.NOT_REQUIRED,
          guestName: input.guestName,
          notes: input.notes,
          subtotal: bill.subtotal,
          taxAmount: bill.taxAmount,
          totalAmount: bill.totalDue,
          items: {
            create: resolvedLines.map((l) => ({
              menuItemId: l.dbItem.id,
              name: l.dbItem.name,
              unitPrice: l.unitPrice,
              taxRatePercent: l.dbItem.taxRatePercent,
              quantity: l.quantity,
              kitchenNote: l.kitchenNote,
              modifiers: {
                create: l.mods.map((m) => ({
                  name: m.name,
                  priceDelta: m.priceDelta,
                })),
              },
            })),
          },
        },
        include: { items: { include: { menuItem: true, modifiers: true } } },
      });

      if (input.tableId) {
        await tx.table.update({
          where: { id: input.tableId },
          data: { status: 'OCCUPIED', occupiedAt: new Date() },
        });
      }

      if (!isQr) {
        await this.createStationKots(tx, created.id, created.orderNumber, created.items);
      }

      return created;
    });

    this.realtime.emitOrderUpdated(order.id, 'order.created');
    if (order.tableId) this.realtime.emitTableUpdated(order.tableId);
    if (!isQr) this.realtime.emitKotUpdated(order.id, 'kot.created');
    return order;
  }

  async addItemsToOrder(orderId: string, rawInput: unknown) {
    const parsed = AddOrderItemsSchema.safeParse(rawInput);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { branch: true, items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'OPEN') throw new ConflictException('Only open orders can be updated');

    const menuItemIds = [...new Set(parsed.data.items.map((i) => i.menuItemId))];
    const dbItems = await this.prisma.menuItem.findMany({
      where: { id: { in: menuItemIds }, isAvailable: true },
      include: { modifierGroups: { include: { modifiers: true } } },
    });
    const itemMap = new Map(dbItems.map((i) => [i.id, i]));

    const resolvedLines = parsed.data.items.map((line) => {
      const dbItem = itemMap.get(line.menuItemId);
      if (!dbItem) throw new BadRequestException(`Menu item ${line.menuItemId} is unavailable`);
      const allowedMods = new Map(
        dbItem.modifierGroups.flatMap((g) => g.modifiers.map((m) => [m.id, m])),
      );
      const mods = line.modifierIds.map((mid) => {
        const mod = allowedMods.get(mid);
        if (!mod) throw new BadRequestException(`Invalid modifier ${mid} for ${dbItem.name}`);
        return mod;
      });
      const modSum = mods.reduce((s, m) => round2(s + m.priceDelta), 0);
      return {
        dbItem,
        mods,
        unitPrice: round2(dbItem.price + modSum),
        quantity: line.quantity,
        kitchenNote: line.kitchenNote,
      };
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      const createdItems = [];
      for (const l of resolvedLines) {
        const item = await tx.orderItem.create({
          data: {
            orderId,
            menuItemId: l.dbItem.id,
            name: l.dbItem.name,
            unitPrice: l.unitPrice,
            taxRatePercent: l.dbItem.taxRatePercent,
            quantity: l.quantity,
            kitchenNote: l.kitchenNote,
            modifiers: {
              create: l.mods.map((m) => ({ name: m.name, priceDelta: m.priceDelta })),
            },
          },
          include: { menuItem: true },
        });
        createdItems.push(item);
      }

      const allLines = [
        ...order.items.map((i) => ({
          unitPrice: i.unitPrice,
          quantity: i.quantity,
          taxRatePercent: i.taxRatePercent,
        })),
        ...createdItems.map((i) => ({
          unitPrice: i.unitPrice,
          quantity: i.quantity,
          taxRatePercent: i.taxRatePercent,
        })),
      ];
      const bill = computeBill({
        lines: allLines,
        discountPercent: order.discountPercent,
        tip: order.tipAmount,
        serviceChargePercent: order.branch.serviceChargePercent,
      });

      const saved = await tx.order.update({
        where: { id: orderId },
        data: {
          subtotal: bill.subtotal,
          taxAmount: bill.taxAmount,
          totalAmount: bill.totalDue,
        },
        include: { table: true, items: { include: { modifiers: true } } },
      });

      await this.createStationKots(
        tx,
        order.id,
        `${order.orderNumber}-${Date.now().toString().slice(-3)}`,
        createdItems,
      );
      return saved;
    });

    this.realtime.emitOrderUpdated(orderId);
    this.realtime.emitKotUpdated(orderId, 'kot.created');
    if (order.tableId) this.realtime.emitTableUpdated(order.tableId);
    return updated;
  }

  private async createStationKots(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    orderId: string,
    orderNumber: string,
    items: Array<{ id: string; quantity: number; menuItem: { kitchenStation: string } }>,
  ) {
    const byStation = new Map<string, Array<{ id: string; quantity: number }>>();
    for (const item of items) {
      const station = item.menuItem.kitchenStation || 'Espresso Bar';
      const arr = byStation.get(station) ?? [];
      arr.push({ id: item.id, quantity: item.quantity });
      byStation.set(station, arr);
    }

    let idx = 1;
    for (const [station, stationItems] of byStation.entries()) {
      await tx.kot.create({
        data: {
          kotNumber: `KOT-${orderNumber}-${idx++}`,
          orderId,
          station,
          status: KotStatus.NEW,
          items: {
            create: stationItems.map((si) => ({
              orderItemId: si.id,
              quantity: si.quantity,
            })),
          },
        },
      });
    }
  }

  async acceptOrder(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { menuItem: true } } },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.acceptance !== 'PENDING') {
      throw new ConflictException('Order is not pending acceptance');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const o = await tx.order.update({
        where: { id: orderId },
        data: { acceptance: 'ACCEPTED' },
      });
      await this.createStationKots(tx, order.id, order.orderNumber, order.items);
      return o;
    });

    this.realtime.emitOrderUpdated(orderId);
    this.realtime.emitKotUpdated(orderId, 'kot.created');
    return updated;
  }

  private async resolveCoupon(branchId: string, couponCode?: string, subtotal = 0) {
    if (!couponCode?.trim()) return null;
    const code = couponCode.trim().toUpperCase();
    const coupon = await this.prisma.coupon.findUnique({
      where: { branchId_code: { branchId, code } },
    });
    if (!coupon || !coupon.isActive) {
      throw new BadRequestException(`Invalid or inactive coupon: ${code}`);
    }
    if (subtotal < coupon.minOrder) {
      throw new BadRequestException(`Minimum order of ${coupon.minOrder} required for ${code}`);
    }
    return coupon;
  }

  private isHappyHourActive(branch: {
    happyHourEnabled: boolean;
    happyHourStart: string;
    happyHourEnd: string;
  }) {
    if (!branch.happyHourEnabled) return false;
    const now = new Date();
    const hhmm = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    return hhmm >= branch.happyHourStart && hhmm <= branch.happyHourEnd;
  }

  async billPreview(orderId: string, rawBody: unknown) {
    const parsed = BillPreviewSchema.safeParse(rawBody ?? {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { branch: true, items: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    const lines = order.items.map((i) => ({
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      taxRatePercent: i.taxRatePercent,
    }));
    const baseBill = computeBill({ lines });
    const coupon = await this.resolveCoupon(
      order.branchId,
      parsed.data.couponCode,
      baseBill.subtotal,
    );

    const hhPct =
      !parsed.data.discountPercent && !coupon && this.isHappyHourActive(order.branch)
        ? order.branch.happyHourPercent
        : 0;

    const discountPercent =
      parsed.data.discountPercent ??
      (coupon?.type === 'PERCENT' ? coupon.value : order.discountPercent || hhPct);
    const discountFlat =
      (parsed.data.discountFlat ?? 0) + (coupon?.type === 'FIXED' ? coupon.value : 0);

    let loyaltyDiscount = 0;
    if (parsed.data.customerId && (parsed.data.loyaltyPointsToRedeem ?? 0) > 0) {
      const cust = await this.prisma.customer.findUnique({
        where: { id: parsed.data.customerId },
      });
      if (!cust) throw new NotFoundException('Customer not found');
      const usablePts = Math.min(cust.loyaltyPoints, parsed.data.loyaltyPointsToRedeem ?? 0);
      loyaltyDiscount = round2(usablePts * 0.5);
    }

    const bill = computeBill({
      lines,
      discountPercent,
      discountFlat: round2(discountFlat + loyaltyDiscount),
      tip: parsed.data.tip ?? order.tipAmount,
      serviceChargePercent: order.branch.serviceChargePercent,
    });

    return {
      ...bill,
      loyaltyDiscount,
      couponApplied: coupon?.code ?? null,
      happyHourApplied: hhPct > 0,
      paidAmount: order.paidAmount,
      balanceDue: round2(Math.max(0, bill.totalDue - order.paidAmount)),
    };
  }

  async checkout(orderId: string, rawBody: unknown) {
    const parsed = CheckoutSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const input = parsed.data;

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        branch: true,
        items: { include: { menuItem: { include: { recipeItems: true } } } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'OPEN') {
      throw new ConflictException(`Order is already ${order.status}`);
    }

    const lines = order.items.map((i) => ({
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      taxRatePercent: i.taxRatePercent,
    }));
    const baseBill = computeBill({ lines });
    const coupon = await this.resolveCoupon(order.branchId, input.couponCode, baseBill.subtotal);

    const hhPct =
      !input.discountPercent && !input.discountFlat && !coupon && this.isHappyHourActive(order.branch)
        ? order.branch.happyHourPercent
        : 0;

    const discountPercent =
      input.discountPercent ?? (coupon?.type === 'PERCENT' ? coupon.value : hhPct);
    const discountFlat =
      (input.discountFlat ?? 0) + (coupon?.type === 'FIXED' ? coupon.value : 0);

    let redeemedPoints = 0;
    let loyaltyDiscount = 0;
    if (input.customerId && (input.loyaltyPointsToRedeem ?? 0) > 0) {
      const cust = await this.prisma.customer.findUnique({ where: { id: input.customerId } });
      if (!cust) throw new NotFoundException('Customer not found');
      if (cust.loyaltyPoints < (input.loyaltyPointsToRedeem ?? 0)) {
        throw new BadRequestException('Insufficient loyalty points');
      }
      redeemedPoints = input.loyaltyPointsToRedeem ?? 0;
      loyaltyDiscount = round2(redeemedPoints * 0.5);
    }

    const bill = computeBill({
      lines,
      discountPercent,
      discountFlat: round2(discountFlat + loyaltyDiscount),
      tip: input.tip ?? 0,
      serviceChargePercent: order.branch.serviceChargePercent,
    });

    let remaining = round2(Math.max(0, bill.totalDue - order.paidAmount));
    const settledPayments: Array<{
      method: 'CASH' | 'CARD' | 'UPI' | 'WALLET' | 'GIFT_CARD';
      amount: number;
      tendered: number | null;
      changeGiven: number | null;
      reference?: string;
    }> = [];

    for (const p of input.payments) {
      const applied = round2(p.amount);
      if (p.method !== 'CASH' && applied > remaining + 0.01) {
        throw new BadRequestException(`${p.method} payment exceeds balance due`);
      }
      if (p.method === 'GIFT_CARD') {
        const code = p.reference?.trim().toUpperCase();
        if (!code) throw new BadRequestException('Gift card code is required');
        const gc = await this.prisma.giftCard.findUnique({ where: { code } });
        if (!gc || !gc.isActive) throw new BadRequestException('Invalid or inactive gift card');
        if (gc.balance < applied) {
          throw new BadRequestException(`Gift card balance (${gc.balance}) is less than ${applied}`);
        }
      }
      const tendered = p.method === 'CASH' ? round2(p.tendered ?? applied) : null;
      if (tendered !== null && tendered < applied) {
        throw new BadRequestException('Cash tendered cannot be less than applied amount');
      }
      const changeGiven = tendered !== null ? round2(tendered - applied) : null;
      remaining = round2(Math.max(0, remaining - applied));
      settledPayments.push({
        method: p.method,
        amount: applied,
        tendered,
        changeGiven,
        reference: p.reference?.trim().toUpperCase(),
      });
    }

    const newPaidAmount = round2(
      order.paidAmount + settledPayments.reduce((s, p) => round2(s + p.amount), 0),
    );
    const fullyPaid = newPaidAmount >= bill.totalDue - 0.01;
    const earnedPoints = fullyPaid && input.customerId ? Math.floor(bill.totalDue / 50) : 0;

    const updated = await this.prisma.$transaction(async (tx) => {
      for (const p of settledPayments) {
        if (p.method === 'GIFT_CARD' && p.reference) {
          await tx.giftCard.update({
            where: { code: p.reference },
            data: { balance: { decrement: p.amount } },
          });
        }
      }

      if (input.customerId && (redeemedPoints > 0 || earnedPoints > 0)) {
        await tx.customer.update({
          where: { id: input.customerId },
          data: { loyaltyPoints: { increment: earnedPoints - redeemedPoints } },
        });
      }

      await tx.payment.createMany({
        data: settledPayments.map((p) => ({
          orderId,
          method: p.method,
          amount: p.amount,
          tendered: p.tendered,
          changeGiven: p.changeGiven,
          reference: p.reference,
        })),
      });

      const savedOrder = await tx.order.update({
        where: { id: orderId },
        data: {
          couponCode: coupon?.code ?? order.couponCode,
          customerId: input.customerId ?? order.customerId,
          subtotal: bill.subtotal,
          discountPercent: bill.discountPercent,
          discountAmount: bill.discountAmount,
          taxAmount: bill.taxAmount,
          serviceChargeAmount: bill.serviceChargeAmount,
          tipAmount: bill.tipAmount,
          totalAmount: bill.totalDue,
          paidAmount: newPaidAmount,
          status: fullyPaid ? 'PAID' : 'OPEN',
          closedAt: fullyPaid ? new Date() : null,
        },
        include: {
          table: true,
          items: { include: { modifiers: true } },
          payments: true,
        },
      });

      if (fullyPaid) {
        if (order.tableId) {
          await tx.table.update({
            where: { id: order.tableId },
            data: { status: 'AVAILABLE', occupiedAt: null },
          });
        }
        for (const item of order.items) {
          for (const recipe of item.menuItem.recipeItems) {
            const deductQty = round2(recipe.quantity * item.quantity);
            await tx.ingredient.update({
              where: { id: recipe.ingredientId },
              data: { currentStock: { decrement: deductQty } },
            });
            await tx.stockMovement.create({
              data: {
                ingredientId: recipe.ingredientId,
                type: 'ORDER_DEDUCT',
                delta: -deductQty,
                reason: `Order ${order.orderNumber} (${item.name} ×${item.quantity})`,
              },
            });
          }
        }
      }

      return savedOrder;
    });

    this.realtime.emitOrderUpdated(orderId);
    if (order.tableId) this.realtime.emitTableUpdated(order.tableId);

    return {
      order: updated,
      payments: settledPayments,
      changeDue: settledPayments.reduce((s, p) => round2(s + (p.changeGiven ?? 0)), 0),
      earnedPoints,
      fullyPaid,
    };
  }

  async cancelOrder(orderId: string, reason?: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === 'PAID') {
      throw new ConflictException('Paid orders cannot be cancelled');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.kot.updateMany({
        where: { orderId, status: { in: ['NEW', 'ACCEPTED', 'PREPARING', 'READY'] } },
        data: { status: 'CANCELLED' },
      });
      if (order.tableId) {
        await tx.table.update({
          where: { id: order.tableId },
          data: { status: 'AVAILABLE', occupiedAt: null },
        });
      }
      return tx.order.update({
        where: { id: orderId },
        data: {
          status: 'CANCELLED',
          cancelReason: reason || 'Cancelled by staff',
          closedAt: new Date(),
        },
      });
    });

    this.realtime.emitOrderUpdated(orderId);
    this.realtime.emitKotUpdated(orderId);
    if (order.tableId) this.realtime.emitTableUpdated(order.tableId);
    return updated;
  }

  async getReceipt(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        branch: true,
        table: true,
        staff: { select: { name: true } },
        items: { include: { modifiers: true } },
        payments: true,
        refunds: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async splitOrder(orderId: string, itemIds: string[]) {
    if (!itemIds?.length) throw new BadRequestException('Select at least one item to split');
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, branch: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'OPEN') throw new ConflictException('Only open orders can be split');
    if (itemIds.length >= order.items.length) {
      throw new BadRequestException('Cannot move all items out of an order');
    }

    const moveItems = order.items.filter((i) => itemIds.includes(i.id));
    if (moveItems.length === 0) throw new BadRequestException('No matching items found');
    const stayItems = order.items.filter((i) => !itemIds.includes(i.id));

    const stayBill = computeBill({
      lines: stayItems.map((i) => ({
        unitPrice: i.unitPrice,
        quantity: i.quantity,
        taxRatePercent: i.taxRatePercent,
      })),
      serviceChargePercent: order.branch.serviceChargePercent,
    });
    const moveBill = computeBill({
      lines: moveItems.map((i) => ({
        unitPrice: i.unitPrice,
        quantity: i.quantity,
        taxRatePercent: i.taxRatePercent,
      })),
      serviceChargePercent: order.branch.serviceChargePercent,
    });

    const newOrder = await this.prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          orderNumber: `${order.orderNumber}-S`,
          branchId: order.branchId,
          tableId: order.tableId,
          staffId: order.staffId,
          type: order.type,
          status: 'OPEN',
          acceptance: order.acceptance,
          subtotal: moveBill.subtotal,
          taxAmount: moveBill.taxAmount,
          totalAmount: moveBill.totalDue,
        },
      });
      await tx.orderItem.updateMany({
        where: { id: { in: moveItems.map((i) => i.id) } },
        data: { orderId: created.id },
      });
      await tx.order.update({
        where: { id: orderId },
        data: {
          subtotal: stayBill.subtotal,
          taxAmount: stayBill.taxAmount,
          totalAmount: stayBill.totalDue,
        },
      });
      return created;
    });

    this.realtime.emitOrderUpdated(orderId);
    this.realtime.emitOrderUpdated(newOrder.id, 'order.created');
    return newOrder;
  }

  async transferTable(orderId: string, newTableId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'OPEN') throw new ConflictException('Only open orders can be transferred');
    const target = await this.prisma.table.findUnique({ where: { id: newTableId } });
    if (!target) throw new NotFoundException('Target table not found');

    await this.prisma.$transaction(async (tx) => {
      if (order.tableId) {
        await tx.table.update({
          where: { id: order.tableId },
          data: { status: 'AVAILABLE', occupiedAt: null },
        });
      }
      await tx.table.update({
        where: { id: newTableId },
        data: { status: 'OCCUPIED', occupiedAt: new Date() },
      });
      await tx.order.update({
        where: { id: orderId },
        data: { tableId: newTableId, type: 'DINE_IN' },
      });
    });

    this.realtime.emitOrderUpdated(orderId);
    if (order.tableId) this.realtime.emitTableUpdated(order.tableId);
    this.realtime.emitTableUpdated(newTableId);
    return { ok: true };
  }

  async mergeOrders(targetOrderId: string, sourceOrderId: string) {
    if (targetOrderId === sourceOrderId) {
      throw new BadRequestException('Cannot merge an order with itself');
    }
    const [target, source] = await Promise.all([
      this.prisma.order.findUnique({ where: { id: targetOrderId }, include: { items: true, branch: true } }),
      this.prisma.order.findUnique({ where: { id: sourceOrderId }, include: { items: true } }),
    ]);
    if (!target || !source) throw new NotFoundException('Order not found');
    if (target.status !== 'OPEN' || source.status !== 'OPEN') {
      throw new ConflictException('Both orders must be OPEN to merge');
    }

    const mergedLines = [...target.items, ...source.items].map((i) => ({
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      taxRatePercent: i.taxRatePercent,
    }));
    const bill = computeBill({
      lines: mergedLines,
      serviceChargePercent: target.branch.serviceChargePercent,
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.updateMany({
        where: { orderId: sourceOrderId },
        data: { orderId: targetOrderId },
      });
      await tx.kot.updateMany({
        where: { orderId: sourceOrderId },
        data: { orderId: targetOrderId },
      });
      await tx.order.update({
        where: { id: targetOrderId },
        data: {
          subtotal: bill.subtotal,
          taxAmount: bill.taxAmount,
          totalAmount: bill.totalDue,
        },
      });
      await tx.order.update({
        where: { id: sourceOrderId },
        data: { status: 'CANCELLED', cancelReason: `Merged into ${target.orderNumber}`, closedAt: new Date() },
      });
      if (source.tableId && source.tableId !== target.tableId) {
        await tx.table.update({
          where: { id: source.tableId },
          data: { status: 'AVAILABLE', occupiedAt: null },
        });
      }
    });

    this.realtime.emitOrderUpdated(targetOrderId);
    this.realtime.emitOrderUpdated(sourceOrderId);
    if (source.tableId) this.realtime.emitTableUpdated(source.tableId);
    return { ok: true };
  }

  async refundOrder(orderId: string, amount: number, reason: string) {
    if (!(amount > 0)) throw new BadRequestException('Refund amount must be positive');
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    const refundable = round2(order.paidAmount - order.refundedAmount);
    if (amount > refundable + 0.01) {
      throw new BadRequestException(`Max refundable amount is ${refundable}`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.refund.create({
        data: { orderId, amount: round2(amount), reason: reason || 'Customer refund' },
      });
      return tx.order.update({
        where: { id: orderId },
        data: { refundedAmount: round2(order.refundedAmount + amount) },
        include: { refunds: true },
      });
    });

    this.realtime.emitOrderUpdated(orderId);
    return updated;
  }
}
