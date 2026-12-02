import { describe, expect, it, vi } from 'vitest';
import { computeProratedGrossMinor, formatPayrollPeriodLabel } from '../src/lib/payroll-proration';
import { computeMonthlyAttendanceDeductionMap } from '../src/lib/payroll-deductions';

describe('computeProratedGrossMinor (3rd-of-previous-month to 3rd-of-current-month)', () => {
  const fullGross = BigInt(30_000_000); // ₦300,000 in kobo

  it('gives 100% when resumptionDate is null or undefined', () => {
    const res = computeProratedGrossMinor(fullGross, null, 2026, 12);
    expect(res.grossMinor).toBe(fullGross);
    expect(res.isProrated).toBe(false);
    expect(res.workedDays).toBe(30);
    expect(res.totalDays).toBe(30);
    expect(res.cycleStartIso).toBe('2026-11-03');
    expect(res.cycleEndIso).toBe('2026-12-02');
  });

  it('gives 100% (30/30) when resumed on or before cycle start (2026-11-03)', () => {
    const onStart = computeProratedGrossMinor(fullGross, '2026-11-03', 2026, 12);
    expect(onStart.grossMinor).toBe(fullGross);
    expect(onStart.isProrated).toBe(false);
    expect(onStart.workedDays).toBe(30);

    const beforeStart = computeProratedGrossMinor(fullGross, '2026-11-02', 2026, 12);
    expect(beforeStart.grossMinor).toBe(fullGross);
    expect(beforeStart.isProrated).toBe(false);
  });

  it('prorates 29/30 for 2026-11-04 resumption in December 2026 payroll', () => {
    const res = computeProratedGrossMinor(fullGross, '2026-11-04', 2026, 12);
    expect(res.isProrated).toBe(true);
    expect(res.workedDays).toBe(29);
    expect(res.totalDays).toBe(30);
    expect(res.grossMinor).toBe(BigInt(29_000_000));
  });

  it('prorates 14/30 for 2026-11-19 resumption in December 2026 payroll', () => {
    const res = computeProratedGrossMinor(fullGross, '2026-11-19', 2026, 12);
    expect(res.isProrated).toBe(true);
    expect(res.workedDays).toBe(14);
    expect(res.totalDays).toBe(30);
    expect(res.grossMinor).toBe(BigInt(14_000_000));
  });

  it('gives 0n when resumed on or after cycle end (2026-12-03 or 2026-12-05)', () => {
    const onEnd = computeProratedGrossMinor(fullGross, '2026-12-03', 2026, 12);
    expect(onEnd.grossMinor).toBe(BigInt(0));
    expect(onEnd.isProrated).toBe(true);
    expect(onEnd.workedDays).toBe(0);

    const afterEnd = computeProratedGrossMinor(fullGross, '2026-12-05', 2026, 12);
    expect(afterEnd.grossMinor).toBe(BigInt(0));
    expect(afterEnd.isProrated).toBe(true);
    expect(afterEnd.workedDays).toBe(0);
  });

  it('handles January year boundary (2026-12-03 to 2027-01-03 = 31 days)', () => {
    const gross31 = BigInt(31_000_000);
    const res = computeProratedGrossMinor(gross31, '2026-12-10', 2027, 1);
    expect(res.cycleStartIso).toBe('2026-12-03');
    expect(res.cycleEndIso).toBe('2027-01-02');
    expect(res.totalDays).toBe(31);
    expect(res.workedDays).toBe(24);
    expect(res.grossMinor).toBe(BigInt(24_000_000));
    expect(res.isProrated).toBe(true);
  });

  it('queries attendance deductions using the preceding calendar month', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const mockDb = { attendanceRecord: { findMany } } as any;

    await computeMonthlyAttendanceDeductionMap(2026, 12, mockDb);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workDate: { startsWith: '2026-11' } },
      })
    );

    findMany.mockClear();
    await computeMonthlyAttendanceDeductionMap(2027, 1, mockDb);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workDate: { startsWith: '2026-12' } },
      })
    );
  });

  it('formats payroll period labels in arrears (preceding earned month)', () => {
    expect(formatPayrollPeriodLabel(2026, 11)).toBe('October 2026');
    expect(formatPayrollPeriodLabel(2026, 12)).toBe('November 2026');
    expect(formatPayrollPeriodLabel(2027, 1)).toBe('December 2026');
  });
});
