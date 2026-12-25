import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ReservationStatus, WaitlistStatus } from '@prisma/client';
import { PERMISSIONS } from '@growwvia/types';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { ReservationsService } from './reservations.service';

@Controller('v1')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ReservationsController {
  constructor(private readonly service: ReservationsService) {}

  @Get('reservations')
  listReservations(@Req() req: { user: { branchId: string } }) {
    return this.service.listReservations(req.user.branchId);
  }

  @Post('reservations')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  createReservation(
    @Req() req: { user: { branchId: string } },
    @Body()
    body: {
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
    return this.service.createReservation(req.user.branchId, body);
  }

  @Patch('reservations/:id/status')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  updateReservationStatus(
    @Param('id') id: string,
    @Body() body: { status: ReservationStatus; tableId?: string },
  ) {
    return this.service.updateReservationStatus(id, body.status, body.tableId);
  }

  @Get('waitlist')
  listWaitlist(@Req() req: { user: { branchId: string } }) {
    return this.service.listWaitlist(req.user.branchId);
  }

  @Post('waitlist')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  createWaitlist(
    @Req() req: { user: { branchId: string } },
    @Body()
    body: {
      guestName: string;
      guestPhone: string;
      partySize?: number;
      quotedWaitMinutes?: number;
      notes?: string;
    },
  ) {
    return this.service.createWaitlistEntry(req.user.branchId, body);
  }

  @Patch('waitlist/:id/status')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  updateWaitlistStatus(
    @Param('id') id: string,
    @Body() body: { status: WaitlistStatus; tableId?: string },
  ) {
    return this.service.updateWaitlistStatus(id, body.status, body.tableId);
  }
}
