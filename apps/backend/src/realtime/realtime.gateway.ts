import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class RealtimeGateway {
  @WebSocketServer()
  server!: Server;

  private lastDisplayCart: unknown = {
    items: [],
    subtotal: 0,
    taxAmount: 0,
    totalDue: 0,
  };

  getLastDisplayCart() {
    return this.lastDisplayCart;
  }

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
    this.lastDisplayCart = payload;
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

  emitOrderServed(orderId: string) {
    this.server?.emit('order.served', { orderId, ts: Date.now() });
  }
}
