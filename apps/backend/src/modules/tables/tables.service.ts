import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TableRequestType, TableStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Injectable()
export class TablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async getFloorsWithTables(branchId: string) {
    return this.prisma.floor.findMany({
      where: { branchId },
      orderBy: { sortOrder: 'asc' },
      include: {
        tables: {
          orderBy: { name: 'asc' },
          include: {
            orders: {
              where: { status: 'OPEN' },
              select: {
                id: true,
                orderNumber: true,
                totalAmount: true,
                acceptance: true,
                createdAt: true,
              },
            },
            requests: {
              where: { resolved: false },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
    });
  }

  async createFloor(branchId: string, name: string, sortOrder = 10) {
    return this.prisma.floor.create({
      data: { branchId, name, sortOrder },
    });
  }

  async createTable(data: {
    floorId: string;
    name: string;
    capacity?: number;
    shape?: string;
  }) {
    const qrToken = `gw-${randomBytes(4).toString('hex')}`;
    const created = await this.prisma.table.create({
      data: {
        floorId: data.floorId,
        name: data.name,
        capacity: data.capacity ?? 4,
        shape: data.shape ?? 'square',
        qrToken,
      },
    });
    this.realtime.emitTableUpdated(created.id);
    return created;
  }

  async updateTable(
    id: string,
    data: Partial<{ name: string; capacity: number; shape: string; floorId: string; posX: number; posY: number }>,
  ) {
    const table = await this.prisma.table.findUnique({ where: { id } });
    if (!table) throw new NotFoundException('Table not found');
    const updated = await this.prisma.table.update({ where: { id }, data });
    this.realtime.emitTableUpdated(id);
    return updated;
  }

  async deleteTable(id: string) {
    const openOrders = await this.prisma.order.count({
      where: { tableId: id, status: 'OPEN' },
    });
    if (openOrders > 0) {
      throw new ConflictException('Cannot delete a table with an open order');
    }
    await this.prisma.table.delete({ where: { id } });
    this.realtime.emitTableUpdated(id);
    return { ok: true };
  }

  async createTableRequest(token: string, type: TableRequestType) {
    const table = await this.prisma.table.findUnique({ where: { qrToken: token } });
    if (!table) throw new NotFoundException('Invalid table QR code');
    const req = await this.prisma.tableRequest.create({
      data: { tableId: table.id, type },
    });
    this.realtime.emitTableUpdated(table.id);
    return req;
  }

  async resolveTableRequest(requestId: string) {
    const req = await this.prisma.tableRequest.update({
      where: { id: requestId },
      data: { resolved: true, resolvedAt: new Date() },
    });
    this.realtime.emitTableUpdated(req.tableId);
    return req;
  }

  async updateTableStatus(tableId: string, status: TableStatus) {
    const table = await this.prisma.table.findUnique({ where: { id: tableId } });
    if (!table) throw new NotFoundException('Table not found');
    const updated = await this.prisma.table.update({
      where: { id: tableId },
      data: {
        status,
        occupiedAt: status === 'OCCUPIED' ? table.occupiedAt ?? new Date() : null,
      },
    });
    this.realtime.emitTableUpdated(tableId);
    return updated;
  }

  async rotateQrToken(tableId: string) {
    const table = await this.prisma.table.findUnique({ where: { id: tableId } });
    if (!table) throw new NotFoundException('Table not found');
    const qrToken = `gw-${randomBytes(4).toString('hex')}`;
    return this.prisma.table.update({
      where: { id: tableId },
      data: { qrToken },
    });
  }

  async getPublicQrMenu(token: string) {
    const table = await this.prisma.table.findUnique({
      where: { qrToken: token },
      include: { floor: { include: { branch: true } } },
    });
    if (!table) throw new NotFoundException('Invalid or expired table QR code');

    const categories = await this.prisma.menuCategory.findMany({
      where: { branchId: table.floor.branchId },
      orderBy: { sortOrder: 'asc' },
      include: {
        items: {
          where: { isAvailable: true },
          orderBy: { name: 'asc' },
          include: { modifierGroups: { include: { modifiers: true } } },
        },
      },
    });

    return {
      branch: {
        name: table.floor.branch.name,
        currency: table.floor.branch.currency,
      },
      table: {
        id: table.id,
        name: table.name,
        floorName: table.floor.name,
      },
      categories,
    };
  }
}
