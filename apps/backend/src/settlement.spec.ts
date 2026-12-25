import { canTransitionKot, computeBill, round2 } from '@growwvia/types';

describe('Growwvia Settlement & KOT Lifecycle', () => {
  it('computes tax-inclusive bill with pro-rata discount and tip', () => {
    const bill = computeBill({
      lines: [
        { unitPrice: 220, quantity: 2, taxRatePercent: 5 }, // 440
        { unitPrice: 390, quantity: 1, taxRatePercent: 5 }, // 390 -> subtotal 830
      ],
      discountPercent: 10, // 83
      tip: 50,
    });

    expect(bill.subtotal).toBe(830);
    expect(bill.discountAmount).toBe(83);
    expect(bill.discountPercent).toBe(10);
    // Taxable value after discount = 747; inclusive 5% tax = 747 - (747 / 1.05) = 35.57
    expect(bill.taxAmount).toBe(35.57);
    expect(bill.tipAmount).toBe(50);
    expect(bill.totalDue).toBe(round2(830 - 83 + 50));
  });

  it('enforces valid KOT state transitions', () => {
    expect(canTransitionKot('NEW', 'PREPARING')).toBe(true);
    expect(canTransitionKot('PREPARING', 'READY')).toBe(true);
    expect(canTransitionKot('READY', 'SERVED')).toBe(true);
    expect(canTransitionKot('SERVED', 'PREPARING')).toBe(false);
    expect(canTransitionKot('REJECTED', 'READY')).toBe(false);
  });
});
