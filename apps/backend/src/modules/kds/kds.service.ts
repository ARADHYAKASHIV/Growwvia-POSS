import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { KotStatus } from '@prisma/client';
import { canTransitionKot, type KotStatus as SharedKotStatus } from '@growwvia/types';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Injectable()
export class KdsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async getLiveKots(branchId: string, station?: string) {
    return this.prisma.kot.findMany({
      where: {
        order: { branchId },
        status: { in: ['NEW', 'ACCEPTED', 'PREPARING', 'READY'] },
        ...(station && station !== 'ALL' ? { station } : {}),
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            tokenNumber: true,
            type: true,
            guestName: true,
            notes: true,
            table: { select: { name: true } },
          },
        },
        items: {
          include: {
            orderItem: {
              include: { modifiers: true },
            },
          },
        },
      },
    });
  }

  async transitionKot(kotId: string, nextStatus: KotStatus, expectedStatus?: KotStatus) {
    const kot = await this.prisma.kot.findUnique({ where: { id: kotId } });
    if (!kot) throw new NotFoundException('KOT not found');

    if (expectedStatus && kot.status !== expectedStatus) {
      throw new ConflictException(`KOT already moved to ${kot.status}`);
    }
    if (kot.status === nextStatus) return kot;

    if (!canTransitionKot(kot.status as SharedKotStatus, nextStatus as SharedKotStatus)) {
      throw new BadRequestException(`Cannot move KOT from ${kot.status} to ${nextStatus}`);
    }

    const res = await this.prisma.kot.updateMany({
      where: { id: kotId, status: kot.status },
      data: { status: nextStatus },
    });
    if (res.count === 0) {
      throw new ConflictException('KOT was updated concurrently');
    }

    this.realtime.emitKotUpdated(kotId);
    if (nextStatus === 'READY') {
      const fullOrder = await this.prisma.order.findUnique({
        where: { id: kot.orderId },
        select: {
          id: true,
          orderNumber: true,
          tokenNumber: true,
          guestName: true,
          table: { select: { name: true } },
        },
      });
      if (fullOrder) {
        this.realtime.emitOrderReady({
          orderId: fullOrder.id,
          orderNumber: fullOrder.orderNumber,
          tokenNumber: fullOrder.tokenNumber,
          tableName: fullOrder.table?.name ?? null,
          guestName: fullOrder.guestName,
        });
      }
    } else if (nextStatus === 'SERVED') {
      this.realtime.emitOrderServed(kot.orderId);
    }
    return this.prisma.kot.findUnique({ where: { id: kotId } });
  }

  async togglePriority(kotId: string) {
    const kot = await this.prisma.kot.findUnique({ where: { id: kotId } });
    if (!kot) throw new NotFoundException('KOT not found');
    const updated = await this.prisma.kot.update({
      where: { id: kotId },
      data: { priority: !kot.priority },
    });
    this.realtime.emitKotUpdated(kotId);
    return updated;
  }
}
