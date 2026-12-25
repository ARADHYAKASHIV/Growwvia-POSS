import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PERMISSIONS } from '@growwvia/types';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { ReportsService } from './reports.service';

@Controller('v1/reports')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('summary')
  @RequirePermission(PERMISSIONS.REPORTS_VIEW)
  summary(@Req() req: { user: { branchId: string } }) {
    return this.reportsService.getSummary(req.user.branchId);
  }
}
