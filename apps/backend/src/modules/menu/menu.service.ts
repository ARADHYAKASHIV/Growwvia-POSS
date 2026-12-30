import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  async getFullMenu(branchId: string) {
    const [categories, modifierGroups] = await Promise.all([
      this.prisma.menuCategory.findMany({
        where: { branchId },
        orderBy: { sortOrder: 'asc' },
        include: {
          items: {
            orderBy: { name: 'asc' },
            include: {
              modifierGroups: {
                include: { modifiers: true },
              },
              recipeItems: {
                include: {
                  ingredient: { select: { id: true, name: true, unit: true, costPerUnit: true } },
                },
              },
            },
          },
        },
      }),
      this.prisma.modifierGroup.findMany({
        include: { modifiers: true },
      }),
    ]);

    const enrichedCategories = categories.map((cat) => ({
      ...cat,
      items: cat.items.map((item) => {
        const foodCost = Math.round(
          item.recipeItems.reduce(
            (s, r) => s + r.quantity * r.ingredient.costPerUnit,
            0,
          ) * 100,
        ) / 100;
        const marginPercent =
          item.price > 0 && foodCost > 0
            ? Math.round(((item.price - foodCost) / item.price) * 1000) / 10
            : null;
        return { ...item, foodCost, marginPercent };
      }),
    }));

    return { categories: enrichedCategories, modifierGroups };
  }

  async createCategory(branchId: string, name: string, sortOrder = 10) {
    return this.prisma.menuCategory.create({
      data: { branchId, name, sortOrder },
    });
  }

  async createItem(data: {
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
  }) {
    return this.prisma.menuItem.create({
      data: {
        categoryId: data.categoryId,
        name: data.name,
        description: data.description,
        price: data.price,
        taxRatePercent: data.taxRatePercent ?? 5,
        kitchenStation: data.kitchenStation ?? 'Espresso Bar',
        isVeg: data.isVeg ?? true,
        isCombo: data.isCombo ?? false,
        comboSummary: data.comboSummary,
        prepTimeMinutes: data.prepTimeMinutes ?? 5,
        modifierGroups: data.modifierGroupIds?.length
          ? { connect: data.modifierGroupIds.map((id) => ({ id })) }
          : undefined,
      },
      include: { modifierGroups: { include: { modifiers: true } } },
    });
  }

  async updateItem(
    id: string,
    data: Partial<{
      name: string;
      description: string;
      price: number;
      isAvailable: boolean;
      kitchenStation: string;
      isVeg: boolean;
    }>,
  ) {
    const existing = await this.prisma.menuItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Menu item not found');
    return this.prisma.menuItem.update({
      where: { id },
      data,
      include: { modifierGroups: { include: { modifiers: true } } },
    });
  }

  async setItemRecipe(
    menuItemId: string,
    items: Array<{ ingredientId: string; quantity: number }>,
  ) {
    const existing = await this.prisma.menuItem.findUnique({ where: { id: menuItemId } });
    if (!existing) throw new NotFoundException('Menu item not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.recipeIngredient.deleteMany({ where: { menuItemId } });
      if (items.length > 0) {
        await tx.recipeIngredient.createMany({
          data: items.map((i) => ({
            menuItemId,
            ingredientId: i.ingredientId,
            quantity: i.quantity,
          })),
        });
      }
    });

    return this.prisma.menuItem.findUnique({
      where: { id: menuItemId },
      include: {
        recipeItems: {
          include: {
            ingredient: { select: { id: true, name: true, unit: true, costPerUnit: true } },
          },
        },
      },
    });
  }
}
