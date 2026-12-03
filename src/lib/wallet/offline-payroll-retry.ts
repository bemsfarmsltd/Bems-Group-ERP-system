import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { canActorApproveFunds } from '@/lib/gmd-access';
import { WalletActor, WalletError, fundingState, hash, journal, liveWalletActor, requireCommitments, walletJson, walletTransaction } from './core';
import { assertPayoutsEnabled } from './payout-control';
import { checkApprovalPin } from './approval-security';
import { getVerifiedOfflineStaffBank } from './offline-staff-bank';
import { parseOfflinePayrollIdempotencyKey } from './transfer-authorization';
import { processSpecificWalletWithdrawal } from './worker';

function formatNairaMinor(minor: bigint): string {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(Number(minor) / 100);
}

export interface RetryOfflinePayrollInput {
  pin: unknown;
  note?: unknown;
}

export async function retryOfflinePayrollTransfer(
  actor: WalletActor,
  payrollItemId: string,
  input: RetryOfflinePayrollInput,
  sessionHash: string
) {
  requireCommitments();
  await assertPayoutsEnabled();
  if (!sessionHash) {
    throw new WalletError('HUMAN_SESSION_REQUIRED', 'A current authenticated session is required to retry this transfer.', 401);
  }
  if (process.env.BEMS_WALLET_TRANSFERS_ENABLED === 'false') {
    throw new WalletError('WITHDRAWALS_NOT_ACTIVATED', 'Direct bank transfers are not enabled for this environment.', 503);
  }
  if (!(await canActorApproveFunds(actor))) {
    throw new WalletError('GMD_REQUIRED', 'Only the active Group Managing Director (GMD) can retry offline payroll transfers.', 403);
  }
  if (typeof input?.pin !== 'string' || !/^\d{8}$/.test(input.pin)) {
    throw new WalletError('APPROVAL_PIN_REQUIRED', 'Enter your 8-digit wallet approval PIN to authorize this transfer retry.', 403);
  }
  const cleanNote = typeof input?.note === 'string' ? input.note.trim().slice(0, 500) : '';

  // Refresh live Monnify pool balance before locking and reserving principal
  await (await import('./monnify-balance')).ensureWalletFundingFresh(actor, true);

  const queued = await walletTransaction(async (tx) => {
    await assertPayoutsEnabled(tx);
    await liveWalletActor(tx, actor, true);

    // Verify GMD approval PIN inside the transaction and return WalletError without throwing
    // so failedAttempts / lockout counters commit cleanly.
    const pinResult = await checkApprovalPin(tx, actor, input.pin);
    if (pinResult instanceof WalletError) {
      return pinResult;
    }

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'offline-retry:' + payrollItemId}, 0))`;
    await tx.$queryRaw`SELECT "id" FROM "PayrollItem" WHERE "id" = ${payrollItemId} FOR UPDATE`;

    const payrollItem = await tx.payrollItem.findUnique({
      where: { id: payrollItemId },
      include: {
        employee: {
          select: {
            id: true,
            legalName: true,
            employeeNumber: true,
            role: true,
            status: true,
            approvalStatus: true,
            isOfflineStaff: true,
          },
        },
        batch: {
          select: {
            id: true,
            status: true,
            period: { select: { year: true, month: true } },
          },
        },
        disbursement: { select: { id: true } },
      },
    });

    if (!payrollItem) {
      throw new WalletError('NOT_FOUND', 'Payroll item not found.', 404);
    }
    if (!payrollItem.employee.isOfflineStaff) {
      throw new WalletError(
        'OFFLINE_STAFF_ONLY',
        'Only offline direct-to-bank payroll items can be retried here. Online staff withdraw from their BEMS Wallet.',
        409
      );
    }
    if (payrollItem.employeeId === actor.id) {
      throw new WalletError('SELF_APPROVAL', 'You cannot authorize a transfer to your own account.', 403);
    }
    if (
      payrollItem.employee.approvalStatus !== 'APPROVED' ||
      !['ACTIVE', 'ON_LEAVE'].includes(payrollItem.employee.status) ||
      !['STAFF', 'CUSTOM_ADMIN'].includes(payrollItem.employee.role)
    ) {
      throw new WalletError('EMPLOYEE_NOT_ELIGIBLE', 'This staff member is not currently active and approved for payout.', 409);
    }
    if (payrollItem.disbursement) {
      throw new WalletError('ALREADY_PAID', 'This payroll item already has a recorded manual disbursement.', 409);
    }
    if (!['MONNIFY_FAILED', 'MONNIFY_REVERSED'].includes(payrollItem.status)) {
      throw new WalletError(
        'RETRY_NOT_ELIGIBLE',
        payrollItem.status === 'PAID'
          ? 'This offline salary transfer is already marked PAID.'
          : payrollItem.status === 'MONNIFY_PENDING'
            ? 'A Monnify transfer is already pending for this offline salary item.'
            : `Only failed or reversed Monnify offline salary items can be retried (current status: ${payrollItem.status}).`,
        409
      );
    }
    if (payrollItem.currency !== 'NGN' || payrollItem.netMinor <= BigInt(0)) {
      throw new WalletError('CURRENCY_NOT_SUPPORTED', 'A positive NGN net salary is required.', 400);
    }

    const baseKey = `payroll:${payrollItemId}`;
    const retryPrefix = `payroll:${payrollItemId}:retry:%`;
    const priorTransfers = await tx.$queryRaw<
      Array<{ id: string; status: string; reference: string; idempotencyKey: string }>
    >`
      SELECT "id", "status", "reference", "idempotencyKey"
      FROM "WalletWithdrawal"
      WHERE "employeeId" = ${payrollItem.employeeId}
        AND ("idempotencyKey" = ${baseKey} OR "idempotencyKey" LIKE ${retryPrefix})
      ORDER BY "createdAt" DESC
    `;

    const competing = priorTransfers.find((t) =>
      ['HELD', 'SUBMITTING', 'PENDING', 'UNKNOWN', 'SUCCEEDED'].includes(t.status)
    );
    if (competing) {
      throw new WalletError(
        'OFFLINE_TRANSFER_ALREADY_ACTIVE',
        competing.status === 'SUCCEEDED'
          ? `This salary was already settled under Monnify reference ${competing.reference}.`
          : `Transfer ${competing.reference} is currently ${competing.status.toLowerCase()} — wait for reconciliation before retrying.`,
        409
      );
    }

    const maxPriorAttempt = priorTransfers.reduce((max, t) => {
      const parsed = parseOfflinePayrollIdempotencyKey(t.idempotencyKey);
      return parsed ? Math.max(max, parsed.retryAttempt) : max;
    }, 1);
    const nextAttempt = maxPriorAttempt + 1;
    const retryIdempotencyKey = `payroll:${payrollItemId}:retry:${nextAttempt}`;

    const [releaseItem] = await tx.$queryRaw<
      Array<{
        id: string;
        proposalId: string;
        organizationId: string;
        envelopeId: string | null;
        amountMinor: bigint;
        bankSnapshot: string | null;
      }>
    >`
      SELECT i."id", i."proposalId", i."organizationId", i."envelopeId", i."amountMinor", i."bankSnapshot"
      FROM "WalletReleaseItem" i
      JOIN "WalletReleaseProposal" p ON p."id" = i."proposalId"
      WHERE p."status" = 'EXECUTED'
        AND p."approvedById" IS NOT NULL
        AND p."sourceType" = 'PAYROLL_BATCH'
        AND i."sourceType" = 'PAYROLL_ITEM'
        AND i."sourceId" = ${payrollItemId}
        AND i."employeeId" = ${payrollItem.employeeId}
      ORDER BY p."approvedAt" DESC
      LIMIT 1
    `;
    if (!releaseItem) {
      throw new WalletError(
        'ORIGINAL_RELEASE_NOT_FOUND',
        'No executed GMD payroll release record was found for this offline payroll item.',
        409
      );
    }
    const amountMinor = BigInt(releaseItem.amountMinor);
    if (amountMinor !== BigInt(payrollItem.netMinor)) {
      throw new WalletError(
        'AMOUNT_MISMATCH',
        'The payroll item net amount no longer matches the GMD-approved release amount.',
        409
      );
    }

    const verifiedBank = await getVerifiedOfflineStaffBank(tx, payrollItem.employeeId, payrollItem.employee.legalName);
    const offlineBank = {
      bankAccountId: verifiedBank.id,
      accountNumber: verifiedBank.accountNumber,
      bankCode: verifiedBank.bankCode,
      accountName: verifiedBank.accountName,
      isOfflineDirectPay: true,
    };
    const serializedBank = JSON.stringify(offlineBank);
    const previousBankSnapshot = releaseItem.bankSnapshot;
    const bankSnapshotUpdated = previousBankSnapshot !== serializedBank;
    if (bankSnapshotUpdated) {
      await tx.$executeRaw`
        UPDATE "WalletReleaseItem"
        SET "bankSnapshot" = ${serializedBank}
        WHERE "id" = ${releaseItem.id}
      `;
    }

    const fee = BigInt(process.env.BEMS_WALLET_MAX_TRANSFER_FEE_MINOR || '4500');
    const [reserved] = await tx.$queryRaw<Array<{ amount: bigint }>>`
      SELECT COALESCE(sum("feeLimitMinor"), 0)::bigint AS "amount"
      FROM "WalletWithdrawal"
      WHERE "status" IN ('HELD', 'SUBMITTING', 'PENDING', 'UNKNOWN')
    `;
    const state = await fundingState(tx, true);
    const requiredFee = BigInt(reserved?.amount || 0) + fee;
    const feeIncrease = requiredFee > state.feeReserveMinor ? requiredFee - state.feeReserveMinor : BigInt(0);

    let sourceAccountKey: string;
    if (releaseItem.envelopeId) {
      if (fee <= BigInt(0) || feeIncrease > state.freeMinor) {
        throw new WalletError('FEE_RESERVE_INSUFFICIENT', 'Company transfer fee funding is required before retrying.', 409);
      }
      const debited = await tx.$executeRaw`
        UPDATE "WalletBudgetEnvelope"
        SET "remainingMinor" = "remainingMinor" - ${amountMinor}, "version" = "version" + 1
        WHERE "id" = ${releaseItem.envelopeId}
          AND "organizationId" = ${releaseItem.organizationId}
          AND "status" = 'ACTIVE'
          AND "remainingMinor" >= ${amountMinor}
      `;
      if (debited !== 1) {
        throw new WalletError('BUDGET_EXCEEDED', 'The subsidiary budget envelope cannot cover this retry amount.', 409);
      }
      sourceAccountKey = `ENVELOPE:${releaseItem.envelopeId}`;
    } else {
      if (fee <= BigInt(0) || amountMinor + feeIncrease > state.freeMinor) {
        throw new WalletError(
          'INSUFFICIENT_MONNIFY_POOL',
          `Unallocated Monnify balance (${formatNairaMinor(state.freeMinor)}) cannot cover ${formatNairaMinor(amountMinor)} plus transfer fee reserve (${formatNairaMinor(feeIncrease)}). Top up Monnify before retrying.`,
          409
        );
      }
      sourceAccountKey = `MONNIFY_PAYROLL:${releaseItem.organizationId}`;
    }

    if (feeIncrease > BigInt(0)) {
      await tx.$executeRaw`
        UPDATE "WalletFundingPool"
        SET "feeReserveMinor" = ${requiredFee}
        WHERE "id" = 'MONNIFY_NGN'
      `;
    }

    const withdrawalId = randomUUID();
    const reference = `BEMS-S-${withdrawalId}`;
    const monnifyEnv = process.env.MONNIFY_ENVIRONMENT || process.env.MONNIFY_ENV || 'live';
    const sourceAcc = process.env.MONNIFY_SOURCE_ACCOUNT || process.env.MONNIFY_WALLET_ACCOUNT_NUMBER || '';
    const intentHash = hash({ id: releaseItem.proposalId, bank: offlineBank, amount: amountMinor });

    await tx.$executeRaw`
      INSERT INTO "WalletWithdrawal" (
        "id", "employeeId", "targetType", "proposalId", "amountMinor", "feeLimitMinor",
        "reference", "idempotencyKey", "intentHash", "environment", "sourceAccount",
        "bankAccountId", "bankCode", "accountNumber", "accountName"
      ) VALUES (
        ${withdrawalId}, ${payrollItem.employeeId}, 'STAFF', ${releaseItem.proposalId},
        ${amountMinor}, ${fee}, ${reference}, ${retryIdempotencyKey}, ${intentHash},
        ${monnifyEnv}, ${sourceAcc}, ${offlineBank.bankAccountId},
        ${offlineBank.bankCode}, ${offlineBank.accountNumber}, ${offlineBank.accountName}
      )
    `;

    await journal(
      tx,
      actor.id,
      'OFFLINE_SALARY_HELD',
      `${releaseItem.id}:retry:${withdrawalId}`,
      sourceAccountKey,
      `HELD:${withdrawalId}`,
      amountMinor
    );

    await tx.payrollItem.update({
      where: { id: payrollItemId },
      data: { status: 'MONNIFY_PENDING' },
    });

    const org = await tx.organization.findUniqueOrThrow({ where: { id: releaseItem.organizationId } });
    await tx.auditEvent.create({
      data: {
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: org.parentGroupId || org.id,
        subsidiaryId: org.id,
        targetType: 'WALLET_WITHDRAWAL',
        targetId: withdrawalId,
        action: 'GMD_OFFLINE_SALARY_RETRIED',
        correlationId: releaseItem.proposalId,
        metadata: JSON.stringify({
          payrollItemId,
          employeeId: payrollItem.employeeId,
          employeeName: payrollItem.employee.legalName,
          employeeNumber: payrollItem.employee.employeeNumber,
          attempt: nextAttempt,
          previousReference: priorTransfers[0]?.reference || null,
          newReference: reference,
          amountMinor: amountMinor.toString(),
          bankCode: offlineBank.bankCode,
          bankLastFour: offlineBank.accountNumber.slice(-4),
          bankSnapshotUpdated,
          note: cleanNote || null,
        }),
      },
    });

    return {
      withdrawalId,
      reference,
      attempt: nextAttempt,
      amountMinor,
      bankCode: offlineBank.bankCode,
      accountNumber: offlineBank.accountNumber,
      accountName: offlineBank.accountName,
      employeeName: payrollItem.employee.legalName,
    };
  });

  if (queued instanceof WalletError) {
    throw queued;
  }

  // Immediately submit to Monnify so GMD sees live outcome or verbatim rejection message
  let immediateStatus: string = 'HELD';
  let providerStatus: string | null = null;
  let lastError: string | null = null;
  try {
    await processSpecificWalletWithdrawal(queued.withdrawalId);
  } catch (err) {
    console.error('[Offline Payroll Retry Worker Error]', err);
  }

  const [freshWithdrawal] = await prisma.$queryRaw<
    Array<{ status: string; providerStatus: string | null; providerReference: string | null; lastError: string | null }>
  >`
    SELECT "status", "providerStatus", "providerReference", "lastError"
    FROM "WalletWithdrawal"
    WHERE "id" = ${queued.withdrawalId}
    LIMIT 1
  `;
  const freshItem = await prisma.payrollItem.findUnique({
    where: { id: payrollItemId },
    select: { status: true },
  });

  immediateStatus = freshWithdrawal?.status || immediateStatus;
  providerStatus = freshWithdrawal?.providerStatus || null;
  lastError = freshWithdrawal?.lastError || null;

  return walletJson({
    withdrawalId: queued.withdrawalId,
    reference: queued.reference,
    providerReference: freshWithdrawal?.providerReference || null,
    attempt: queued.attempt,
    amountMinor: queued.amountMinor,
    status: immediateStatus,
    providerStatus,
    payrollItemStatus: freshItem?.status || 'MONNIFY_PENDING',
    lastError,
    bankCode: queued.bankCode,
    accountNumber: queued.accountNumber,
    accountName: queued.accountName,
    employeeName: queued.employeeName,
    message:
      immediateStatus === 'SUCCEEDED'
        ? `Monnify confirmed ${formatNairaMinor(queued.amountMinor)} to ${queued.accountName} (••••${queued.accountNumber.slice(-4)}).`
        : immediateStatus === 'FAILED'
          ? lastError || 'Monnify rejected the transfer. Funds have been returned to the free pool.'
          : `Transfer ${queued.reference} has been queued with Monnify (${immediateStatus}).`,
  });
}
