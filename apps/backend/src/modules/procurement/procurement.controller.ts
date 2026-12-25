import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PERMISSIONS } from '@growwvia/types';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { ProcurementService } from './procurement.service';

@Controller('v1/procurement')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ProcurementController {
  constructor(private readonly service: ProcurementService) {}

  @Get('suppliers')
  @RequirePermission(PERMISSIONS.INVENTORY_MANAGE)
  listSuppliers(@Req() req: { user: { branchId: string } }) {
    return this.service.listSuppliers(req.user.branchId);
  }

  @Post('suppliers')
  @RequirePermission(PERMISSIONS.INVENTORY_MANAGE)
  createSupplier(
    @Req() req: { user: { branchId: string } },
    @Body() body: { name: string; phone?: string; email?: string; notes?: string },
  ) {
    return this.service.createSupplier(req.user.branchId, body);
  }

  @Get('purchase-orders')
  @RequirePermission(PERMISSIONS.INVENTORY_MANAGE)
  listPOs(@Req() req: { user: { branchId: string } }) {
    return this.service.listPurchaseOrders(req.user.branchId);
  }

  @Post('purchase-orders')
  @RequirePermission(PERMISSIONS.INVENTORY_MANAGE)
  createPO(
    @Req() req: { user: { branchId: string } },
    @Body()
    body: {
      supplierId: string;
      items: Array<{ ingredientId: string; quantity: number; unitCost: number }>;
    },
  ) {
    return this.service.createPurchaseOrder(req.user.branchId, body);
  }

  @Post('purchase-orders/:id/receive')
  @RequirePermission(PERMISSIONS.INVENTORY_MANAGE)
  receivePO(@Param('id') id: string) {
    return this.service.receivePurchaseOrder(id);
  }
}
