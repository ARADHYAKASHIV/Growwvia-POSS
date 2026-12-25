import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { StockMovementType } from '@prisma/client';
import { PERMISSIONS } from '@growwvia/types';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { InventoryService } from './inventory.service';

@Controller('v1/inventory')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('ingredients')
  @RequirePermission(PERMISSIONS.INVENTORY_MANAGE)
  list(@Req() req: { user: { branchId: string } }) {
    return this.inventoryService.listIngredients(req.user.branchId);
  }

  @Get('movements')
  @RequirePermission(PERMISSIONS.INVENTORY_MANAGE)
  movements(@Req() req: { user: { branchId: string } }) {
    return this.inventoryService.listMovements(req.user.branchId);
  }

  @Post('adjust')
  @RequirePermission(PERMISSIONS.INVENTORY_MANAGE)
  adjust(
    @Body()
    body: {
      ingredientId: string;
      type: StockMovementType;
      quantity: number;
      reason?: string;
    },
  ) {
    return this.inventoryService.adjustStock(
      body.ingredientId,
      body.type,
      body.quantity,
      body.reason,
    );
  }
}
