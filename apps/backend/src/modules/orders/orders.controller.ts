import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PERMISSIONS } from '@growwvia/types';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { OrdersService } from './orders.service';

@Controller('v1/orders')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Post('display-sync')
  displaySync(@Body() body: unknown) {
    this.realtime.emitDisplayCart(body);
    return { ok: true };
  }

  @Get()
  list(
    @Req() req: { user: { branchId: string } },
    @Query('status') status?: 'OPEN' | 'PAID' | 'CANCELLED',
  ) {
    return this.ordersService.listOrders(req.user.branchId, status);
  }

  @Post()
  @RequirePermission(PERMISSIONS.POS_ORDER)
  create(
    @Req() req: { user: { id: string; branchId: string } },
    @Body() body: unknown,
  ) {
    return this.ordersService.createOrder(req.user.branchId, req.user.id, body);
  }

  @Post(':id/items')
  @RequirePermission(PERMISSIONS.POS_ORDER)
  addItems(@Param('id') id: string, @Body() body: unknown) {
    return this.ordersService.addItemsToOrder(id, body);
  }

  @Post(':id/accept')
  @RequirePermission(PERMISSIONS.ORDERS_ACCEPT)
  accept(@Param('id') id: string) {
    return this.ordersService.acceptOrder(id);
  }

  @Post(':id/bill-preview')
  @RequirePermission(PERMISSIONS.POS_ORDER)
  billPreview(@Param('id') id: string, @Body() body: unknown) {
    return this.ordersService.billPreview(id, body);
  }

  @Post(':id/checkout')
  @RequirePermission(PERMISSIONS.BILLS_PRINT)
  checkout(@Param('id') id: string, @Body() body: unknown) {
    return this.ordersService.checkout(id, body);
  }

  @Post(':id/cancel')
  @RequirePermission(PERMISSIONS.ORDERS_CANCEL)
  cancel(@Param('id') id: string, @Body() body: { reason?: string }) {
    return this.ordersService.cancelOrder(id, body?.reason);
  }

  @Get(':id/receipt')
  receipt(@Param('id') id: string) {
    return this.ordersService.getReceipt(id);
  }

  @Post(':id/buzz')
  async buzzGuest(@Param('id') id: string) {
    const order = await this.ordersService.getReceipt(id);
    this.realtime.emitOrderReady({
      orderId: order.id,
      orderNumber: order.orderNumber,
      tokenNumber: order.tokenNumber,
      tableName: order.table?.name ?? null,
      guestName: order.guestName,
    });
    return { ok: true };
  }

  @Post(':id/split')
  @RequirePermission(PERMISSIONS.POS_ORDER)
  split(@Param('id') id: string, @Body() body: { itemIds: string[] }) {
    return this.ordersService.splitOrder(id, body.itemIds);
  }

  @Post(':id/transfer-table')
  @RequirePermission(PERMISSIONS.TABLES_MANAGE)
  transferTable(@Param('id') id: string, @Body() body: { tableId: string }) {
    return this.ordersService.transferTable(id, body.tableId);
  }

  @Post(':id/merge')
  @RequirePermission(PERMISSIONS.POS_ORDER)
  merge(@Param('id') id: string, @Body() body: { sourceOrderId: string }) {
    return this.ordersService.mergeOrders(id, body.sourceOrderId);
  }

  @Post(':id/refund')
  @RequirePermission(PERMISSIONS.BILLS_PRINT)
  refund(@Param('id') id: string, @Body() body: { amount: number; reason: string }) {
    return this.ordersService.refundOrder(id, body.amount, body.reason);
  }
}
