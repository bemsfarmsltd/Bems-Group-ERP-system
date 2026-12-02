export interface ProratedSalaryResult {
  grossMinor: bigint;
  fullGrossMinor: bigint;
  isProrated: boolean;
  workedDays: number;
  totalDays: number;
  cycleStartIso: string;
  cycleEndIso: string;
}

export interface PayrollCycleBounds {
  cycleStartIso: string;
  cycleEndIso: string;
  cycleEndExclIso: string;
  cycleStartUtcMs: number;
  cycleEndExclUtcMs: number;
  totalDays: number;
}

/**
 * BEMS Group pays salaries in arrears on the 3rd of each month.
 * The database stores (paydayYear, paydayMonth) — e.g. (2026, 12) for the Dec 3 payday —
 * which pays the preceding earned month ("November 2026").
 */
export function formatPayrollPeriodLabel(paydayYear: number, paydayMonth: number): string {
  const earnedYear = paydayMonth === 1 ? paydayYear - 1 : paydayYear;
  const earnedMonth = paydayMonth === 1 ? 12 : paydayMonth - 1;
  const monthName = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(earnedYear, earnedMonth - 1, 1))
  );
  return `${monthName} ${earnedYear}`;
}

export function getPayrollCycleBounds(payrollYear: number, payrollMonth: number): PayrollCycleBounds {
  const prevYear = payrollMonth === 1 ? payrollYear - 1 : payrollYear;
  const prevMonth = payrollMonth === 1 ? 12 : payrollMonth - 1;

  const cycleStartUtcMs = Date.UTC(prevYear, prevMonth - 1, 3);
  const cycleEndExclUtcMs = Date.UTC(payrollYear, payrollMonth - 1, 3);
  const totalDays = Math.max(1, Math.round((cycleEndExclUtcMs - cycleStartUtcMs) / 86_400_000));
  const cycleStartIso = new Date(cycleStartUtcMs).toISOString().slice(0, 10);
  const cycleEndIso = new Date(cycleEndExclUtcMs - 86_400_000).toISOString().slice(0, 10);
  const cycleEndExclIso = new Date(cycleEndExclUtcMs).toISOString().slice(0, 10);

  return {
    cycleStartIso,
    cycleEndIso,
    cycleEndExclIso,
    cycleStartUtcMs,
    cycleEndExclUtcMs,
    totalDays,
  };
}

/**
 * Computes first-cycle prorated gross salary based on BEMS Group's 3rd-to-3rd payroll cycle:
 * - Payroll for (year, month) covers [3rd of previous month, 3rd of (year, month)).
 * - Example: December 2026 payroll (2026, 12) covers 2026-11-03 to 2026-12-03 (30 days).
 * - If resumptionDate <= cycleStart -> 100% of fullGrossMinor.
 * - If cycleStart < resumptionDate < cycleEndExclusive -> (workedDays / totalDays) * fullGrossMinor.
 * - If resumptionDate >= cycleEndExclusive -> 0n (0 days worked in this cycle).
 */
export function computeProratedGrossMinor(
  fullGrossMinor: bigint,
  resumptionDate: Date | string | null | undefined,
  payrollYear: number,
  payrollMonth: number
): ProratedSalaryResult {
  const {
    cycleStartIso,
    cycleEndIso,
    cycleStartUtcMs,
    cycleEndExclUtcMs,
    totalDays,
  } = getPayrollCycleBounds(payrollYear, payrollMonth);

  if (!resumptionDate || fullGrossMinor <= BigInt(0)) {
    return {
      grossMinor: fullGrossMinor,
      fullGrossMinor,
      isProrated: false,
      workedDays: totalDays,
      totalDays,
      cycleStartIso,
      cycleEndIso,
    };
  }

  const parsed = resumptionDate instanceof Date ? resumptionDate : new Date(resumptionDate);
  if (Number.isNaN(parsed.getTime())) {
    return {
      grossMinor: fullGrossMinor,
      fullGrossMinor,
      isProrated: false,
      workedDays: totalDays,
      totalDays,
      cycleStartIso,
      cycleEndIso,
    };
  }

  const resUtcMs = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());

  if (resUtcMs <= cycleStartUtcMs) {
    return {
      grossMinor: fullGrossMinor,
      fullGrossMinor,
      isProrated: false,
      workedDays: totalDays,
      totalDays,
      cycleStartIso,
      cycleEndIso,
    };
  }

  if (resUtcMs >= cycleEndExclUtcMs) {
    return {
      grossMinor: BigInt(0),
      fullGrossMinor,
      isProrated: true,
      workedDays: 0,
      totalDays,
      cycleStartIso,
      cycleEndIso,
    };
  }

  const workedDays = Math.max(0, Math.min(totalDays, Math.round((cycleEndExclUtcMs - resUtcMs) / 86_400_000)));
  // Round to nearest Naira (100 minor units) or exact kobo: exact kobo via BigInt arithmetic
  const proratedMinor = (fullGrossMinor * BigInt(workedDays) + BigInt(Math.floor(totalDays / 2))) / BigInt(totalDays);

  return {
    grossMinor: proratedMinor,
    fullGrossMinor,
    isProrated: workedDays < totalDays,
    workedDays,
    totalDays,
    cycleStartIso,
    cycleEndIso,
  };
}
