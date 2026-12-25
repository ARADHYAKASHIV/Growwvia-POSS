import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PERMISSIONS } from '@growwvia/types';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { CrmService } from './crm.service';

@Controller('v1')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CrmController {
  constructor(private readonly crmService: CrmService) {}

  @Get('customers')
  listCustomers(@Req() req: { user: { branchId: string } }) {
    return this.crmService.listCustomers(req.user.branchId);
  }

  @Post('customers')
  @RequirePermission(PERMISSIONS.POS_ORDER)
  createCustomer(
    @Req() req: { user: { branchId: string } },
    @Body() body: { name: string; phone: string; email?: string; notes?: string },
  ) {
    return this.crmService.createCustomer(req.user.branchId, body);
  }

  @Get('coupons')
  listCoupons(@Req() req: { user: { branchId: string } }) {
    return this.crmService.listCoupons(req.user.branchId);
  }

  @Post('coupons')
  @RequirePermission(PERMISSIONS.SETTINGS_MANAGE)
  createCoupon(
    @Req() req: { user: { branchId: string } },
    @Body() body: { code: string; type: 'PERCENT' | 'FIXED'; value: number; minOrder?: number },
  ) {
    return this.crmService.createCoupon(req.user.branchId, body);
  }

  @Get('coupons/validate')
  validateCoupon(
    @Req() req: { user: { branchId: string } },
    @Query('code') code: string,
    @Query('subtotal') subtotal: string,
  ) {
    return this.crmService.validateCoupon(req.user.branchId, code || '', Number(subtotal || 0));
  }

  @Get('gift-cards')
  listGiftCards(@Req() req: { user: { branchId: string } }) {
    return this.crmService.listGiftCards(req.user.branchId);
  }

  @Post('gift-cards')
  @RequirePermission(PERMISSIONS.BILLS_PRINT)
  createGiftCard(
    @Req() req: { user: { branchId: string } },
    @Body() body: { balance: number; code?: string },
  ) {
    return this.crmService.createGiftCard(req.user.branchId, body.balance, body.code);
  }

  @Post('customers/:id/coffee-pass/topup')
  @RequirePermission(PERMISSIONS.POS_ORDER)
  topupPass(@Param('id') id: string, @Body() body: { cups?: number }) {
    return this.crmService.topupCoffeePass(id, body.cups ?? 10);
  }

  @Post('customers/:id/coffee-pass/redeem')
  @RequirePermission(PERMISSIONS.POS_ORDER)
  redeemPass(@Param('id') id: string) {
    return this.crmService.redeemCoffeePass(id);
  }

  @Get('happy-hour')
  getHappyHour(@Req() req: { user: { branchId: string } }) {
    return this.crmService.getHappyHour(req.user.branchId);
  }

  @Patch('happy-hour')
  @RequirePermission(PERMISSIONS.SETTINGS_MANAGE)
  updateHappyHour(
    @Req() req: { user: { branchId: string } },
    @Body()
    body: Partial<{
      happyHourEnabled: boolean;
      happyHourStart: string;
      happyHourEnd: string;
      happyHourPercent: number;
    }>,
  ) {
    return this.crmService.updateHappyHour(req.user.branchId, body);
  }

  @Get('cash-shifts/current')
  currentShift(@Req() req: { user: { branchId: string } }) {
    return this.crmService.getCurrentCashShift(req.user.branchId);
  }

  @Get('cash-shifts/history')
  shiftHistory(@Req() req: { user: { branchId: string } }) {
    return this.crmService.listCashShifts(req.user.branchId);
  }

  @Post('cash-shifts/open')
  @RequirePermission(PERMISSIONS.BILLS_PRINT)
  openShift(
    @Req() req: { user: { branchId: string; name: string } },
    @Body() body: { openingFloat: number },
  ) {
    return this.crmService.openCashShift(req.user.branchId, req.user.name, body.openingFloat ?? 0);
  }

  @Post('cash-shifts/close')
  @RequirePermission(PERMISSIONS.BILLS_PRINT)
  closeShift(
    @Req() req: { user: { branchId: string; name: string } },
    @Body() body: { countedCash: number; notes?: string },
  ) {
    return this.crmService.closeCashShift(req.user.branchId, req.user.name, body.countedCash, body.notes);
  }
}
