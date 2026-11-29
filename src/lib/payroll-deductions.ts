import { prisma } from '@/lib/prisma';
import { isWeeklyOffDay } from '@/lib/attendance/token';
import type { Prisma } from '@prisma/client';

type AttendanceDb = Pick<Prisma.TransactionClient, 'attendanceRecord'>;

export interface AttendanceDeductionStats {
  countLate: number;
  countAbsent: number;
  totalPercent: number;
}

/**
 * Computes per-employee attendance deduction stats for a payroll period (year, month).
 * Payday is the 3rd of each month, so payroll for (year, month) uses the PRECEDING month's attendance.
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

  const attYear = month === 1 ? year - 1 : year;
  const attMonth = month === 1 ? 12 : month - 1;
  const monthPrefix = `${attYear}-${String(attMonth).padStart(2, '0')}`;

  const monthlyAttendance = await db.attendanceRecord.findMany({
    where: { workDate: { startsWith: monthPrefix } },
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
