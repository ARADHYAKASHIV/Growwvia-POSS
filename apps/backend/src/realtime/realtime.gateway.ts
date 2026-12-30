import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    credentials: true,
  },
})
export class RealtimeGateway {
  @WebSocketServer()
  server!: Server;

  emitOrderUpdated(orderId: string, event = 'order.updated') {
    this.server?.emit(event, { orderId, ts: Date.now() });
  }

  emitKotUpdated(kotId: string, event = 'kot.updated') {
    this.server?.emit(event, { kotId, ts: Date.now() });
  }

  emitTableUpdated(tableId: string) {
    this.server?.emit('table.updated', { tableId, ts: Date.now() });
  }

  emitDisplayCart(payload: unknown) {
    this.server?.emit('display.cart', payload);
  }

  emitOrderReady(payload: {
    orderId: string;
    orderNumber: string;
    tokenNumber: number | null;
    tableName?: string | null;
    guestName?: string | null;
  }) {
    this.server?.emit('order.ready', { ...payload, ts: Date.now() });
  }
}
