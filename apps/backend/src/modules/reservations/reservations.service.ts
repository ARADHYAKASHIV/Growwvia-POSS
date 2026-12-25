import { Injectable, NotFoundException } from '@nestjs/common';
import { ReservationStatus, WaitlistStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  listReservations(branchId: string) {
    return this.prisma.reservation.findMany({
      where: { branchId },
      orderBy: { reservedAt: 'asc' },
      include: { table: { select: { id: true, name: true } } },
    });
  }

  async createReservation(
    branchId: string,
    data: {
      tableId?: string;
      guestName: string;
      guestPhone: string;
      guestEmail?: string;
      partySize?: number;
      reservedAt: string;
      depositAmount?: number;
      notes?: string;
    },
  ) {
    const res = await this.prisma.reservation.create({
      data: {
        branchId,
        tableId: data.tableId || null,
        guestName: data.guestName,
        guestPhone: data.guestPhone,
        guestEmail: data.guestEmail || null,
        partySize: data.partySize ?? 2,
        reservedAt: new Date(data.reservedAt),
        depositAmount: data.depositAmount ?? 0,
        notes: data.notes,
      },
      include: { table: { select: { id: true, name: true } } },
    });
    if (data.tableId) {
      await this.prisma.table.update({
        where: { id: data.tableId },
        data: { status: 'RESERVED' },
      });
      this.realtime.emitTableUpdated(data.tableId);
    }
    return res;
  }

  async updateReservationStatus(id: string, status: ReservationStatus, tableId?: string) {
    const existing = await this.prisma.reservation.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Reservation not found');

    const assignedTableId = tableId ?? existing.tableId;
    const updated = await this.prisma.reservation.update({
      where: { id },
      data: { status, tableId: assignedTableId },
      include: { table: { select: { id: true, name: true } } },
    });

    if (assignedTableId) {
      if (status === 'SEATED') {
        await this.prisma.table.update({
          where: { id: assignedTableId },
          data: { status: 'OCCUPIED', occupiedAt: new Date() },
        });
      } else if (status === 'CANCELLED' || status === 'NO_SHOW' || status === 'COMPLETED') {
        await this.prisma.table.update({
          where: { id: assignedTableId },
          data: { status: 'AVAILABLE', occupiedAt: null },
        });
      }
      this.realtime.emitTableUpdated(assignedTableId);
    }
    return updated;
  }

  listWaitlist(branchId: string) {
    return this.prisma.waitlistEntry.findMany({
      where: { branchId },
      orderBy: { createdAt: 'asc' },
    });
  }

  createWaitlistEntry(
    branchId: string,
    data: { guestName: string; guestPhone: string; partySize?: number; quotedWaitMinutes?: number; notes?: string },
  ) {
    return this.prisma.waitlistEntry.create({
      data: {
        branchId,
        guestName: data.guestName,
        guestPhone: data.guestPhone,
        partySize: data.partySize ?? 2,
        quotedWaitMinutes: data.quotedWaitMinutes ?? 15,
        notes: data.notes,
      },
    });
  }

  async updateWaitlistStatus(id: string, status: WaitlistStatus, tableId?: string) {
    const entry = await this.prisma.waitlistEntry.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Waitlist entry not found');
    const updated = await this.prisma.waitlistEntry.update({
      where: { id },
      data: { status },
    });
    if (status === 'SEATED' && tableId) {
      await this.prisma.table.update({
        where: { id: tableId },
        data: { status: 'OCCUPIED', occupiedAt: new Date() },
      });
      this.realtime.emitTableUpdated(tableId);
    }
    return updated;
  }
}
