import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PERMISSIONS } from '@growwvia/types';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { StaffService } from './staff.service';

@Controller('v1/staff')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class StaffController {
  constructor(private readonly service: StaffService) {}

  @Get()
  @RequirePermission(PERMISSIONS.SETTINGS_MANAGE)
  list(@Req() req: { user: { branchId: string } }) {
    return this.service.listStaff(req.user.branchId);
  }

  @Get('roles')
  @RequirePermission(PERMISSIONS.SETTINGS_MANAGE)
  roles() {
    return this.service.listRoles();
  }

  @Post()
  @RequirePermission(PERMISSIONS.SETTINGS_MANAGE)
  create(
    @Req() req: { user: { branchId: string } },
    @Body()
    body: { name: string; email: string; password: string; pin?: string; roleId: string },
  ) {
    return this.service.createStaff(req.user.branchId, body);
  }

  @Patch(':id/toggle')
  @RequirePermission(PERMISSIONS.SETTINGS_MANAGE)
  toggle(@Param('id') id: string) {
    return this.service.toggleActive(id);
  }
}
