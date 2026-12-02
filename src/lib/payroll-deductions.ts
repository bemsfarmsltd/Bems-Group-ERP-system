import { prisma } from '@/lib/prisma';
import { isWeeklyOffDay } from '@/lib/attendance/token';
import { getPayrollCycleBounds } from '@/lib/payroll-proration';
import type { Prisma } from '@prisma/client';

type AttendanceDb = Pick<Prisma.TransactionClient, 'attendanceRecord'>;
type AdjustmentDb = Pick<Prisma.TransactionClient, 'payrollDeductionAdjustment'>;

export interface AttendanceDeductionStats {
  countLate: number;
  countAbsent: number;
  totalPercent: number;
}

export interface AdjustmentDeductionItem {
  id: string;
  category: string;
  amountMinor: number;
  reason: string;
}

export interface AdjustmentDeductionSummary {
  totalMinor: number;
  items: AdjustmentDeductionItem[];
}

/**
 * Computes per-employee attendance deduction stats for a payroll period (year, month).
 * Payday is the 3rd of each month, so payroll for (year, month) covers [prevMonth-03, month-03).
 * Pre-December 2026 payrolls have zero attendance deductions.
 */
export async function computeMonthlyAttendanceDeductionMap(
  year: number,
  month: number,
  db: AttendanceDb = prisma
): Promise<Map<string, AttendanceDeductionStats>> {
  const map = new Map<string, AttendanceDeductionStats>();
  const isPreDecember2026 = year < 2026 || (year === 2026 && month <= 11);
  if (isPreDecember2026) return map;

  const { cycleStartIso, cycleEndExclIso } = getPayrollCycleBounds(year, month);

  const monthlyAttendance = await db.attendanceRecord.findMany({
    where: {
      workDate: {
        gte: cycleStartIso,
        lt: cycleEndExclIso,
      },
    },
    select: {
      employeeId: true,
      workDate: true,
      status: true,
      deductionPercent: true,
      excuseStatus: true,
      employee: {
        select: {
          workSchedule: {
            select: { weeklyOffDays: true },
          },
        },
      },
    },
  });

  for (const rec of monthlyAttendance) {
    if (rec.excuseStatus === 'APPROVED') continue;
    if (isWeeklyOffDay(rec.employee?.workSchedule?.weeklyOffDays, new Date(`${rec.workDate}T12:00:00Z`)).isOffDay) continue;
    if (rec.deductionPercent > 0) {
      const cur = map.get(rec.employeeId) || { countLate: 0, countAbsent: 0, totalPercent: 0 };
      if (rec.status === 'LATE') cur.countLate += 1;
      if (rec.status === 'ABSENT') cur.countAbsent += 1;
      cur.totalPercent += rec.deductionPercent;
      map.set(rec.employeeId, cur);
    }
  }

  return map;
}

/**
 * Company Policy: percentages apply to full MONTHLY gross salary (capped at 100%).
 */
export function computeItemLiveDeductionMinor(grossMinor: bigint | number, totalPercent: number): number {
  const cappedPercent = Math.min(100, Math.max(0, totalPercent));
  return Math.round((Number(grossMinor) * cappedPercent) / 100);
}

/**
 * Fetches active (PROPOSED or APPROVED, not yet APPLIED/REJECTED/DISPUTED)
 * PayrollDeductionAdjustment deductions (e.g. Staff Goal Penalties, Project SLA Penalties)
 * scoped to the given payrollPeriodId or unassigned (payrollPeriodId = null).
 */
export async function computeMonthlyAdjustmentDeductionMap(
  periodId?: string | null,
  db: AdjustmentDb = prisma
): Promise<Map<string, AdjustmentDeductionSummary>> {
  const map = new Map<string, AdjustmentDeductionSummary>();
  const rows = await db.payrollDeductionAdjustment.findMany({
    where: {
      direction: 'DEDUCTION',
      status: { in: ['APPROVED', 'PROPOSED'] },
      ...(periodId
        ? { OR: [{ payrollPeriodId: periodId }, { payrollPeriodId: null }] }
        : { payrollPeriodId: null }),
    },
    select: {
      id: true,
      employeeId: true,
      category: true,
      amountMinor: true,
      reason: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  for (const row of rows) {
    const amt = Math.max(0, Number(row.amountMinor));
    if (amt <= 0) continue;
    const cur = map.get(row.employeeId) || { totalMinor: 0, items: [] };
    cur.totalMinor += amt;
    cur.items.push({
      id: row.id,
      category: row.category,
      amountMinor: amt,
      reason: row.reason,
    });
    map.set(row.employeeId, cur);
  }

  return map;
}

/**
 * Combines attendance deductions and adjustment deductions (goal/SLA penalties),
 * capped at grossMinor so net pay never drops below 0.
 */
export function computeCombinedItemDeductionMinor(
  grossMinor: bigint | number,
  attendancePercent: number,
  adjustmentMinor: number
): {
  attendanceDeductionMinor: number;
  adjustmentDeductionMinor: number;
  totalDeductionMinor: number;
  netMinor: number;
} {
  const gross = Math.max(0, Number(grossMinor));
  const attendanceDeductionMinor = computeItemLiveDeductionMinor(gross, attendancePercent);
  const rawAdjustment = Math.max(0, Math.round(adjustmentMinor));
  const totalDeductionMinor = Math.min(gross, attendanceDeductionMinor + rawAdjustment);
  const adjustmentDeductionMinor = Math.max(0, totalDeductionMinor - attendanceDeductionMinor);
  return {
    attendanceDeductionMinor,
    adjustmentDeductionMinor,
    totalDeductionMinor,
    netMinor: Math.max(0, gross - totalDeductionMinor),
  };
}

/**
 * Marks open deduction adjustments as APPLIED once a payroll period is paid/credited
 * so they are never double-deducted in subsequent payroll runs.
 */
export async function markPeriodAdjustmentsApplied(
  db: AdjustmentDb,
  periodId: string,
  employeeIds: string[]
): Promise<void> {
  if (!employeeIds.length) return;
  await db.payrollDeductionAdjustment.updateMany({
    where: {
      employeeId: { in: employeeIds },
      direction: 'DEDUCTION',
      status: { in: ['APPROVED', 'PROPOSED'] },
      OR: [{ payrollPeriodId: periodId }, { payrollPeriodId: null }],
    },
    data: {
      status: 'APPLIED',
      payrollPeriodId: periodId,
    },
  });
}
