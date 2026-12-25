import { Module } from '@nestjs/common';
import { TablesModule } from '../tables/tables.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { PublicQrController } from './public-qr.controller';

@Module({
  imports: [TablesModule],
  controllers: [OrdersController, PublicQrController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
