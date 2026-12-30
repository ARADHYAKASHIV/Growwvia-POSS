import { Body, Controller, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PERMISSIONS } from '@growwvia/types';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { MenuService } from './menu.service';

@Controller('v1/menu')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  @Get()
  getMenu(@Req() req: { user: { branchId: string } }) {
    return this.menuService.getFullMenu(req.user.branchId);
  }

  @Post('categories')
  @RequirePermission(PERMISSIONS.MENU_MANAGE)
  createCategory(
    @Req() req: { user: { branchId: string } },
    @Body() body: { name: string; sortOrder?: number },
  ) {
    return this.menuService.createCategory(req.user.branchId, body.name, body.sortOrder);
  }

  @Post('items')
  @RequirePermission(PERMISSIONS.MENU_MANAGE)
  createItem(
    @Body()
    body: {
      categoryId: string;
      name: string;
      description?: string;
      price: number;
      taxRatePercent?: number;
      kitchenStation?: string;
      isVeg?: boolean;
      isCombo?: boolean;
      comboSummary?: string;
      prepTimeMinutes?: number;
      modifierGroupIds?: string[];
    },
  ) {
    return this.menuService.createItem(body);
  }

  @Patch('items/:id')
  @RequirePermission(PERMISSIONS.MENU_MANAGE)
  updateItem(
    @Param('id') id: string,
    @Body()
    body: Partial<{
      name: string;
      description: string;
      price: number;
      isAvailable: boolean;
      kitchenStation: string;
      isVeg: boolean;
    }>,
  ) {
    return this.menuService.updateItem(id, body);
  }

  @Put('items/:id/recipe')
  @RequirePermission(PERMISSIONS.MENU_MANAGE)
  setRecipe(
    @Param('id') id: string,
    @Body() body: { items: Array<{ ingredientId: string; quantity: number }> },
  ) {
    return this.menuService.setItemRecipe(id, body.items ?? []);
  }
}
