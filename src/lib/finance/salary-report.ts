export type SalaryWithdrawalStatus =
  | 'WITHDRAWN'
  | 'PARTIALLY_WITHDRAWN'
  | 'IN_TRANSIT'
  | 'NOT_WITHDRAWN'
  | 'DIRECT_SETTLED'
  | 'DIRECT_PENDING'
  | 'DIRECT_FAILED'
  | 'PAID_LEGACY'
  | 'AWAITING_RELEASE';

export const SALARY_REMINDER_COOLDOWN_MINUTES = 30;

export interface SalaryBatchCandidate {
  id: string;
  periodId: string;
  version: number;
  payrollType: string;
  status: string;
  approvedAt: Date | null;
  createdAt: Date;
  period: { id: string; year: number; month: number };
}

/**
 * Keeps the latest REGULAR batch per payroll period PLUS every non-canceled SUPPLEMENTAL batch
 * in that period so supplemental runs merge cleanly with the regular register instead of shadowing it.
 */
export function selectActiveSalaryBatchesPerPeriod<T extends SalaryBatchCandidate>(allBatches: T[]): {
  primaryByPeriod: T[];
  includedBatches: T[];
  batchesByPeriodId: Map<string, T[]>;
} {
  const regularByPeriod = new Map<string, T>();
  const fallbackByPeriod = new Map<string, T>();
  const supplementalsByPeriod = new Map<string, T[]>();

  for (const b of allBatches) {
    if (!fallbackByPeriod.has(b.periodId)) {
      fallbackByPeriod.set(b.periodId, b);
    }
    if (b.payrollType === 'SUPPLEMENTAL') {
      const list = supplementalsByPeriod.get(b.periodId) || [];
      list.push(b);
      supplementalsByPeriod.set(b.periodId, list);
    } else if (!regularByPeriod.has(b.periodId)) {
      regularByPeriod.set(b.periodId, b);
    }
  }

  const periodIds = [...new Set(allBatches.map((b) => b.periodId))];
  const primaryByPeriod: T[] = [];
  const includedBatches: T[] = [];
  const batchesByPeriodId = new Map<string, T[]>();

  for (const periodId of periodIds) {
    const primary = regularByPeriod.get(periodId) || fallbackByPeriod.get(periodId);
    if (!primary) continue;
    primaryByPeriod.push(primary);
    const periodGroup: T[] = [primary];
    const sups = supplementalsByPeriod.get(periodId) || [];
    for (const s of sups) {
      if (s.id !== primary.id) {
        periodGroup.push(s);
      }
    }
    batchesByPeriodId.set(periodId, periodGroup);
    includedBatches.push(...periodGroup);
  }

  return { primaryByPeriod, includedBatches, batchesByPeriodId };
}

export interface SalaryWithdrawalTransferDetail {
  id: string;
  reference: string;
  status: string;
  amountMinor: string;
  feeMinor: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  lastError: string | null;
  updatedAt: string;
}

export interface SalaryReportRow {
  payrollItemId: string;
  batchId: string;
  periodId: string;
  periodLabel: string;
  paydayYear: number;
  paydayMonth: number;
  employeeId: string;
  employeeName: string;
  employeeNumber: string;
  workEmail: string | null;
  subsidiaryId: string;
  subsidiaryName: string;
  subsidiaryCode: string;
  isOfflineStaff: boolean;
  payrollItemStatus: string;
  withdrawalStatus: SalaryWithdrawalStatus;
  grossMinor: string;
  deductionsMinor: string;
  netMinor: string;
  creditedMinor: string;
  withdrawnMinor: string;
  inTransitMinor: string;
  unwithdrawnMinor: string;
  chargesMinor: string;
  settlementPct: number;
  creditedAt: string | null;
  withdrawnAt: string | null;
  lastNotifiedAt: string | null;
  notifyCooldownActive: boolean;
  canNotify: boolean;
  isWithdrawalFrozen?: boolean;
  withdrawalHoldReason?: string | null;
  approvedByName?: string | null;
  approvedByRole?: string | null;
  approvedAt?: string | null;
  transfers: SalaryWithdrawalTransferDetail[];
}

export interface SalaryReportSummary {
  totalStaffCount: number;
  withdrawnStaffCount: number;
  partialStaffCount: number;
  inTransitStaffCount: number;
  notWithdrawnStaffCount: number;
  offlineDirectCount: number;
  offlineSettledCount: number;
  offlinePendingCount: number;
  offlineFailedCount: number;
  legacyPaidCount: number;
  awaitingReleaseCount: number;
  notifiableCount: number;
  notifiedCount: number;
  totalGrossMinor: string;
  totalNetMinor: string;
  creditedMinor: string;
  withdrawnMinor: string;
  inTransitMinor: string;
  unwithdrawnMinor: string;
  chargesMinor: string;
  withdrawalPct: number;
}

export interface ClassifySalaryInput {
  isOfflineStaff: boolean;
  payrollItemStatus: string;
  batchStatus: string;
  netMinor: bigint;
  hasManualDisbursement: boolean;
  manualDisbursementPaidAt?: Date | string | null;
  workEmail: string | null;
  employeeActive: boolean;
  creditLot?: {
    amountMinor: bigint;
    availableMinor: bigint;
    heldMinor: bigint;
    settledMinor: bigint;
    createdAt: Date | string;
  } | null;
  transfers: Array<{
    id: string;
    reference: string;
    status: string;
    amountMinor: bigint;
    feeMinor: bigint;
    bankCode: string;
    accountNumber: string;
    accountName: string;
    lastError: string | null;
    updatedAt: Date | string;
  }>;
  lastNotifiedAt?: Date | string | null;
  isWithdrawalFrozen?: boolean;
  now?: Date;
}

function toIso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString();
  const parsed = new Date(d);
  return Number.isNaN(parsed.getTime()) ? String(d) : parsed.toISOString();
}

export function isValidStaffEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  if (!clean || clean.endsWith('@bems.internal')) return false;
  return /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(clean);
}

export function classifySalaryWithdrawalState(input: ClassifySalaryInput) {
  const now = input.now ?? new Date();
  const lastNotifiedIso = toIso(input.lastNotifiedAt);
  const lastNotifiedMs = lastNotifiedIso ? new Date(lastNotifiedIso).getTime() : 0;
  const notifyCooldownActive =
    lastNotifiedMs > 0 && now.getTime() - lastNotifiedMs < SALARY_REMINDER_COOLDOWN_MINUTES * 60 * 1000;

  const succeededTransfers = input.transfers
    .filter((t) => t.status === 'SUCCEEDED')
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const activeTransfers = input.transfers.filter((t) =>
    ['HELD', 'SUBMITTING', 'PENDING', 'UNKNOWN'].includes(t.status)
  );

  const chargesMinor = input.transfers.reduce((sum, t) => sum + BigInt(t.feeMinor || 0), BigInt(0));

  // 1. Offline staff (direct-to-bank via Monnify or legacy manual disbursement)
  if (input.isOfflineStaff) {
    if (succeededTransfers.length > 0 || input.payrollItemStatus === 'PAID' || input.hasManualDisbursement) {
      const settledMinor = succeededTransfers.length > 0
        ? succeededTransfers.reduce((s, t) => s + BigInt(t.amountMinor), BigInt(0))
        : input.netMinor;
      return {
        withdrawalStatus: (succeededTransfers.length > 0 ? 'DIRECT_SETTLED' : 'PAID_LEGACY') as SalaryWithdrawalStatus,
        creditedMinor: input.netMinor,
        withdrawnMinor: settledMinor,
        inTransitMinor: BigInt(0),
        unwithdrawnMinor: BigInt(0),
        chargesMinor,
        creditedAt: toIso(succeededTransfers[0]?.updatedAt ?? input.manualDisbursementPaidAt),
        withdrawnAt: toIso(succeededTransfers[0]?.updatedAt ?? input.manualDisbursementPaidAt),
        lastNotifiedAt: lastNotifiedIso,
        notifyCooldownActive,
        canNotify: false,
      };
    }
    if (activeTransfers.length > 0 || input.payrollItemStatus === 'MONNIFY_PENDING') {
      return {
        withdrawalStatus: 'DIRECT_PENDING' as SalaryWithdrawalStatus,
        creditedMinor: input.netMinor,
        withdrawnMinor: BigInt(0),
        inTransitMinor: input.netMinor,
        unwithdrawnMinor: BigInt(0),
        chargesMinor,
        creditedAt: toIso(activeTransfers[0]?.updatedAt),
        withdrawnAt: null,
        lastNotifiedAt: lastNotifiedIso,
        notifyCooldownActive,
        canNotify: false,
      };
    }
    if (['MONNIFY_FAILED', 'MONNIFY_REVERSED'].includes(input.payrollItemStatus)) {
      return {
        withdrawalStatus: 'DIRECT_FAILED' as SalaryWithdrawalStatus,
        creditedMinor: input.netMinor,
        withdrawnMinor: BigInt(0),
        inTransitMinor: BigInt(0),
        unwithdrawnMinor: input.netMinor,
        chargesMinor,
        creditedAt: null,
        withdrawnAt: null,
        lastNotifiedAt: lastNotifiedIso,
        notifyCooldownActive,
        canNotify: false,
      };
    }
    return {
      withdrawalStatus: 'AWAITING_RELEASE' as SalaryWithdrawalStatus,
      creditedMinor: BigInt(0),
      withdrawnMinor: BigInt(0),
      inTransitMinor: BigInt(0),
      unwithdrawnMinor: BigInt(0),
      chargesMinor,
      creditedAt: null,
      withdrawnAt: null,
      lastNotifiedAt: lastNotifiedIso,
      notifyCooldownActive,
      canNotify: false,
    };
  }

  // 2. Online staff with a WalletCreditLot (canonical funded-wallet salary release)
  if (input.creditLot) {
    const creditedMinor = BigInt(input.creditLot.amountMinor);
    const withdrawnMinor = BigInt(input.creditLot.settledMinor);
    const inTransitMinor = BigInt(input.creditLot.heldMinor);
    const unwithdrawnMinor = BigInt(input.creditLot.availableMinor);

    let withdrawalStatus: SalaryWithdrawalStatus;
    if (unwithdrawnMinor <= BigInt(0) && inTransitMinor <= BigInt(0) && withdrawnMinor > BigInt(0)) {
      withdrawalStatus = 'WITHDRAWN';
    } else if (withdrawnMinor > BigInt(0) && (unwithdrawnMinor > BigInt(0) || inTransitMinor > BigInt(0))) {
      withdrawalStatus = 'PARTIALLY_WITHDRAWN';
    } else if (inTransitMinor > BigInt(0) && withdrawnMinor <= BigInt(0)) {
      withdrawalStatus = 'IN_TRANSIT';
    } else {
      withdrawalStatus = 'NOT_WITHDRAWN';
    }

    const canNotify =
      !input.isWithdrawalFrozen &&
      unwithdrawnMinor > BigInt(0) &&
      input.employeeActive &&
      isValidStaffEmail(input.workEmail);

    return {
      withdrawalStatus,
      creditedMinor,
      withdrawnMinor,
      inTransitMinor,
      unwithdrawnMinor,
      chargesMinor,
      creditedAt: toIso(input.creditLot.createdAt),
      withdrawnAt: succeededTransfers.length > 0 ? toIso(succeededTransfers[0].updatedAt) : null,
      lastNotifiedAt: lastNotifiedIso,
      notifyCooldownActive,
      canNotify,
    };
  }

  // 3. Legacy / manually settled batches (e.g., October 2026 PAID before wallet launch)
  if (input.payrollItemStatus === 'PAID' || input.batchStatus === 'PAID' || input.hasManualDisbursement) {
    return {
      withdrawalStatus: 'PAID_LEGACY' as SalaryWithdrawalStatus,
      creditedMinor: input.netMinor,
      withdrawnMinor: input.netMinor,
      inTransitMinor: BigInt(0),
      unwithdrawnMinor: BigInt(0),
      chargesMinor,
      creditedAt: toIso(input.manualDisbursementPaidAt),
      withdrawnAt: toIso(input.manualDisbursementPaidAt),
      lastNotifiedAt: lastNotifiedIso,
      notifyCooldownActive,
      canNotify: false,
    };
  }

  // 4. Unreleased payroll item (DRAFT / SUBMITTED / APPROVED before wallet release)
  return {
    withdrawalStatus: 'AWAITING_RELEASE' as SalaryWithdrawalStatus,
    creditedMinor: BigInt(0),
    withdrawnMinor: BigInt(0),
    inTransitMinor: BigInt(0),
    unwithdrawnMinor: BigInt(0),
    chargesMinor,
    creditedAt: null,
    withdrawnAt: null,
    lastNotifiedAt: lastNotifiedIso,
    notifyCooldownActive,
    canNotify: false,
  };
}

export function summarizeSalaryReportRows(rows: SalaryReportRow[]): SalaryReportSummary {
  let totalGross = BigInt(0);
  let totalNet = BigInt(0);
  let credited = BigInt(0);
  let withdrawn = BigInt(0);
  let inTransit = BigInt(0);
  let unwithdrawn = BigInt(0);
  let charges = BigInt(0);

  let withdrawnStaffCount = 0;
  let partialStaffCount = 0;
  let inTransitStaffCount = 0;
  let notWithdrawnStaffCount = 0;
  let offlineDirectCount = 0;
  let offlineSettledCount = 0;
  let offlinePendingCount = 0;
  let offlineFailedCount = 0;
  let legacyPaidCount = 0;
  let awaitingReleaseCount = 0;
  let notifiableCount = 0;
  let notifiedCount = 0;

  for (const r of rows) {
    totalGross += BigInt(r.grossMinor || '0');
    totalNet += BigInt(r.netMinor || '0');
    credited += BigInt(r.creditedMinor || '0');
    withdrawn += BigInt(r.withdrawnMinor || '0');
    inTransit += BigInt(r.inTransitMinor || '0');
    unwithdrawn += BigInt(r.unwithdrawnMinor || '0');
    charges += BigInt(r.chargesMinor || '0');

    if (r.isOfflineStaff) offlineDirectCount++;
    if (r.canNotify) notifiableCount++;
    if (r.lastNotifiedAt) notifiedCount++;

    switch (r.withdrawalStatus) {
      case 'WITHDRAWN':
        withdrawnStaffCount++;
        break;
      case 'PARTIALLY_WITHDRAWN':
        partialStaffCount++;
        break;
      case 'IN_TRANSIT':
        inTransitStaffCount++;
        break;
      case 'NOT_WITHDRAWN':
        notWithdrawnStaffCount++;
        break;
      case 'DIRECT_SETTLED':
        offlineSettledCount++;
        withdrawnStaffCount++;
        break;
      case 'DIRECT_PENDING':
        offlinePendingCount++;
        inTransitStaffCount++;
        break;
      case 'DIRECT_FAILED':
        offlineFailedCount++;
        break;
      case 'PAID_LEGACY':
        legacyPaidCount++;
        withdrawnStaffCount++;
        break;
      case 'AWAITING_RELEASE':
        awaitingReleaseCount++;
        break;
    }
  }

  const denom = credited > BigInt(0) ? credited : totalNet;
  const withdrawalPct = denom > BigInt(0) ? Math.min(100, Math.round((Number(withdrawn) / Number(denom)) * 100)) : 0;

  return {
    totalStaffCount: rows.length,
    withdrawnStaffCount,
    partialStaffCount,
    inTransitStaffCount,
    notWithdrawnStaffCount,
    offlineDirectCount,
    offlineSettledCount,
    offlinePendingCount,
    offlineFailedCount,
    legacyPaidCount,
    awaitingReleaseCount,
    notifiableCount,
    notifiedCount,
    totalGrossMinor: totalGross.toString(),
    totalNetMinor: totalNet.toString(),
    creditedMinor: credited.toString(),
    withdrawnMinor: withdrawn.toString(),
    inTransitMinor: inTransit.toString(),
    unwithdrawnMinor: unwithdrawn.toString(),
    chargesMinor: charges.toString(),
    withdrawalPct,
  };
}
