import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { StockMovementType } from '@prisma/client';
import { round2 } from '@growwvia/types';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async listIngredients(branchId: string) {
    return this.prisma.ingredient.findMany({
      where: { branchId },
      orderBy: { name: 'asc' },
    });
  }

  async listMovements(branchId: string) {
    return this.prisma.stockMovement.findMany({
      where: { ingredient: { branchId } },
      orderBy: { createdAt: 'desc' },
      take: 40,
      include: { ingredient: { select: { name: true, unit: true } } },
    });
  }

  async adjustStock(
    ingredientId: string,
    type: StockMovementType,
    quantity: number,
    reason?: string,
  ) {
    if (!(quantity > 0)) throw new BadRequestException('Quantity must be positive');
    const ing = await this.prisma.ingredient.findUnique({ where: { id: ingredientId } });
    if (!ing) throw new NotFoundException('Ingredient not found');

    const delta = type === 'RESTOCK' ? round2(quantity) : round2(-quantity);
    const nextStock = round2(Math.max(0, ing.currentStock + delta));

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.ingredient.update({
        where: { id: ingredientId },
        data: { currentStock: nextStock },
      });
      await tx.stockMovement.create({
        data: {
          ingredientId,
          type,
          delta,
          reason: reason || type,
        },
      });
      return updated;
    });
  }
}
