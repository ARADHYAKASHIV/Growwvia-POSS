import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { TableStatus } from '@prisma/client';
import { PERMISSIONS } from '@growwvia/types';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { TablesService } from './tables.service';

@Controller('v1/tables')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  @Get()
  getFloors(@Req() req: { user: { branchId: string } }) {
    return this.tablesService.getFloorsWithTables(req.user.branchId);
  }

  @Post('floors')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  createFloor(
    @Req() req: { user: { branchId: string } },
    @Body() body: { name: string; sortOrder?: number },
  ) {
    return this.tablesService.createFloor(req.user.branchId, body.name, body.sortOrder);
  }

  @Post()
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  createTable(
    @Body() body: { floorId: string; name: string; capacity?: number; shape?: string },
  ) {
    return this.tablesService.createTable(body);
  }

  @Patch(':id')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  updateTable(
    @Param('id') id: string,
    @Body() body: Partial<{ name: string; capacity: number; shape: string; floorId: string; posX: number; posY: number }>,
  ) {
    return this.tablesService.updateTable(id, body);
  }

  @Delete(':id')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  deleteTable(@Param('id') id: string) {
    return this.tablesService.deleteTable(id);
  }

  @Patch(':id/status')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  updateStatus(@Param('id') id: string, @Body() body: { status: TableStatus }) {
    return this.tablesService.updateTableStatus(id, body.status);
  }

  @Post(':id/rotate-qr')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  rotateQr(@Param('id') id: string) {
    return this.tablesService.rotateQrToken(id);
  }

  @Patch('requests/:requestId/resolve')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  resolveRequest(@Param('requestId') requestId: string) {
    return this.tablesService.resolveTableRequest(requestId);
  }
}
