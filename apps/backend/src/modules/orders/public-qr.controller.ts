import { Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { TableRequestType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { TablesService } from '../tables/tables.service';
import { OrdersService } from './orders.service';

@Controller('v1/public')
export class PublicQrController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tablesService: TablesService,
    private readonly ordersService: OrdersService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Get('display')
  async getDisplayState() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const kots = await this.prisma.kot.findMany({
      where: {
        createdAt: { gte: startOfDay },
        status: { in: ['NEW', 'ACCEPTED', 'PREPARING', 'READY'] },
        order: { status: { not: 'CANCELLED' } },
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            tokenNumber: true,
            guestName: true,
            table: { select: { name: true } },
          },
        },
      },
    });

    const readyMap = new Map<
      string,
      { orderId: string; orderNumber: string; tokenNumber: number | null; tableName: string | null; guestName: string | null }
    >();
    const prepMap = new Map<
      string,
      { orderId: string; orderNumber: string; tokenNumber: number | null; tableName: string | null; guestName: string | null }
    >();

    for (const k of kots) {
      const entry = {
        orderId: k.order.id,
        orderNumber: k.order.orderNumber,
        tokenNumber: k.order.tokenNumber,
        tableName: k.order.table?.name ?? null,
        guestName: k.order.guestName,
      };
      if (k.status === 'READY') {
        if (!readyMap.has(k.orderId)) readyMap.set(k.orderId, entry);
      } else {
        if (!prepMap.has(k.orderId) && !readyMap.has(k.orderId)) prepMap.set(k.orderId, entry);
      }
    }

    return {
      readyTokens: [...readyMap.values()],
      preparingTokens: [...prepMap.values()],
      lastCart: this.realtime.getLastDisplayCart(),
    };
  }

  @Get('qr/:token')
  getMenu(@Param('token') token: string) {
    return this.tablesService.getPublicQrMenu(token);
  }

  @Get('qr/:token/orders/:orderId')
  async getQrOrderStatus(
    @Param('token') token: string,
    @Param('orderId') orderId: string,
  ) {
    const table = await this.prisma.table.findUnique({ where: { qrToken: token } });
    if (!table) throw new NotFoundException('Invalid table QR code');

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tableId: table.id },
      include: {
        branch: { select: { name: true, address: true, phone: true, gstin: true, currency: true } },
        table: { select: { name: true } },
        items: {
          include: {
            modifiers: true,
            menuItem: { select: { prepTimeMinutes: true } },
          },
        },
        payments: true,
        kots: { select: { status: true } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    const prepMinutes = order.items.reduce(
      (max, it) => Math.max(max, it.menuItem?.prepTimeMinutes ?? 5),
      5,
    );
    return {
      ...order,
      prepMinutes,
      kotStatuses: order.kots.map((k) => k.status),
    };
  }

  @Post('qr/:token/request')
  requestService(
    @Param('token') token: string,
    @Body() body: { type: TableRequestType },
  ) {
    return this.tablesService.createTableRequest(token, body.type);
  }

  @Post('qr/:token/orders')
  async placeQrOrder(
    @Param('token') token: string,
    @Body()
    body: {
      guestName?: string;
      notes?: string;
      items: Array<{
        menuItemId: string;
        quantity: number;
        kitchenNote?: string;
        modifierIds?: string[];
      }>;
    },
  ) {
    const table = await this.prisma.table.findUnique({
      where: { qrToken: token },
      include: { floor: true },
    });
    if (!table) throw new NotFoundException('Invalid or expired table QR code');

    return this.ordersService.createOrder(table.floor.branchId, null, {
      type: 'QR_ORDER',
      tableId: table.id,
      guestName: body.guestName,
      notes: body.notes,
      items: body.items,
    });
  }
}
