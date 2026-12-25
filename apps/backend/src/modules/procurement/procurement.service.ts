import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { round2 } from '@growwvia/types';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ProcurementService {
  constructor(private readonly prisma: PrismaService) {}

  listSuppliers(branchId: string) {
    return this.prisma.supplier.findMany({
      where: { branchId },
      orderBy: { name: 'asc' },
    });
  }

  createSupplier(
    branchId: string,
    data: { name: string; phone?: string; email?: string; notes?: string },
  ) {
    return this.prisma.supplier.create({
      data: { branchId, ...data },
    });
  }

  listPurchaseOrders(branchId: string) {
    return this.prisma.purchaseOrder.findMany({
      where: { branchId },
      orderBy: { createdAt: 'desc' },
      include: { supplier: true, items: true },
    });
  }

  async createPurchaseOrder(
    branchId: string,
    data: {
      supplierId: string;
      items: Array<{ ingredientId: string; quantity: number; unitCost: number }>;
    },
  ) {
    const ingIds = data.items.map((i) => i.ingredientId);
    const ings = await this.prisma.ingredient.findMany({ where: { id: { in: ingIds } } });
    const ingMap = new Map(ings.map((i) => [i.id, i]));

    const resolved = data.items.map((i) => {
      const ing = ingMap.get(i.ingredientId);
      if (!ing) throw new NotFoundException(`Ingredient ${i.ingredientId} not found`);
      return {
        ingredientId: ing.id,
        name: ing.name,
        unit: ing.unit,
        quantity: i.quantity,
        unitCost: i.unitCost,
      };
    });

    const totalCost = resolved.reduce((s, i) => round2(s + i.quantity * i.unitCost), 0);

    return this.prisma.purchaseOrder.create({
      data: {
        poNumber: `PO-${Date.now().toString().slice(-6)}`,
        branchId,
        supplierId: data.supplierId,
        status: 'ORDERED',
        totalCost,
        items: { create: resolved },
      },
      include: { supplier: true, items: true },
    });
  }

  async receivePurchaseOrder(poId: string) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id: poId },
      include: { items: true },
    });
    if (!po) throw new NotFoundException('Purchase order not found');
    if (po.status === 'RECEIVED') throw new ConflictException('PO already received');

    return this.prisma.$transaction(async (tx) => {
      for (const item of po.items) {
        await tx.ingredient.update({
          where: { id: item.ingredientId },
          data: {
            currentStock: { increment: item.quantity },
            costPerUnit: item.unitCost,
          },
        });
        await tx.stockMovement.create({
          data: {
            ingredientId: item.ingredientId,
            type: 'RESTOCK',
            delta: item.quantity,
            reason: `GRN for ${po.poNumber}`,
          },
        });
      }
      return tx.purchaseOrder.update({
        where: { id: poId },
        data: { status: 'RECEIVED', receivedAt: new Date() },
        include: { supplier: true, items: true },
      });
    });
  }
}
