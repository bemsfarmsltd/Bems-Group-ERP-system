import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { getAllowedSubsidiariesForModule, hasCategoryAccess } from '@/lib/admin-permissions';
import { resolveAuthorizedOrganizationScope } from '@/lib/organizations';
import { sendSalaryWithdrawalReminderEmail } from '@/lib/email';
import { dispatchNotification } from '@/lib/notifications/service';
import { formatPayrollPeriodLabel } from '@/lib/payroll-proration';
import type { AuthenticatedEmployee } from '@/lib/auth';
import { WalletError } from '@/lib/wallet/core';
import { isValidStaffEmail, SALARY_REMINDER_COOLDOWN_MINUTES } from './salary-report';

export interface SalaryNotifyItemResult {
  payrollItemId: string;
  employeeId?: string;
  employeeName?: string;
  status: 'NOTIFIED' | 'ALREADY_WITHDRAWN' | 'COOLDOWN_ACTIVE' | 'INELIGIBLE' | 'FAILED';
  reason?: string;
  emailSent?: boolean;
  inAppSent?: boolean;
}

export async function notifyUnwithdrawnSalaryStaff(
  actor: AuthenticatedEmployee,
  input: { payrollItemIds: unknown; scope?: string | null },
  options?: { paceMs?: number }
) {
  const hasFinanceAccess =
    ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'].includes(actor.role) ||
    hasCategoryAccess(actor.role, actor.customAdminPermissions, 'finance', 'Overview');
  if (!hasFinanceAccess) {
    throw new WalletError('NOT_PERMITTED', 'Executive or Finance access is required to notify staff about unwithdrawn salaries.', 403);
  }

  if (!Array.isArray(input?.payrollItemIds) || input.payrollItemIds.length === 0) {
    throw new WalletError('INVALID_INPUT', 'Select at least one staff salary record to notify.', 400);
  }
  const uniqueIds = [
    ...new Set(
      input.payrollItemIds
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim())
    ),
  ];
  if (uniqueIds.length === 0 || uniqueIds.length > 100) {
    throw new WalletError('INVALID_INPUT', 'Notify between 1 and 100 salary records per request.', 400);
  }

  const requestedScope = await resolveAuthorizedOrganizationScope(actor, input.scope || null, 'finance');
  const granted = getAllowedSubsidiariesForModule(actor.role, actor.customAdminPermissions, 'finance');
  const allowedOrgIds = new Set(
    requestedScope.organizationIds.filter((id) => granted === 'ALL' || granted.includes(id))
  );
  if (allowedOrgIds.size === 0) {
    throw new WalletError('NOT_PERMITTED', 'No authorized organization scope is available.', 403);
  }

  const payrollItems = await prisma.payrollItem.findMany({
    where: { id: { in: uniqueIds } },
    include: {
      employee: {
        select: {
          id: true,
          legalName: true,
          employeeNumber: true,
          workEmail: true,
          status: true,
          approvalStatus: true,
          isOfflineStaff: true,
          assignments: {
            where: { status: 'ACTIVE' },
            orderBy: [{ isPrimary: 'desc' }, { startsOn: 'desc' }],
            take: 1,
            select: { subsidiaryId: true },
          },
        },
      },
      batch: {
        select: {
          id: true,
          period: { select: { year: true, month: true } },
        },
      },
      allocations: {
        select: { subsidiaryId: true },
        take: 1,
      },
    },
  });

  const itemMap = new Map(payrollItems.map((i) => [i.id, i]));
  const creditLots = payrollItems.length
    ? await prisma.$queryRaw<
        Array<{
          id: string;
          payrollItemId: string;
          organizationId: string;
          amountMinor: bigint;
          availableMinor: bigint;
          settledMinor: bigint;
        }>
      >`
        SELECT "id", "payrollItemId", "organizationId", "amountMinor", "availableMinor", "settledMinor"
        FROM "WalletCreditLot"
        WHERE "category" = 'SALARY'
          AND "payrollItemId" = ANY(${payrollItems.map((i) => i.id)}::text[])
      `
    : [];
  const lotByItemId = new Map(creditLots.map((l) => [l.payrollItemId, l]));

  const cooldownCutoff = new Date(Date.now() - SALARY_REMINDER_COOLDOWN_MINUTES * 60 * 1000);
  const empIds = [...new Set(payrollItems.map((i) => i.employeeId))];
  const recentReminders = empIds.length
    ? await prisma.systemNotification.findMany({
        where: {
          employeeId: { in: empIds },
          kind: 'SALARY_WITHDRAWAL_REMINDER',
          createdAt: { gte: cooldownCutoff },
        },
        select: { employeeId: true, createdAt: true, metadata: true },
        orderBy: { createdAt: 'desc' },
      })
    : [];

  const recentByItemOrEmp = new Map<string, Date>();
  for (const r of recentReminders) {
    const meta = (r.metadata && typeof r.metadata === 'object' ? r.metadata : null) as Record<string, any> | null;
    const key = meta?.payrollItemId ? `item:${meta.payrollItemId}` : `emp:${r.employeeId}`;
    if (!recentByItemOrEmp.has(key)) recentByItemOrEmp.set(key, r.createdAt);
    if (!recentByItemOrEmp.has(`emp:${r.employeeId}`)) recentByItemOrEmp.set(`emp:${r.employeeId}`, r.createdAt);
  }

  const paceMs = options?.paceMs ?? (uniqueIds.length > 1 ? 250 : 0);
  const results: SalaryNotifyItemResult[] = [];
  let notifiedCount = 0;
  let skippedAlreadyWithdrawn = 0;
  let skippedCooldown = 0;
  let skippedIneligible = 0;
  let failedCount = 0;
  const now = new Date();

  for (const payrollItemId of uniqueIds) {
    const item = itemMap.get(payrollItemId);
    if (!item) {
      skippedIneligible++;
      results.push({ payrollItemId, status: 'INELIGIBLE', reason: 'Payroll item not found.' });
      continue;
    }

    const lot = lotByItemId.get(payrollItemId);
    const subsidiaryId =
      lot?.organizationId ||
      item.allocations[0]?.subsidiaryId ||
      item.employee.assignments[0]?.subsidiaryId ||
      null;

    if (!subsidiaryId || !allowedOrgIds.has(subsidiaryId)) {
      skippedIneligible++;
      results.push({
        payrollItemId,
        employeeId: item.employeeId,
        employeeName: item.employee.legalName,
        status: 'INELIGIBLE',
        reason: 'Outside your authorized subsidiary scope.',
      });
      continue;
    }

    if (item.employee.isOfflineStaff) {
      skippedIneligible++;
      results.push({
        payrollItemId,
        employeeId: item.employeeId,
        employeeName: item.employee.legalName,
        status: 'INELIGIBLE',
        reason: 'Offline staff receive direct-to-bank transfers and do not withdraw from a wallet.',
      });
      continue;
    }

    if (!lot || BigInt(lot.availableMinor) <= BigInt(0)) {
      skippedAlreadyWithdrawn++;
      results.push({
        payrollItemId,
        employeeId: item.employeeId,
        employeeName: item.employee.legalName,
        status: 'ALREADY_WITHDRAWN',
        reason: 'Salary has already been withdrawn or is currently in transit.',
      });
      continue;
    }

    if (!['ACTIVE', 'ON_LEAVE'].includes(item.employee.status) || !isValidStaffEmail(item.employee.workEmail)) {
      skippedIneligible++;
      results.push({
        payrollItemId,
        employeeId: item.employeeId,
        employeeName: item.employee.legalName,
        status: 'INELIGIBLE',
        reason: 'Staff member does not have an active account and valid email address.',
      });
      continue;
    }

    if (
      recentByItemOrEmp.has(`item:${payrollItemId}`) ||
      recentByItemOrEmp.has(`emp:${item.employeeId}`)
    ) {
      skippedCooldown++;
      results.push({
        payrollItemId,
        employeeId: item.employeeId,
        employeeName: item.employee.legalName,
        status: 'COOLDOWN_ACTIVE',
        reason: `Already reminded within the last ${SALARY_REMINDER_COOLDOWN_MINUTES} minutes.`,
      });
      continue;
    }

    const periodName = formatPayrollPeriodLabel(item.batch.period.year, item.batch.period.month);
    const unwithdrawnMinor = Number(lot.availableMinor);
    const withdrawnMinor = Number(lot.settledMinor);
    const netMinor = Number(lot.amountMinor);
    const unwithdrawnFormatted = `₦${(unwithdrawnMinor / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;

    const inApp = await dispatchNotification({
      employeeId: item.employeeId,
      subsidiaryId,
      category: 'PAYROLL_DEDUCTIONS',
      priority: 'IMPORTANT',
      kind: 'SALARY_WITHDRAWAL_REMINDER',
      title: `Withdraw Your ${periodName} Salary (${unwithdrawnFormatted})`,
      body: `Your approved ${periodName} salary (${unwithdrawnFormatted} remaining) is ready in your BEMS Wallet. Open your wallet, pick the Salary channel, and withdraw to your bank at ₦0.00 fee.`,
      metadata: {
        payrollItemId,
        periodName,
        unwithdrawnMinor: String(unwithdrawnMinor),
        triggeredById: actor.id,
        triggeredByName: actor.legalName,
      },
      actionLabel: 'Open Wallet & Withdraw',
      actionUrl: '/wallet',
      linkUrl: '/wallet',
      cooldownMinutes: SALARY_REMINDER_COOLDOWN_MINUTES,
    });

    const emailRes = await sendSalaryWithdrawalReminderEmail({
      to: item.employee.workEmail.trim(),
      recipientName: item.employee.legalName,
      employeeNumber: item.employee.employeeNumber,
      periodName,
      netMinor,
      withdrawnMinor,
      unwithdrawnMinor,
      triggeredByName: actor.legalName,
    });

    if (emailRes.success || inApp) {
      notifiedCount++;
      recentByItemOrEmp.set(`item:${payrollItemId}`, now);
      recentByItemOrEmp.set(`emp:${item.employeeId}`, now);
      results.push({
        payrollItemId,
        employeeId: item.employeeId,
        employeeName: item.employee.legalName,
        status: 'NOTIFIED',
        emailSent: Boolean(emailRes.success),
        inAppSent: Boolean(inApp),
        ...(emailRes.success ? {} : { reason: emailRes.error || 'In-app sent; email delivery failed.' }),
      });
    } else {
      failedCount++;
      results.push({
        payrollItemId,
        employeeId: item.employeeId,
        employeeName: item.employee.legalName,
        status: 'FAILED',
        emailSent: false,
        inAppSent: false,
        reason: emailRes.error || 'Could not deliver reminder.',
      });
    }

    if (paceMs > 0 && uniqueIds.length > 1) {
      await new Promise((r) => setTimeout(r, paceMs));
    }
  }

  const auditOrgId = [...allowedOrgIds][0];
  await prisma.auditEvent
    .create({
      data: {
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: auditOrgId,
        subsidiaryId: auditOrgId,
        targetType: 'PAYROLL_SALARY_REMINDER',
        targetId: uniqueIds.length === 1 ? uniqueIds[0] : `bulk-${randomUUID().slice(0, 8)}`,
        action: 'SALARY_WITHDRAWAL_REMINDER_SENT',
        correlationId: randomUUID(),
        metadata: JSON.stringify({
          requestedCount: uniqueIds.length,
          notifiedCount,
          skippedAlreadyWithdrawn,
          skippedCooldown,
          skippedIneligible,
          failedCount,
        }),
      },
    })
    .catch(() => {});

  return {
    notifiedCount,
    skippedAlreadyWithdrawn,
    skippedCooldown,
    skippedIneligible,
    failedCount,
    cooldownMinutes: SALARY_REMINDER_COOLDOWN_MINUTES,
    notifiedAt: now.toISOString(),
    results,
  };
}
