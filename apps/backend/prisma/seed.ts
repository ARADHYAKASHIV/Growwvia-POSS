
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PERMISSIONS } from '@growwvia/types';

const prisma = new PrismaClient();

async function seedExtraDishes(branchId: string) {
  const categories = await prisma.menuCategory.findMany({ where: { branchId } });
  const byName = new Map(categories.map((c) => [c.name, c]));

  let catCombos = byName.get('Café Combos & Plates');
  if (!catCombos) {
    catCombos = await prisma.menuCategory.create({
      data: { branchId, name: 'Café Combos & Plates', sortOrder: 5 },
    });
    byName.set(catCombos.name, catCombos);
  }

  const extras: Array<{
    category: string;
    name: string;
    description: string;
    price: number;
    kitchenStation: string;
    isVeg: boolean;
    prepTimeMinutes: number;
    isCombo?: boolean;
    comboSummary?: string;
  }> = [
    {
      category: 'Specialty Coffee',
      name: 'Cappuccino Classico',
      description: 'Double espresso topped with velvety micro-foam and raw cacao dust',
      price: 215,
      kitchenStation: 'Espresso Bar',
      isVeg: true,
      prepTimeMinutes: 4,
    },
    {
      category: 'Specialty Coffee',
      name: 'Salted Caramel Macchiato',
      description: 'Steamed milk marked with espresso and house-burnt sea-salt caramel',
      price: 265,
      kitchenStation: 'Espresso Bar',
      isVeg: true,
      prepTimeMinutes: 5,
    },
    {
      category: 'Cold Brew & Coolers',
      name: 'Iced Vietnamese Shaken',
      description: 'Dark roast shaken hard over ice with sweetened condensed milk',
      price: 255,
      kitchenStation: 'Espresso Bar',
      isVeg: true,
      prepTimeMinutes: 4,
    },
    {
      category: 'Cold Brew & Coolers',
      name: 'Berry Hibiscus Fizz',
      description: 'Chilled hibiscus tea, muddled strawberries, lime zest, sparkling soda',
      price: 235,
      kitchenStation: 'Espresso Bar',
      isVeg: true,
      prepTimeMinutes: 3,
    },
    {
      category: 'Artisanal Bakery',
      name: 'Classic Butter Croissant',
      description: '27-layer French cultured butter laminated pastry, baked golden crisp',
      price: 195,
      kitchenStation: 'Bakery Counter',
      isVeg: true,
      prepTimeMinutes: 2,
    },
    {
      category: 'Artisanal Bakery',
      name: 'Espresso Tiramisu',
      description: 'Whipped mascarpone cream over savoiardi soaked in single-origin espresso',
      price: 340,
      kitchenStation: 'Bakery Counter',
      isVeg: true,
      prepTimeMinutes: 3,
    },
    {
      category: 'All-Day Brunch',
      name: 'Crispy Chicken Pesto Panini',
      description: 'Herb-grilled chicken, basil pesto, fresh mozzarella, sun-dried tomatoes',
      price: 445,
      kitchenStation: 'Hot Kitchen',
      isVeg: false,
      prepTimeMinutes: 11,
    },
    {
      category: 'All-Day Brunch',
      name: 'Smoked Salmon Bagel',
      description: 'Dill cream cheese, capers, pickled shallots on toasted sesame bagel',
      price: 495,
      kitchenStation: 'Hot Kitchen',
      isVeg: false,
      prepTimeMinutes: 8,
    },
    {
      category: 'All-Day Brunch',
      name: 'Pesto Burrata Bowl',
      description: 'Creamy burrata, heirloom cherry tomatoes, basil oil, sourdough soldiers',
      price: 460,
      kitchenStation: 'Hot Kitchen',
      isVeg: true,
      prepTimeMinutes: 9,
    },
    {
      category: 'Café Combos & Plates',
      name: 'Barista Breakfast Combo',
      description: 'Any Flat White or Cappuccino paired with a warm Classic Butter Croissant',
      price: 375,
      kitchenStation: 'Espresso Bar',
      isVeg: true,
      prepTimeMinutes: 6,
      isCombo: true,
      comboSummary: 'Coffee + Butter Croissant',
    },
    {
      category: 'Café Combos & Plates',
      name: 'Brunch for Two Combo',
      description: 'Smashed Avocado Sourdough, Chicken Pesto Panini & 2 Iced Cold Brews',
      price: 990,
      kitchenStation: 'Hot Kitchen',
      isVeg: false,
      prepTimeMinutes: 14,
      isCombo: true,
      comboSummary: '2 Mains + 2 Cold Brews',
    },
  ];

  for (const item of extras) {
    const cat = byName.get(item.category);
    if (!cat) continue;
    const exists = await prisma.menuItem.findFirst({
      where: { categoryId: cat.id, name: item.name },
    });
    if (!exists) {
      await prisma.menuItem.create({
        data: {
          categoryId: cat.id,
          name: item.name,
          description: item.description,
          price: item.price,
          taxRatePercent: 5,
          kitchenStation: item.kitchenStation,
          isVeg: item.isVeg,
          prepTimeMinutes: item.prepTimeMinutes,
          isCombo: item.isCombo ?? false,
          comboSummary: item.comboSummary ?? null,
        },
      });
    }
  }
}

async function main() {
  const existing = await prisma.branch.findFirst();
  if (existing) {
    await seedExtraDishes(existing.id);
    console.log('Growwvia seed already present; ensured extra dishes exist.');
    return;
  }

  const branch = await prisma.branch.create({
    data: {
      name: 'Growwvia Café & Bistro — Flagship',
      address: '42 Roastery Lane, Indiranagar, Bengaluru',
      phone: '+91 80 4123 8899',
      gstin: '29AABCG1234F1Z5',
      currency: 'INR',
      serviceChargePercent: 0,
    },
  });

  const ownerRole = await prisma.role.create({
    data: {
      name: 'Owner',
      permissions: Object.values(PERMISSIONS),
    },
  });

  const cashierRole = await prisma.role.create({
    data: {
      name: 'Cashier',
      permissions: [
        PERMISSIONS.POS_ORDER,
        PERMISSIONS.BILLS_PRINT,
        PERMISSIONS.ORDERS_ACCEPT,
        PERMISSIONS.TABLES_MANAGE,
      ],
    },
  });

  const baristaRole = await prisma.role.create({
    data: {
      name: 'Barista / Kitchen',
      permissions: [PERMISSIONS.KDS_MANAGE, PERMISSIONS.ORDERS_ACCEPT],
    },
  });

  const pwHash = await bcrypt.hash('growwvia123', 10);

  await prisma.user.createMany({
    data: [
      {
        branchId: branch.id,
        roleId: ownerRole.id,
        name: 'Aarav Mehta',
        email: 'owner@growwvia.cafe',
        passwordHash: pwHash,
        pin: '1111',
      },
      {
        branchId: branch.id,
        roleId: cashierRole.id,
        name: 'Diya Nair',
        email: 'cashier@growwvia.cafe',
        passwordHash: pwHash,
        pin: '2222',
      },
      {
        branchId: branch.id,
        roleId: baristaRole.id,
        name: 'Kabir Rao',
        email: 'barista@growwvia.cafe',
        passwordHash: pwHash,
        pin: '3333',
      },
    ],
  });

  const mainFloor = await prisma.floor.create({
    data: { branchId: branch.id, name: 'Main Café', sortOrder: 1 },
  });
  const patioFloor = await prisma.floor.create({
    data: { branchId: branch.id, name: 'Garden Patio', sortOrder: 2 },
  });

  const tablesData = [
    { floorId: mainFloor.id, name: 'T1', capacity: 2, shape: 'round', qrToken: 'gw-t1' },
    { floorId: mainFloor.id, name: 'T2', capacity: 2, shape: 'round', qrToken: 'gw-t2' },
    { floorId: mainFloor.id, name: 'T3', capacity: 4, shape: 'square', qrToken: 'gw-t3' },
    { floorId: mainFloor.id, name: 'T4', capacity: 4, shape: 'square', qrToken: 'gw-t4' },
    { floorId: mainFloor.id, name: 'T5', capacity: 6, shape: 'rect', qrToken: 'gw-t5' },
    { floorId: mainFloor.id, name: 'Bar 1', capacity: 2, shape: 'round', qrToken: 'gw-b1' },
    { floorId: patioFloor.id, name: 'P1', capacity: 4, shape: 'square', qrToken: 'gw-p1' },
    { floorId: patioFloor.id, name: 'P2', capacity: 4, shape: 'square', qrToken: 'gw-p2' },
    { floorId: patioFloor.id, name: 'P3', capacity: 6, shape: 'rect', qrToken: 'gw-p3' },
    { floorId: patioFloor.id, name: 'P4', capacity: 2, shape: 'round', qrToken: 'gw-p4' },
  ];
  await prisma.table.createMany({ data: tablesData });

  const milkGroup = await prisma.modifierGroup.create({
    data: {
      name: 'Milk Choice',
      required: false,
      maxSelect: 1,
      modifiers: {
        create: [
          { name: 'Whole Milk', priceDelta: 0 },
          { name: 'Oat Milk', priceDelta: 45 },
          { name: 'Almond Milk', priceDelta: 45 },
          { name: 'Soy Milk', priceDelta: 35 },
        ],
      },
    },
  });

  const espressoAddons = await prisma.modifierGroup.create({
    data: {
      name: 'Coffee Extras',
      required: false,
      maxSelect: 2,
      modifiers: {
        create: [
          { name: 'Extra Espresso Shot', priceDelta: 55 },
          { name: 'Vanilla Syrup', priceDelta: 35 },
          { name: 'Hazelnut Syrup', priceDelta: 35 },
          { name: 'Iced', priceDelta: 20 },
        ],
      },
    },
  });

  const toastAddons = await prisma.modifierGroup.create({
    data: {
      name: 'Kitchen Add-ons',
      required: false,
      maxSelect: 2,
      modifiers: {
        create: [
          { name: 'Poached Egg', priceDelta: 60 },
          { name: 'Grilled Halloumi', priceDelta: 90 },
          { name: 'Truffle Oil Drizzle', priceDelta: 75 },
        ],
      },
    },
  });

  const catCoffee = await prisma.menuCategory.create({
    data: { branchId: branch.id, name: 'Specialty Coffee', sortOrder: 1 },
  });
  const catCold = await prisma.menuCategory.create({
    data: { branchId: branch.id, name: 'Cold Brew & Coolers', sortOrder: 2 },
  });
  const catBakery = await prisma.menuCategory.create({
    data: { branchId: branch.id, name: 'Artisanal Bakery', sortOrder: 3 },
  });
  const catBrunch = await prisma.menuCategory.create({
    data: { branchId: branch.id, name: 'All-Day Brunch', sortOrder: 4 },
  });

  const beans = await prisma.ingredient.create({
    data: {
      branchId: branch.id,
      name: 'Single-Origin Arabica Beans',
      unit: 'g',
      currentStock: 5000,
      minStock: 1000,
      costPerUnit: 1.8,
    },
  });
  const milk = await prisma.ingredient.create({
    data: {
      branchId: branch.id,
      name: 'Fresh Barista Milk',
      unit: 'ml',
      currentStock: 12000,
      minStock: 3000,
      costPerUnit: 0.08,
    },
  });
  const sourdough = await prisma.ingredient.create({
    data: {
      branchId: branch.id,
      name: 'Country Sourdough Slices',
      unit: 'pcs',
      currentStock: 40,
      minStock: 12,
      costPerUnit: 32,
    },
  });
  const avocado = await prisma.ingredient.create({
    data: {
      branchId: branch.id,
      name: 'Hass Avocado',
      unit: 'pcs',
      currentStock: 24,
      minStock: 8,
      costPerUnit: 95,
    },
  });

  await prisma.menuItem.create({
    data: {
      categoryId: catCoffee.id,
      name: 'Flat White',
      description: 'Double ristretto with velvety micro-foam',
      price: 220,
      taxRatePercent: 5,
      kitchenStation: 'Espresso Bar',
      isVeg: true,
      prepTimeMinutes: 4,
      modifierGroups: { connect: [{ id: milkGroup.id }, { id: espressoAddons.id }] },
      recipeItems: {
        create: [
          { ingredientId: beans.id, quantity: 18 },
          { ingredientId: milk.id, quantity: 160 },
        ],
      },
    },
  });

  await prisma.menuItem.create({
    data: {
      categoryId: catCoffee.id,
      name: 'Cortado',
      description: 'Equal parts espresso and warm textured milk',
      price: 195,
      taxRatePercent: 5,
      kitchenStation: 'Espresso Bar',
      isVeg: true,
      prepTimeMinutes: 3,
      modifierGroups: { connect: [{ id: milkGroup.id }, { id: espressoAddons.id }] },
      recipeItems: {
        create: [
          { ingredientId: beans.id, quantity: 18 },
          { ingredientId: milk.id, quantity: 90 },
        ],
      },
    },
  });

  await prisma.menuItem.create({
    data: {
      categoryId: catCoffee.id,
      name: 'Spanish Latte',
      description: 'Espresso over condensed milk and steamed milk',
      price: 260,
      taxRatePercent: 5,
      kitchenStation: 'Espresso Bar',
      isVeg: true,
      prepTimeMinutes: 5,
      modifierGroups: { connect: [{ id: milkGroup.id }, { id: espressoAddons.id }] },
      recipeItems: { create: [{ ingredientId: beans.id, quantity: 18 }] },
    },
  });

  await prisma.menuItem.create({
    data: {
      categoryId: catCold.id,
      name: 'Orange Tonic Cold Brew',
      description: '18-hour Chikmagalur cold brew, tonic water, Valencia orange peel',
      price: 275,
      taxRatePercent: 5,
      kitchenStation: 'Espresso Bar',
      isVeg: true,
      prepTimeMinutes: 3,
      modifierGroups: { connect: [{ id: espressoAddons.id }] },
    },
  });

  await prisma.menuItem.create({
    data: {
      categoryId: catCold.id,
      name: 'Iced Matcha Cloud',
      description: 'Ceremonial Uji matcha over oat milk with sea-salt cream',
      price: 295,
      taxRatePercent: 5,
      kitchenStation: 'Espresso Bar',
      isVeg: true,
      prepTimeMinutes: 4,
      modifierGroups: { connect: [{ id: milkGroup.id }] },
    },
  });

  await prisma.menuItem.create({
    data: {
      categoryId: catBakery.id,
      name: 'Burnt Basque Cheesecake',
      description: 'Caramelized crust, creamy vanilla bean center',
      price: 310,
      taxRatePercent: 5,
      kitchenStation: 'Bakery Counter',
      isVeg: true,
      prepTimeMinutes: 2,
    },
  });

  await prisma.menuItem.create({
    data: {
      categoryId: catBakery.id,
      name: 'Almond Pain au Chocolat',
      description: 'Twice-baked croissant with dark couverture batons',
      price: 245,
      taxRatePercent: 5,
      kitchenStation: 'Bakery Counter',
      isVeg: true,
      prepTimeMinutes: 2,
    },
  });

  await prisma.menuItem.create({
    data: {
      categoryId: catBrunch.id,
      name: 'Smashed Avocado Sourdough',
      description: 'Chilli flakes, pickled shallots, dukkah, microgreens',
      price: 390,
      taxRatePercent: 5,
      kitchenStation: 'Hot Kitchen',
      isVeg: true,
      prepTimeMinutes: 10,
      modifierGroups: { connect: [{ id: toastAddons.id }] },
      recipeItems: {
        create: [
          { ingredientId: sourdough.id, quantity: 2 },
          { ingredientId: avocado.id, quantity: 1 },
        ],
      },
    },
  });

  await prisma.menuItem.create({
    data: {
      categoryId: catBrunch.id,
      name: 'Truffle Mushroom Brioche',
      description: 'Roasted cremini, aged cheddar, chives on toasted brioche',
      price: 410,
      taxRatePercent: 5,
      kitchenStation: 'Hot Kitchen',
      isVeg: true,
      prepTimeMinutes: 12,
      modifierGroups: { connect: [{ id: toastAddons.id }] },
    },
  });

  await prisma.menuItem.create({
    data: {
      categoryId: catBrunch.id,
      name: 'Shakshuka Skillet',
      description: 'Spiced San Marzano tomato, baked eggs, warm pita',
      price: 440,
      taxRatePercent: 5,
      kitchenStation: 'Hot Kitchen',
      isVeg: false,
      prepTimeMinutes: 14,
    },
  });

  await prisma.customer.create({
    data: {
      branchId: branch.id,
      name: 'Rohan Verma',
      phone: '9876543210',
      email: 'rohan@example.com',
      loyaltyPoints: 120,
      coffeePassBalance: 5,
    },
  });

  await prisma.coupon.create({
    data: {
      branchId: branch.id,
      code: 'CAFE10',
      type: 'PERCENT',
      value: 10,
      minOrder: 200,
    },
  });

  await prisma.giftCard.create({
    data: {
      branchId: branch.id,
      code: 'GW-GIFT500',
      balance: 500,
    },
  });

  await prisma.supplier.create({
    data: {
      branchId: branch.id,
      name: 'Chikmagalur Roasters',
      phone: '+91 98450 11223',
      email: 'orders@chikmagalurroasters.in',
    },
  });

  await seedExtraDishes(branch.id);
  console.log('Seeded Growwvia Café & Bistro successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
