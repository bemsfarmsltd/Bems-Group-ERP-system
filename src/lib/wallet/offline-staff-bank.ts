import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { AuthenticatedEmployee } from '@/lib/auth';
import { isStaffAccount } from '@/lib/portal-access';
import { verifyTargetEmployeeAccess } from '@/lib/employee-lifecycle';
import { WalletActor, WalletError, hash, liveWalletActor, walletTransaction } from './core';
import { verifyWalletPassword } from './security';
import { verifyMonnifyDestination } from './provider';

export interface VerifiedOfflineStaffBank {
  id: string;
  employeeId: string;
  accountNumber: string;
  bankCode: string;
  accountName: string;
  verifiedAt: Date | string | null;
}

/**
 * Verifies and links a bank account for an offline staff member (`isOfflineStaff === true`).
 * Online staff must manage their own withdrawal bank accounts via the Staff Portal/App.
 */
export async function saveVerifiedOfflineStaffBank(
  actor: WalletActor,
  employeeId: string,
  input: { accountNumber: string; bankCode: string; bankName?: string; password: unknown }
) {
  await verifyWalletPassword(actor, input.password);

  const isExecutive = ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'].includes(actor.role);
  await verifyTargetEmployeeAccess(actor as unknown as AuthenticatedEmployee, employeeId, { allowExecutiveTarget: isExecutive });

  const accountNumber = String(input.accountNumber || '').trim();
  const bankCode = String(input.bankCode || '').trim();
  const bankName = String(input.bankName || '').trim();
  if (!/^\d{10}$/.test(accountNumber) || !bankCode) {
    throw new WalletError('INVALID_BANK', 'Enter a valid 10-digit NUBAN account number and bank.', 400);
  }

  const target = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: {
      id: true,
      legalName: true,
      role: true,
      status: true,
      isOfflineStaff: true,
      bankName: true,
      accountNumber: true,
    },
  });
  if (!target) throw new WalletError('NOT_FOUND', 'Staff member not found.', 404);
  if (!isStaffAccount(target.role) || target.status !== 'ACTIVE') {
    throw new WalletError('NOT_A_STAFF_WALLET', 'Only active staff members can have a salary bank account verified.', 403);
  }
  if (!target.isOfflineStaff) {
    throw new WalletError(
      'OFFLINE_STAFF_ONLY',
      'Only offline staff without a portal/app account can have their payout bank verified by HR/Admin.',
      403
    );
  }

  const bank = await verifyMonnifyDestination(accountNumber, bankCode);

  return walletTransaction(async (tx) => {
    await liveWalletActor(tx, actor);
    const liveTarget = await tx.employee.findUniqueOrThrow({
      where: { id: employeeId },
      select: {
        id: true,
        legalName: true,
        status: true,
        isOfflineStaff: true,
        bankName: true,
        accountNumber: true,
        assignments: {
          where: { status: 'ACTIVE' },
          orderBy: [{ isPrimary: 'desc' }, { startsOn: 'desc' }],
          take: 1,
          select: { subsidiaryId: true },
        },
      },
    });
    if (!liveTarget.isOfflineStaff || liveTarget.status !== 'ACTIVE') {
      throw new WalletError('OFFLINE_STAFF_ONLY', 'Target employee is no longer an active offline staff member.', 409);
    }

    const fingerprint = hash(bank);
    const id = randomUUID();
    await tx.$executeRaw`UPDATE "WalletBankAccount" SET "active"=false WHERE "employeeId"=${employeeId} AND "fingerprint"<>${fingerprint}`;
    const [existing] = await tx.$queryRaw<any[]>`SELECT "id" FROM "WalletBankAccount" WHERE "employeeId"=${employeeId} AND "fingerprint"=${fingerprint}`;
    if (existing) {
      await tx.$executeRaw`UPDATE "WalletBankAccount" SET "active"=true,"accountName"=${bank.accountName},"verifiedAt"=now() WHERE "id"=${existing.id}`;
    } else {
      await tx.$executeRaw`INSERT INTO "WalletBankAccount" ("id","employeeId","accountNumber","bankCode","accountName","fingerprint","active") VALUES (${id},${employeeId},${bank.accountNumber},${bank.bankCode},${bank.accountName},${fingerprint},true)`;
    }

    const resolvedBankLabel = bankName || liveTarget.bankName || `Bank (${bank.bankCode})`;
    const needsPrimaryFill = !liveTarget.accountNumber || liveTarget.accountNumber === '000' || liveTarget.bankName === 'Nill';
    await tx.employee.update({
      where: { id: employeeId },
      data: {
        salaryBankName: resolvedBankLabel,
        salaryAccountNumber: bank.accountNumber,
        salaryAccountName: bank.accountName,
        ...(needsPrimaryFill
          ? {
              bankName: resolvedBankLabel,
              accountNumber: bank.accountNumber,
              accountName: bank.accountName,
            }
          : {}),
      },
    });

    const subsidiaryId = liveTarget.assignments[0]?.subsidiaryId || null;
    await tx.auditEvent.create({
      data: {
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: 'BEMS-GROUP',
        subsidiaryId,
        targetType: 'WALLET_BANK',
        targetId: employeeId,
        action: 'OFFLINE_STAFF_BANK_VERIFIED',
        correlationId: existing?.id || id,
        metadata: JSON.stringify({
          employeeName: liveTarget.legalName,
          bankCode: bank.bankCode,
          bankName: resolvedBankLabel,
          lastFour: bank.accountNumber.slice(-4),
          accountName: bank.accountName,
        }),
      },
    });

    return {
      id: existing?.id || id,
      employeeId,
      bankCode: bank.bankCode,
      bankName: resolvedBankLabel,
      lastFour: bank.accountNumber.slice(-4),
      accountName: bank.accountName,
      verified: true,
    };
  });
}

/**
 * Retrieves the active verified WalletBankAccount for an offline staff member.
 * Validates the stored fingerprint to detect tampering.
 */
export async function getVerifiedOfflineStaffBank(
  tx: Prisma.TransactionClient,
  employeeId: string,
  employeeName?: string
): Promise<VerifiedOfflineStaffBank> {
  const [bank] = await tx.$queryRaw<any[]>`
    SELECT "id", "employeeId", "accountNumber", "bankCode", "accountName", "fingerprint", "verifiedAt"
    FROM "WalletBankAccount"
    WHERE "employeeId" = ${employeeId} AND "active" = true
    ORDER BY "verifiedAt" DESC
    LIMIT 1
  `;
  const who = employeeName || 'offline staff member';
  if (!bank || !bank.verifiedAt || !bank.bankCode || !bank.accountNumber) {
    throw new WalletError(
      'OFFLINE_STAFF_BANK_VERIFICATION_REQUIRED',
      `Verify ${who}'s bank account in HR / Staff before staging payroll for direct bank payout.`,
      409
    );
  }
  const expectedFingerprint = hash({
    accountNumber: bank.accountNumber,
    bankCode: bank.bankCode,
    accountName: bank.accountName,
  });
  if (bank.fingerprint !== expectedFingerprint) {
    throw new WalletError(
      'OFFLINE_STAFF_BANK_CHANGED',
      `Reverify ${who}'s bank account before staging payroll.`,
      409
    );
  }
  return {
    id: bank.id,
    employeeId: bank.employeeId,
    accountNumber: bank.accountNumber,
    bankCode: bank.bankCode,
    accountName: bank.accountName,
    verifiedAt: bank.verifiedAt,
  };
}
