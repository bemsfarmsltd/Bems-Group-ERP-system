import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { isStaffAccount } from '@/lib/portal-access';
import { resolveBankCode } from '@/lib/monnify';
import { hash, type WalletActor } from './core';
import { verifyMonnifyDestination } from './provider';

const FAILED_COOLDOWN_MS = 15 * 60 * 1000;
const failedAutoVerifyCache = new Map<string, number>();

export interface AutoVerifiedBank {
  id: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
}

export function clearAutoVerifyFailureCacheForTests() {
  failedAutoVerifyCache.clear();
}

/**
 * Automatically verifies an online staff member's registration bank account via Monnify
 * and persists a genuine, cryptographically fingerprinted `WalletBankAccount` row if not
 * already active. Never fabricates an unverified account and never deactivates other verified
 * accounts owned by the same employee.
 */
export async function ensureRegistrationBankVerified(
  actor: Pick<WalletActor, 'id' | 'role'>
): Promise<AutoVerifiedBank | null> {
  if (!isStaffAccount(actor.role)) return null;

  const employee = await prisma.employee.findUnique({
    where: { id: actor.id },
    select: {
      id: true,
      role: true,
      status: true,
      isOfflineStaff: true,
      bankName: true,
      accountNumber: true,
      salaryBankName: true,
      salaryAccountNumber: true,
    },
  });

  if (
    !employee ||
    !isStaffAccount(employee.role) ||
    !['ACTIVE', 'ON_LEAVE'].includes(employee.status) ||
    employee.isOfflineStaff
  ) {
    return null;
  }

  const regBankName = (employee.salaryBankName || employee.bankName || '').trim();
  const regAccountNumber = (employee.salaryAccountNumber || employee.accountNumber || '').replace(/\D/g, '');
  if (!regBankName || !/^\d{10}$/.test(regAccountNumber)) {
    return null;
  }

  // Fast path: registration account is already active in WalletBankAccount
  const [alreadyActive] = await prisma.$queryRaw<AutoVerifiedBank[]>`
    SELECT "id", "bankCode", "accountNumber", "accountName"
    FROM "WalletBankAccount"
    WHERE "employeeId" = ${employee.id}
      AND "accountNumber" = ${regAccountNumber}
      AND "active" = true
    ORDER BY "verifiedAt" DESC
    LIMIT 1
  `;
  if (alreadyActive) {
    return alreadyActive;
  }

  const bankCode = resolveBankCode(regBankName);
  if (!bankCode) {
    return null;
  }

  const cacheKey = `${employee.id}:${bankCode}:${regAccountNumber}`;
  const failedAt = failedAutoVerifyCache.get(cacheKey);
  if (failedAt && Date.now() - failedAt < FAILED_COOLDOWN_MS) {
    return null;
  }

  let verified: { accountNumber: string; bankCode: string; accountName: string };
  try {
    verified = await verifyMonnifyDestination(regAccountNumber, bankCode);
  } catch (err) {
    failedAutoVerifyCache.set(cacheKey, Date.now());
    console.warn(
      `[Wallet Auto-Verify Bank] Could not auto-verify registration bank for ${employee.id} (${regBankName} / ••••${regAccountNumber.slice(-4)}):`,
      err instanceof Error ? err.message : err
    );
    return null;
  }

  const fingerprint = hash(verified);
  const newId = randomUUID();

  try {
    const [existing] = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "WalletBankAccount"
      WHERE "employeeId" = ${employee.id}
        AND "fingerprint" = ${fingerprint}
      LIMIT 1
    `;
    if (existing) {
      await prisma.$executeRaw`
        UPDATE "WalletBankAccount"
        SET "active" = true, "accountName" = ${verified.accountName}, "verifiedAt" = now()
        WHERE "id" = ${existing.id}
      `;
      failedAutoVerifyCache.delete(cacheKey);
      return {
        id: existing.id,
        bankCode: verified.bankCode,
        accountNumber: verified.accountNumber,
        accountName: verified.accountName,
      };
    }

    await prisma.$executeRaw`
      INSERT INTO "WalletBankAccount" (
        "id", "employeeId", "accountNumber", "bankCode", "accountName", "fingerprint", "active"
      ) VALUES (
        ${newId}, ${employee.id}, ${verified.accountNumber}, ${verified.bankCode},
        ${verified.accountName}, ${fingerprint}, true
      )
    `;
    failedAutoVerifyCache.delete(cacheKey);
    return {
      id: newId,
      bankCode: verified.bankCode,
      accountNumber: verified.accountNumber,
      accountName: verified.accountName,
    };
  } catch (err) {
    // Handle concurrent /api/wallet/me calls racing to insert the same fingerprint
    const [winner] = await prisma.$queryRaw<AutoVerifiedBank[]>`
      SELECT "id", "bankCode", "accountNumber", "accountName"
      FROM "WalletBankAccount"
      WHERE "employeeId" = ${employee.id}
        AND "fingerprint" = ${fingerprint}
        AND "active" = true
      LIMIT 1
    `.catch(() => []);
    if (winner) {
      failedAutoVerifyCache.delete(cacheKey);
      return winner;
    }
    console.warn('[Wallet Auto-Verify Bank] Persist failed:', err instanceof Error ? err.message : err);
    return null;
  }
}
