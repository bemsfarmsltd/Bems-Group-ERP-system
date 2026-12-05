import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { AuthenticatedEmployee } from '@/lib/auth';
import { hasAnyRole, hasEmployeePermission } from '@/lib/auth';
import { isStaffAccount } from '@/lib/portal-access';
import { verifyTargetEmployeeAccess } from '@/lib/employee-lifecycle';
import { WalletActor, WalletError, liveWalletActor, walletTransaction } from './core';
import { dispatchMatrixNotifications } from '@/lib/notifications/policy-matrix';

export type StaffWithdrawalHoldScope = 'SALARY' | 'ALL';

export interface StaffWithdrawalHoldState {
  held: boolean;
  scope: StaffWithdrawalHoldScope;
  reason: string | null;
  heldById: string | null;
  heldByName: string | null;
  heldAt: string | null;
  updatedAt: string | null;
}

const HOLD_KEY_PREFIX = 'STAFF_WALLET_HOLD:';

type DbClient = Prisma.TransactionClient | typeof prisma;

export function staffHoldSettingKey(employeeId: string): string {
  return `${HOLD_KEY_PREFIX}${employeeId}`;
}

export function emptyStaffHoldState(): StaffWithdrawalHoldState {
  return {
    held: false,
    scope: 'SALARY',
    reason: null,
    heldById: null,
    heldByName: null,
    heldAt: null,
    updatedAt: null,
  };
}

async function resolveRootOrganizationId(db: DbClient = prisma): Promise<string | null> {
  if (!db?.organization?.findFirst) return null;
  const root = await db.organization.findFirst({
    where: { parentGroupId: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  if (root?.id) return root.id;
  const fallback = await db.organization.findFirst({
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  return fallback?.id || null;
}

function parseHoldSetting(value: string | null | undefined, updatedAt?: Date | null): StaffWithdrawalHoldState {
  if (!value) return emptyStaffHoldState();
  try {
    const parsed = JSON.parse(value);
    const scope: StaffWithdrawalHoldScope = parsed?.scope === 'ALL' ? 'ALL' : 'SALARY';
    return {
      held: Boolean(parsed?.held),
      scope,
      reason: typeof parsed?.reason === 'string' && parsed.reason.trim() ? parsed.reason.trim() : null,
      heldById: typeof parsed?.heldById === 'string' ? parsed.heldById : null,
      heldByName: typeof parsed?.heldByName === 'string' ? parsed.heldByName : null,
      heldAt: typeof parsed?.heldAt === 'string' ? parsed.heldAt : null,
      updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : updatedAt?.toISOString() ?? null,
    };
  } catch {
    return emptyStaffHoldState();
  }
}

export async function getStaffWithdrawalHold(
  employeeId: string,
  db: DbClient = prisma
): Promise<StaffWithdrawalHoldState> {
  if (!employeeId || !db?.workspaceSetting?.findUnique) return emptyStaffHoldState();
  const orgId = await resolveRootOrganizationId(db);
  if (!orgId) return emptyStaffHoldState();
  const setting = await db.workspaceSetting.findUnique({
    where: {
      organizationId_key: {
        organizationId: orgId,
        key: staffHoldSettingKey(employeeId),
      },
    },
  });
  return parseHoldSetting(setting?.value, setting?.updatedAt);
}

export async function getStaffWithdrawalHoldMap(
  employeeIds: string[],
  db: DbClient = prisma
): Promise<Map<string, StaffWithdrawalHoldState>> {
  const map = new Map<string, StaffWithdrawalHoldState>();
  const uniqueIds = [...new Set(employeeIds.filter(Boolean))];
  if (uniqueIds.length === 0 || !db?.workspaceSetting?.findMany) return map;
  const orgId = await resolveRootOrganizationId(db);
  if (!orgId) return map;

  const keys = uniqueIds.map(staffHoldSettingKey);
  const rows = await db.workspaceSetting.findMany({
    where: {
      organizationId: orgId,
      key: { in: keys },
    },
  });
  for (const row of rows) {
    const empId = row.key.slice(HOLD_KEY_PREFIX.length);
    const parsed = parseHoldSetting(row.value, row.updatedAt);
    if (parsed.held) {
      map.set(empId, parsed);
    }
  }
  return map;
}

export function isLotBlockedByHold(
  category: string,
  hold: StaffWithdrawalHoldState | null | undefined
): boolean {
  if (!hold?.held) return false;
  if (hold.scope === 'ALL') return true;
  return category === 'SALARY';
}

export async function assertStaffNotOnWithdrawalHold(
  employeeId: string,
  channel: 'SALARY' | 'REQUEST' | 'ANY',
  db: DbClient = prisma
): Promise<void> {
  const hold = await getStaffWithdrawalHold(employeeId, db);
  if (!hold.held) return;
  const blocked =
    hold.scope === 'ALL' ||
    channel === 'SALARY' ||
    (channel === 'ANY' && hold.scope === 'SALARY');
  if (!blocked) return;
  const label = hold.scope === 'ALL' ? 'Wallet withdrawals are' : 'Salary withdrawal is';
  const detail = hold.reason
    ? `${label} currently placed on hold by Management (${hold.reason}).`
    : `${label} currently placed on hold by Management. Please contact Finance or HR.`;
  throw new WalletError('STAFF_WITHDRAWAL_HELD', detail, 409);
}

export function canActorManageWithdrawalHold(actor: AuthenticatedEmployee | WalletActor): boolean {
  if (hasAnyRole(actor as AuthenticatedEmployee, ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'])) {
    return true;
  }
  if (
    hasAnyRole(actor as AuthenticatedEmployee, ['CUSTOM_ADMIN']) &&
    (hasEmployeePermission(actor as AuthenticatedEmployee, 'finance', 'Wallets & funded budgets', 'release_wallet_funds') ||
      hasEmployeePermission(actor as AuthenticatedEmployee, 'finance', 'Approvals & payments', 'approve_requests'))
  ) {
    return true;
  }
  return false;
}

export async function readStaffWithdrawalHoldDetail(
  actor: AuthenticatedEmployee,
  employeeId: string
) {
  if (!canActorManageWithdrawalHold(actor)) {
    throw new WalletError('NOT_PERMITTED', 'Executive or Finance authority is required to inspect withdrawal holds.', 403);
  }
  const isExecutive = ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'].includes(actor.role);
  await verifyTargetEmployeeAccess(actor, employeeId, { allowExecutiveTarget: isExecutive });

  const [emp, hold, summaryRows] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, legalName: true, employeeNumber: true, role: true, status: true },
    }),
    getStaffWithdrawalHold(employeeId, prisma),
    prisma.$queryRaw<
      Array<{
        availableMinor: bigint;
        frozenMinor: bigint;
        salaryAvailableMinor: bigint;
        salaryFrozenMinor: bigint;
        heldMinor: bigint;
        settledMinor: bigint;
      }>
    >`
      SELECT
        COALESCE(sum("availableMinor") FILTER (WHERE NOT "frozen"), 0)::bigint AS "availableMinor",
        COALESCE(sum("availableMinor") FILTER (WHERE "frozen"), 0)::bigint AS "frozenMinor",
        COALESCE(sum("availableMinor") FILTER (WHERE "category" = 'SALARY' AND NOT "frozen"), 0)::bigint AS "salaryAvailableMinor",
        COALESCE(sum("availableMinor") FILTER (WHERE "category" = 'SALARY' AND "frozen"), 0)::bigint AS "salaryFrozenMinor",
        COALESCE(sum("heldMinor"), 0)::bigint AS "heldMinor",
        COALESCE(sum("settledMinor"), 0)::bigint AS "settledMinor"
      FROM "WalletCreditLot"
      WHERE "employeeId" = ${employeeId}
    `,
  ]);

  if (!emp) {
    throw new WalletError('NOT_FOUND', 'Staff member not found.', 404);
  }

  const s = summaryRows[0];
  return {
    employee: emp,
    hold,
    balances: {
      availableMinor: (s?.availableMinor ?? BigInt(0)).toString(),
      frozenMinor: (s?.frozenMinor ?? BigInt(0)).toString(),
      salaryAvailableMinor: (s?.salaryAvailableMinor ?? BigInt(0)).toString(),
      salaryFrozenMinor: (s?.salaryFrozenMinor ?? BigInt(0)).toString(),
      heldMinor: (s?.heldMinor ?? BigInt(0)).toString(),
      settledMinor: (s?.settledMinor ?? BigInt(0)).toString(),
    },
  };
}

export async function setStaffWithdrawalHold(
  actor: AuthenticatedEmployee,
  employeeId: string,
  input: {
    hold: boolean;
    scope?: StaffWithdrawalHoldScope;
    payrollItemId?: string | null;
    reason?: string | null;
    forensics?: Record<string, any>;
  }
) {
  if (!canActorManageWithdrawalHold(actor)) {
    throw new WalletError(
      'NOT_PERMITTED',
      'GMD or Super Admin authority is required to hold or release staff withdrawals.',
      403
    );
  }

  const isExecutive = ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'].includes(actor.role);
  await verifyTargetEmployeeAccess(actor, employeeId, { allowExecutiveTarget: isExecutive });

  const hold = Boolean(input.hold);
  const scope: StaffWithdrawalHoldScope = input.scope === 'ALL' ? 'ALL' : 'SALARY';
  const payrollItemId =
    typeof input.payrollItemId === 'string' && input.payrollItemId.trim()
      ? input.payrollItemId.trim()
      : null;
  const reason =
    typeof input.reason === 'string' && input.reason.trim()
      ? input.reason.trim().slice(0, 280)
      : null;

  const result = await walletTransaction(async (tx) => {
    await liveWalletActor(tx, actor as unknown as WalletActor);

    const target = await tx.employee.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        legalName: true,
        employeeNumber: true,
        role: true,
        status: true,
        assignments: {
          where: { status: 'ACTIVE' },
          orderBy: [{ isPrimary: 'desc' }, { startsOn: 'desc' }],
          take: 1,
          select: { subsidiaryId: true },
        },
      },
    });
    if (!target) {
      throw new WalletError('NOT_FOUND', 'Staff member not found.', 404);
    }
    if (!isStaffAccount(target.role)) {
      throw new WalletError('NOT_A_STAFF_WALLET', 'Only staff wallets can have withdrawal holds applied.', 400);
    }

    const rootOrgId = await resolveRootOrganizationId(tx);
    if (!rootOrgId) {
      throw new WalletError('ORG_NOT_FOUND', 'No root organization configured.', 400);
    }

    const nowIso = new Date().toISOString();
    let affectedLots: Array<{ id: string; availableMinor: bigint }> = [];

    if (payrollItemId) {
      // Exact month salary hold/release for this employee's specific payroll item
      affectedLots = await tx.$queryRaw<Array<{ id: string; availableMinor: bigint }>>`
        SELECT "id", "availableMinor"
        FROM "WalletCreditLot"
        WHERE "employeeId" = ${employeeId}
          AND "payrollItemId" = ${payrollItemId}
        FOR UPDATE
      `;
      if (affectedLots.length > 0) {
        await tx.$executeRaw`
          UPDATE "WalletCreditLot"
          SET "frozen" = ${hold}
          WHERE "employeeId" = ${employeeId}
            AND "payrollItemId" = ${payrollItemId}
        `;
      }
      // When releasing a specific month's hold, also lift any standing SALARY hold so the release actually takes effect
      if (!hold) {
        const existingHold = await getStaffWithdrawalHold(employeeId, tx);
        if (existingHold.held && existingHold.scope === 'SALARY') {
          const cleared: StaffWithdrawalHoldState = {
            held: false,
            scope: 'SALARY',
            reason,
            heldById: actor.id,
            heldByName: actor.legalName,
            heldAt: null,
            updatedAt: nowIso,
          };
          await tx.workspaceSetting.upsert({
            where: {
              organizationId_key: {
                organizationId: rootOrgId,
                key: staffHoldSettingKey(employeeId),
              },
            },
            update: { value: JSON.stringify(cleared), updatedById: actor.id },
            create: {
              organizationId: rootOrgId,
              key: staffHoldSettingKey(employeeId),
              value: JSON.stringify(cleared),
              updatedById: actor.id,
            },
          });
        }
      }
    } else {
      // Per-staff standing hold/release (SALARY only or ALL wallet funds)
      const nextState: StaffWithdrawalHoldState = hold
        ? {
            held: true,
            scope,
            reason,
            heldById: actor.id,
            heldByName: actor.legalName,
            heldAt: nowIso,
            updatedAt: nowIso,
          }
        : {
            held: false,
            scope,
            reason,
            heldById: actor.id,
            heldByName: actor.legalName,
            heldAt: null,
            updatedAt: nowIso,
          };

      await tx.workspaceSetting.upsert({
        where: {
          organizationId_key: {
            organizationId: rootOrgId,
            key: staffHoldSettingKey(employeeId),
          },
        },
        update: { value: JSON.stringify(nextState), updatedById: actor.id },
        create: {
          organizationId: rootOrgId,
          key: staffHoldSettingKey(employeeId),
          value: JSON.stringify(nextState),
          updatedById: actor.id,
        },
      });

      if (scope === 'SALARY') {
        affectedLots = await tx.$queryRaw<Array<{ id: string; availableMinor: bigint }>>`
          SELECT "id", "availableMinor"
          FROM "WalletCreditLot"
          WHERE "employeeId" = ${employeeId}
            AND "category" = 'SALARY'
            AND "availableMinor" > 0
          FOR UPDATE
        `;
        await tx.$executeRaw`
          UPDATE "WalletCreditLot"
          SET "frozen" = ${hold}
          WHERE "employeeId" = ${employeeId}
            AND "category" = 'SALARY'
            AND "availableMinor" > 0
        `;
      } else {
        affectedLots = await tx.$queryRaw<Array<{ id: string; availableMinor: bigint }>>`
          SELECT "id", "availableMinor"
          FROM "WalletCreditLot"
          WHERE "employeeId" = ${employeeId}
            AND "availableMinor" > 0
          FOR UPDATE
        `;
        await tx.$executeRaw`
          UPDATE "WalletCreditLot"
          SET "frozen" = ${hold}
          WHERE "employeeId" = ${employeeId}
            AND "availableMinor" > 0
        `;
      }
    }

    if (hold) {
      // Invalidate any unused withdrawal challenge so an open modal cannot bypass the hold
      await tx.$executeRaw`
        UPDATE "WalletChallenge"
        SET "usedAt" = now()
        WHERE "actorId" = ${employeeId}
          AND "purpose" = 'WITHDRAWAL'
          AND "usedAt" IS NULL
      `;
    }

    const affectedAmountMinor = affectedLots.reduce(
      (sum, row) => sum + BigInt(row.availableMinor || 0),
      BigInt(0)
    );
    const subsidiaryId = target.assignments[0]?.subsidiaryId || rootOrgId;
    const scopeLabel = payrollItemId
      ? 'Monthly Salary'
      : scope === 'ALL'
        ? 'All Wallet Funds'
        : 'Salary Withdrawals';

    await tx.auditEvent.create({
      data: {
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: rootOrgId,
        subsidiaryId,
        targetType: 'STAFF_WALLET',
        targetId: employeeId,
        action: hold ? 'STAFF_WALLET_WITHDRAWAL_HELD' : 'STAFF_WALLET_WITHDRAWAL_RELEASED',
        correlationId: randomUUID(),
        module: 'FINANCE',
        metadata: JSON.stringify({
          employeeId: target.id,
          employeeName: target.legalName,
          employeeNumber: target.employeeNumber,
          hold,
          scope,
          payrollItemId,
          affectedLotCount: affectedLots.length,
          affectedAmountMinor: affectedAmountMinor.toString(),
          reason,
        }),
        ...(input.forensics || {}),
      },
    });

    await tx.systemNotification.create({
      data: {
        employeeId: target.id,
        kind: hold ? 'WALLET_WITHDRAWAL_HELD' : 'WALLET_WITHDRAWAL_RELEASED',
        title: hold
          ? `${scopeLabel} Placed on Hold`
          : `${scopeLabel} Hold Released`,
        body: hold
          ? reason
            ? `${scopeLabel} for your BEMS Wallet has been placed on temporary hold by ${actor.legalName}: ${reason}`
            : `${scopeLabel} for your BEMS Wallet has been placed on temporary hold by ${actor.legalName}. Please contact Finance or HR.`
          : reason
            ? `The withdrawal hold on your ${scopeLabel.toLowerCase()} was released by ${actor.legalName}: ${reason}`
            : `The withdrawal hold on your ${scopeLabel.toLowerCase()} was released by ${actor.legalName}. You may now withdraw normally.`,
        linkUrl: '/wallet',
      },
    });

    const latestHoldState = await getStaffWithdrawalHold(employeeId, tx);

    return {
      success: true,
      employeeId: target.id,
      employeeName: target.legalName,
      employeeNumber: target.employeeNumber,
      held: hold,
      scope,
      payrollItemId,
      affectedLotCount: affectedLots.length,
      affectedAmountMinor: affectedAmountMinor.toString(),
      holdState: latestHoldState,
      message: hold
        ? `Withdrawal hold placed on ${target.legalName} (${scopeLabel}). They cannot withdraw held funds until released.`
        : `Withdrawal hold released for ${target.legalName} (${scopeLabel}).`,
    };
  });

  void dispatchMatrixNotifications({
    eventKey: 'WALLET_WITHDRAWAL_HOLD',
    title: result.held
      ? `Staff Withdrawal Held: ${result.employeeName}`
      : `Staff Withdrawal Hold Released: ${result.employeeName}`,
    body: `${actor.legalName} ${result.held ? 'placed a withdrawal hold on' : 'released the withdrawal hold for'} ${result.employeeName} (${result.employeeNumber})${reason ? ` — Reason: ${reason}` : ''}.`,
    category: 'SECURITY',
    priority: 'IMPORTANT',
    actionLabel: 'Open Wallet Funding',
    actionUrl: '/wallet/funding',
  }).catch(() => {});

  return result;
}
