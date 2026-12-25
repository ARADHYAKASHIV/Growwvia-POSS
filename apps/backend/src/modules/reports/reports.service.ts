import { Injectable } from '@nestjs/common';
import { round2 } from '@growwvia/types';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(branchId: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const paidOrders = await this.prisma.order.findMany({
      where: {
        branchId,
        status: 'PAID',
        closedAt: { gte: startOfDay },
      },
      include: {
        items: true,
        payments: true,
      },
    });

    const totalRevenue = paidOrders.reduce((s, o) => round2(s + o.totalAmount), 0);
    const orderCount = paidOrders.length;
    const avgTicket = orderCount > 0 ? round2(totalRevenue / orderCount) : 0;

    const byPayment = new Map<string, number>();
    const byItem = new Map<string, { name: string; quantity: number; revenue: number }>();
    const byHour = Array.from({ length: 24 }, (_, hour) => ({
      hour: `${hour.toString().padStart(2, '0')}:00`,
      revenue: 0,
      orders: 0,
    }));

    for (const order of paidOrders) {
      const h = (order.closedAt ?? order.createdAt).getHours();
      byHour[h].revenue = round2(byHour[h].revenue + order.totalAmount);
      byHour[h].orders += 1;

      for (const p of order.payments) {
        byPayment.set(p.method, round2((byPayment.get(p.method) ?? 0) + p.amount));
      }
      for (const item of order.items) {
        const cur = byItem.get(item.menuItemId) ?? {
          name: item.name,
          quantity: 0,
          revenue: 0,
        };
        cur.quantity += item.quantity;
        cur.revenue = round2(cur.revenue + item.unitPrice * item.quantity);
        byItem.set(item.menuItemId, cur);
      }
    }

    const topItems = [...byItem.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const paymentBreakdown = [...byPayment.entries()].map(([method, amount]) => ({
      method,
      amount,
    }));

    const openOrdersCount = await this.prisma.order.count({
      where: { branchId, status: 'OPEN' },
    });

    return {
      totalRevenue,
      orderCount,
      avgTicket,
      openOrdersCount,
      paymentBreakdown,
      topItems,
      hourlySales: byHour.filter((h, idx) => idx >= 7 && idx <= 22),
    };
  }
}
