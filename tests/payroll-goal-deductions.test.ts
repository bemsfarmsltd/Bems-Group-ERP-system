import { describe, expect, it, vi } from 'vitest';
import {
  computeCombinedItemDeductionMinor,
  computeMonthlyAdjustmentDeductionMap,
  markPeriodAdjustmentsApplied,
} from '@/lib/payroll-deductions';

describe('Staff Goal & SLA Penalty Payroll Deductions', () => {
  it('sums active DEDUCTION adjustments per employee and excludes non-active ones via query filter', async () => {
    const findMany = vi.fn(async () => [
      {
        id: 'adj-1',
        employeeId: 'emp-1',
        category: 'STAFF_GOAL_PENALTY',
        amountMinor: BigInt(500_000), // ₦5,000
        reason: 'Missed Dec goal',
      },
      {
        id: 'adj-2',
        employeeId: 'emp-1',
        category: 'PROJECT_SLA_PENALTY',
        amountMinor: BigInt(250_000), // ₦2,500
        reason: 'Missed SLA',
      },
    ]);

    const map = await computeMonthlyAdjustmentDeductionMap('period-1', {
      payrollDeductionAdjustment: { findMany } as any,
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          direction: 'DEDUCTION',
          status: { in: ['APPROVED', 'PROPOSED'] },
        }),
      })
    );
    expect(map.get('emp-1')?.totalMinor).toBe(750_000);
    expect(map.get('emp-1')?.items).toHaveLength(2);
  });

  it('combines attendance percentage and goal/SLA adjustments and caps at grossMinor', () => {
    // Gross ₦100,000 (10,000,000 minor), 10% attendance = ₦10,000, + ₦5,000 goal penalty = ₦15,000
    const normal = computeCombinedItemDeductionMinor(BigInt(10_000_000), 10, 500_000);
    expect(normal.attendanceDeductionMinor).toBe(1_000_000);
    expect(normal.adjustmentDeductionMinor).toBe(500_000);
    expect(normal.totalDeductionMinor).toBe(1_500_000);
    expect(normal.netMinor).toBe(8_500_000);

    // Cap check: 95% attendance + ₦20,000 penalty on ₦100,000 gross caps at ₦100,000 (net ₦0)
    const capped = computeCombinedItemDeductionMinor(BigInt(10_000_000), 95, 2_000_000);
    expect(capped.totalDeductionMinor).toBe(10_000_000);
    expect(capped.netMinor).toBe(0);
  });

  it('marks period adjustments as APPLIED when payroll is paid/credited', async () => {
    const updateMany = vi.fn(async () => ({ count: 2 }));
    await markPeriodAdjustmentsApplied(
      { payrollDeductionAdjustment: { updateMany } as any },
      'period-dec',
      ['emp-1', 'emp-2']
    );

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        employeeId: { in: ['emp-1', 'emp-2'] },
        direction: 'DEDUCTION',
        status: { in: ['APPROVED', 'PROPOSED'] },
        OR: [{ payrollPeriodId: 'period-dec' }, { payrollPeriodId: null }],
      },
      data: {
        status: 'APPLIED',
        payrollPeriodId: 'period-dec',
      },
    });
  });
});
