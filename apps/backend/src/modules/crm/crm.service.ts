import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { round2 } from '@growwvia/types';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class CrmService {
  constructor(private readonly prisma: PrismaService) {}

  listCustomers(branchId: string) {
    return this.prisma.customer.findMany({
      where: { branchId },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { orders: true } } },
    });
  }

  createCustomer(
    branchId: string,
    data: { name: string; phone: string; email?: string; notes?: string },
  ) {
    return this.prisma.customer.create({
      data: { branchId, name: data.name, phone: data.phone, email: data.email, notes: data.notes },
    });
  }

  listCoupons(branchId: string) {
    return this.prisma.coupon.findMany({
      where: { branchId },
      orderBy: { createdAt: 'desc' },
    });
  }

  createCoupon(
    branchId: string,
    data: { code: string; type: 'PERCENT' | 'FIXED'; value: number; minOrder?: number },
  ) {
    return this.prisma.coupon.create({
      data: {
        branchId,
        code: data.code.trim().toUpperCase(),
        type: data.type,
        value: data.value,
        minOrder: data.minOrder ?? 0,
      },
    });
  }

  async validateCoupon(branchId: string, code: string, subtotal: number) {
    const coupon = await this.prisma.coupon.findUnique({
      where: { branchId_code: { branchId, code: code.trim().toUpperCase() } },
    });
    if (!coupon || !coupon.isActive) {
      throw new BadRequestException('Invalid or inactive coupon code');
    }
    if (subtotal < coupon.minOrder) {
      throw new BadRequestException(`Minimum order of ${coupon.minOrder} required`);
    }
    return coupon;
  }

  listGiftCards(branchId: string) {
    return this.prisma.giftCard.findMany({
      where: { branchId },
      orderBy: { createdAt: 'desc' },
    });
  }

  createGiftCard(branchId: string, balance: number, code?: string) {
    const cardCode = (code?.trim() || `GW-${randomBytes(3).toString('hex')}`).toUpperCase();
    return this.prisma.giftCard.create({
      data: { branchId, code: cardCode, balance },
    });
  }

  async topupCoffeePass(customerId: string, cups = 10) {
    const c = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    return this.prisma.customer.update({
      where: { id: customerId },
      data: { coffeePassBalance: { increment: cups } },
    });
  }

  async redeemCoffeePass(customerId: string) {
    const c = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    if (c.coffeePassBalance < 1) throw new BadRequestException('No Coffee Pass cups remaining');
    return this.prisma.customer.update({
      where: { id: customerId },
      data: { coffeePassBalance: { decrement: 1 } },
    });
  }

  getHappyHour(branchId: string) {
    return this.prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        happyHourEnabled: true,
        happyHourStart: true,
        happyHourEnd: true,
        happyHourPercent: true,
      },
    });
  }

  updateHappyHour(
    branchId: string,
    data: Partial<{
      happyHourEnabled: boolean;
      happyHourStart: string;
      happyHourEnd: string;
      happyHourPercent: number;
    }>,
  ) {
    return this.prisma.branch.update({
      where: { id: branchId },
      data,
      select: {
        happyHourEnabled: true,
        happyHourStart: true,
        happyHourEnd: true,
        happyHourPercent: true,
      },
    });
  }

  async getCurrentCashShift(branchId: string) {
    const shift = await this.prisma.cashShift.findFirst({
      where: { branchId, status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
    });
    if (!shift) return null;

    const [cashPayments, cashRefunds] = await Promise.all([
      this.prisma.payment.aggregate({
        where: {
          order: { branchId },
          method: 'CASH',
          createdAt: { gte: shift.openedAt },
        },
        _sum: { amount: true },
      }),
      this.prisma.refund.aggregate({
        where: {
          order: { branchId },
          createdAt: { gte: shift.openedAt },
        },
        _sum: { amount: true },
      }),
    ]);

    const cashSales = cashPayments._sum.amount ?? 0;
    const refunds = cashRefunds._sum.amount ?? 0;
    const expectedCash = round2(shift.openingFloat + cashSales - refunds);
    return { ...shift, cashSales, refunds, expectedCash };
  }

  async openCashShift(branchId: string, openedBy: string, openingFloat: number) {
    const existing = await this.prisma.cashShift.findFirst({
      where: { branchId, status: 'OPEN' },
    });
    if (existing) throw new ConflictException('A cash shift is already open');
    return this.prisma.cashShift.create({
      data: { branchId, openedBy, openingFloat: round2(openingFloat), expectedCash: round2(openingFloat) },
    });
  }

  async closeCashShift(branchId: string, closedBy: string, countedCash: number, notes?: string) {
    const current = await this.getCurrentCashShift(branchId);
    if (!current) throw new NotFoundException('No open cash shift');
    const variance = round2(countedCash - current.expectedCash);
    return this.prisma.cashShift.update({
      where: { id: current.id },
      data: {
        closedBy,
        expectedCash: current.expectedCash,
        countedCash: round2(countedCash),
        variance,
        status: 'CLOSED',
        notes,
        closedAt: new Date(),
      },
    });
  }

  listCashShifts(branchId: string) {
    return this.prisma.cashShift.findMany({
      where: { branchId },
      orderBy: { openedAt: 'desc' },
      take: 15,
    });
  }
}
