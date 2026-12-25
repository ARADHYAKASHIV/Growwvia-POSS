import { Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { TableRequestType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TablesService } from '../tables/tables.service';
import { OrdersService } from './orders.service';

@Controller('v1/public/qr')
export class PublicQrController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tablesService: TablesService,
    private readonly ordersService: OrdersService,
  ) {}

  @Get(':token')
  getMenu(@Param('token') token: string) {
    return this.tablesService.getPublicQrMenu(token);
  }

  @Post(':token/request')
  requestService(
    @Param('token') token: string,
    @Body() body: { type: TableRequestType },
  ) {
    return this.tablesService.createTableRequest(token, body.type);
  }

  @Post(':token/orders')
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
