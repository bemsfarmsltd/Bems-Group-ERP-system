import type { Prisma } from '@prisma/client';
import { hash } from './core';

type StoredTransfer = {
  id: string;
  employeeId: string;
  targetType: string;
  proposalId: string | null;
  requestId: string | null;
  vendorId: string | null;
  bankAccountId: string | null;
  idempotencyKey?: string | null;
  amountMinor: bigint;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  intentHash: string;
};

export function parseOfflinePayrollIdempotencyKey(
  key: string | null | undefined
): { payrollItemId: string; retryAttempt: number } | null {
  if (typeof key !== 'string' || !key.startsWith('payroll:')) return null;
  const match = /^payroll:([^:\s]+)(?::retry:(\d+))?$/.exec(key);
  if (!match) return null;
  const payrollItemId = match[1];
  if (!match[2]) return { payrollItemId, retryAttempt: 1 };
  const retryAttempt = Number.parseInt(match[2], 10);
  if (!Number.isSafeInteger(retryAttempt) || retryAttempt < 2) return null;
  return { payrollItemId, retryAttempt };
}

export async function hasAuthorizedTransfer(tx: Prisma.TransactionClient, transfer: StoredTransfer) {
  if (transfer.targetType === 'VENDOR') {
    const [item] = await tx.$queryRaw<Array<{ bankSnapshot: string | null }>>`
      SELECT i."bankSnapshot"
      FROM "WalletReleaseItem" i
      JOIN "WalletReleaseProposal" p ON p."id" = i."proposalId"
      JOIN "WalletPaidSource" s ON s."proposalId" = p."id" AND s."key" = 'REQUEST:' || i."sourceId"
      WHERE p."id" = ${transfer.proposalId} AND p."status" = 'EXECUTED'
        AND p."approvedById" = ${transfer.employeeId} AND p."sourceType" = 'REQUEST'
        AND p."sourceId" = ${transfer.requestId} AND i."sourceId" = p."sourceId"
        AND i."vendorId" = ${transfer.vendorId} AND i."amountMinor" = ${transfer.amountMinor}
    `;
    if (!item?.bankSnapshot) return false;
    const bank = {
      accountNumber: transfer.accountNumber,
      bankCode: transfer.bankCode,
      accountName: transfer.accountName,
    };
    return item.bankSnapshot === JSON.stringify(bank)
      && transfer.intentHash === hash({ id: transfer.proposalId, bank, amount: transfer.amountMinor });
  }

  if (transfer.targetType !== 'STAFF') return false;

  const offlinePayroll = transfer.proposalId
    ? parseOfflinePayrollIdempotencyKey(transfer.idempotencyKey)
    : null;
  if (transfer.proposalId && offlinePayroll) {
    const payrollItemId = offlinePayroll.payrollItemId;
    const baseKey = `payroll:${payrollItemId}`;
    const retryPrefix = `payroll:${payrollItemId}:retry:%`;
    const [item] = await tx.$queryRaw<
      Array<{ bankSnapshot: string | null; bankVerified: boolean; hasCompetingTransfer?: boolean }>
    >`
      SELECT i."bankSnapshot",
        EXISTS (
          SELECT 1 FROM "WalletBankAccount" b
          JOIN "Employee" e ON e."id" = b."employeeId"
          WHERE b."id" = ${transfer.bankAccountId} AND b."employeeId" = ${transfer.employeeId}
            AND b."active" AND b."bankCode" = ${transfer.bankCode}
            AND b."accountNumber" = ${transfer.accountNumber} AND b."accountName" = ${transfer.accountName}
            AND e."isOfflineStaff" = true AND e."role" IN ('STAFF','CUSTOM_ADMIN')
            AND e."approvalStatus" = 'APPROVED' AND e."status" IN ('ACTIVE','ON_LEAVE')
        ) AS "bankVerified",
        EXISTS (
          SELECT 1 FROM "WalletWithdrawal" ow
          WHERE ow."id" <> ${transfer.id}
            AND ow."employeeId" = ${transfer.employeeId}
            AND (ow."idempotencyKey" = ${baseKey} OR ow."idempotencyKey" LIKE ${retryPrefix})
            AND ow."status" IN ('HELD','SUBMITTING','PENDING','UNKNOWN','SUCCEEDED')
        ) AS "hasCompetingTransfer"
      FROM "WalletReleaseItem" i
      JOIN "WalletReleaseProposal" p ON p."id" = i."proposalId"
      WHERE p."id" = ${transfer.proposalId} AND p."status" = 'EXECUTED'
        AND p."approvedById" IS NOT NULL AND p."sourceType" = 'PAYROLL_BATCH'
        AND i."sourceType" = 'PAYROLL_ITEM' AND i."sourceId" = ${payrollItemId}
        AND i."employeeId" = ${transfer.employeeId} AND i."amountMinor" = ${transfer.amountMinor}
    `;
    if (!item?.bankSnapshot || !item.bankVerified || item.hasCompetingTransfer) return false;
    let offlineBank: any = null;
    try {
      offlineBank = JSON.parse(item.bankSnapshot);
    } catch {
      return false;
    }
    return Boolean(offlineBank?.isOfflineDirectPay)
      && offlineBank.bankAccountId === transfer.bankAccountId
      && offlineBank.bankCode === transfer.bankCode
      && offlineBank.accountNumber === transfer.accountNumber
      && offlineBank.accountName === transfer.accountName
      && transfer.intentHash === hash({ id: transfer.proposalId, bank: offlineBank, amount: transfer.amountMinor });
  }

  const [authorization] = await tx.$queryRaw<Array<{ amount: bigint; valid: boolean; bankVerified: boolean; hasSalaryLot: boolean }>>`
    SELECT COALESCE(sum(a."amountMinor"),0)::bigint AS "amount",
      COALESCE(bool_and(c."employeeId" = ${transfer.employeeId} AND NOT c."frozen"
        AND c."heldMinor" >= a."amountMinor" AND p."status" = 'EXECUTED' AND p."approvedById" IS NOT NULL), false) AS "valid",
      COALESCE(bool_or(c."category" = 'SALARY'), false) AS "hasSalaryLot",
      EXISTS (
        SELECT 1 FROM "WalletBankAccount" b
        JOIN "Employee" e ON e."id" = b."employeeId"
        WHERE b."id" = ${transfer.bankAccountId} AND b."employeeId" = ${transfer.employeeId}
          AND b."active" AND b."bankCode" = ${transfer.bankCode}
          AND b."accountNumber" = ${transfer.accountNumber} AND b."accountName" = ${transfer.accountName}
          AND e."role" IN ('STAFF','CUSTOM_ADMIN') AND e."approvalStatus" = 'APPROVED' AND e."status" IN ('ACTIVE','ON_LEAVE')
      ) AS "bankVerified"
    FROM "WalletWithdrawalAllocation" a
    JOIN "WalletCreditLot" c ON c."id" = a."creditLotId"
    JOIN "WalletReleaseProposal" p ON p."id" = c."proposalId"
    WHERE a."withdrawalId" = ${transfer.id}
  `;
  if (!authorization.valid || !authorization.bankVerified || authorization.amount !== transfer.amountMinor) {
    return false;
  }
  const { getStaffWithdrawalHold } = await import('./withdrawal-hold');
  const hold = await getStaffWithdrawalHold(transfer.employeeId, tx);
  if (hold.held && (hold.scope === 'ALL' || (hold.scope === 'SALARY' && authorization.hasSalaryLot))) {
    return false;
  }
  return true;
}
