import { Body, Controller, Get, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { KotStatus } from '@prisma/client';
import { PERMISSIONS } from '@growwvia/types';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { KdsService } from './kds.service';

@Controller('v1/kds')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class KdsController {
  constructor(private readonly kdsService: KdsService) {}

  @Get('kots')
  @RequirePermission(PERMISSIONS.KDS_MANAGE)
  list(
    @Req() req: { user: { branchId: string } },
    @Query('station') station?: string,
  ) {
    return this.kdsService.getLiveKots(req.user.branchId, station);
  }

  @Patch('kots/:id/status')
  @RequirePermission(PERMISSIONS.KDS_MANAGE)
  transition(
    @Param('id') id: string,
    @Body() body: { status: KotStatus; expectedStatus?: KotStatus },
  ) {
    return this.kdsService.transitionKot(id, body.status, body.expectedStatus);
  }

  @Patch('kots/:id/priority')
  @RequirePermission(PERMISSIONS.KDS_MANAGE)
  togglePriority(@Param('id') id: string) {
    return this.kdsService.togglePriority(id);
  }
}
