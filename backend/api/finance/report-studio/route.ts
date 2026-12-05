import { walletHttp } from '@/lib/wallet/http';
import { walletJson } from '@/lib/wallet/core';
import { getAllowedSubsidiariesForModule, hasCategoryAccess } from '@/lib/admin-permissions';
import { resolveAuthorizedOrganizationScope } from '@/lib/organizations';
import { prisma } from '@/lib/prisma';
import { invalid } from '@/lib/finance/ledger';
import { formatPayrollPeriodLabel } from '@/lib/payroll-proration';
import { parseOfflinePayrollIdempotencyKey } from '@/lib/wallet/transfer-authorization';
import { canActorManageWithdrawalHold, getStaffWithdrawalHoldMap } from '@/lib/wallet/withdrawal-hold';
import {
  classifySalaryWithdrawalState,
  selectActiveSalaryBatchesPerPeriod,
  summarizeSalaryReportRows,
  type SalaryReportRow,
  type SalaryWithdrawalStatus,
} from '@/lib/finance/salary-report';

export const dynamic = 'force-dynamic';

type ReportView = 'ENTITIES' | 'STAFF' | 'ACCOUNTS' | 'PAYMENT_TYPES' | 'CATEGORIES' | 'RECURRING' | 'SALARY';

const SALARY_STATUS_SORT_ORDER: Record<SalaryWithdrawalStatus, number> = {
  DIRECT_FAILED: 0,
  NOT_WITHDRAWN: 1,
  PARTIALLY_WITHDRAWN: 2,
  IN_TRANSIT: 3,
  DIRECT_PENDING: 4,
  AWAITING_RELEASE: 5,
  WITHDRAWN: 6,
  DIRECT_SETTLED: 7,
  PAID_LEGACY: 8,
};

function resolvePeriodRange(periodParam: string | null, fromParam: string | null, toParam: string | null) {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();

  const key = (periodParam || 'THIS_MONTH').toUpperCase();
  let start: Date;
  let end: Date;
  let label: string;

  if (key === 'LAST_MONTH') {
    start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
    label = start.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  } else if (key === 'YTD') {
    start = new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(y, m, now.getUTCDate(), 23, 59, 59, 999));
    label = `YTD ${y}`;
  } else if (key === 'ALL_TIME') {
    start = new Date(Date.UTC(2020, 0, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(y + 1, 11, 31, 23, 59, 59, 999));
    label = 'All-Time';
  } else if (key === 'CUSTOM' && fromParam && toParam) {
    const parsedFrom = new Date(`${fromParam}T00:00:00.000Z`);
    const parsedTo = new Date(`${toParam}T23:59:59.999Z`);
    if (Number.isNaN(parsedFrom.getTime()) || Number.isNaN(parsedTo.getTime()) || parsedFrom > parsedTo) {
      invalid('Provide a valid custom date range.');
    }
    start = parsedFrom;
    end = parsedTo;
    label = `${fromParam} – ${toParam}`;
  } else {
    start = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(y, m, now.getUTCDate(), 23, 59, 59, 999));
    label = 'This Month';
  }

  return {
    key,
    label,
    start,
    end,
    fromIso: start.toISOString().slice(0, 10),
    toIso: end.toISOString().slice(0, 10),
  };
}

type DrillTransactionItem = {
  id: string;
  reference: string;
  requestNumber: string | null;
  title: string;
  subsidiaryName: string;
  subsidiaryCode: string;
  requesterName: string;
  requesterCode: string;
  category: string;
  requestType: string;
  isRecurring: boolean;
  recurringInterval: string | null;
  approvalStatus: string;
  paymentStatus: string;
  accountabilityStatus: string;
  channel: string;
  amountMinor: string;
  feeMinor: string;
  isSettled: boolean;
  date: string;
};

type BucketAccumulator = {
  id: string;
  name: string;
  code: string;
  subtitle?: string;
  settledTxCount: number;
  totalTxCount: number;
  approvedGrossMinor: bigint;
  chargesMinor: bigint;
  settledMinor: bigint;
  pendingMinor: bigint;
  walletCreditedMinor: bigint;
  awaitingReleaseMinor: bigint;
  totalRequestedMinor: bigint;
  transactions: DrillTransactionItem[];
};

function finalizeBuckets(buckets: BucketAccumulator[]) {
  let totPaidTx = 0;
  let totTx = 0;
  let totApprovedGross = BigInt(0);
  let totCharges = BigInt(0);
  let totNetDisbursable = BigInt(0);
  let totSettled = BigInt(0);
  let totPending = BigInt(0);
  let totWalletCredited = BigInt(0);
  let totAwaitingRelease = BigInt(0);
  let totRequested = BigInt(0);

  const rows = buckets
    .sort((a, b) => Number(b.approvedGrossMinor - a.approvedGrossMinor) || Number(b.totalRequestedMinor - a.totalRequestedMinor) || a.name.localeCompare(b.name))
    .map((b) => {
      const netDisbursableMinor = b.approvedGrossMinor > b.chargesMinor ? b.approvedGrossMinor - b.chargesMinor : BigInt(0);
      const activeExposureMinor = b.settledMinor + b.pendingMinor;
      const denomMinor = activeExposureMinor > BigInt(0) ? activeExposureMinor : b.approvedGrossMinor;
      const settlementPct = denomMinor > BigInt(0)
        ? Math.min(100, Math.round((Number(b.settledMinor) / Number(denomMinor)) * 100))
        : 0;

      totPaidTx += b.settledTxCount;
      totTx += b.totalTxCount;
      totApprovedGross += b.approvedGrossMinor;
      totCharges += b.chargesMinor;
      totNetDisbursable += netDisbursableMinor;
      totSettled += b.settledMinor;
      totPending += b.pendingMinor;
      totWalletCredited += b.walletCreditedMinor;
      totAwaitingRelease += b.awaitingReleaseMinor;
      totRequested += b.totalRequestedMinor;

      return {
        organizationId: b.id,
        name: b.name,
        code: b.code,
        subtitle: b.subtitle || '',
        settledTxCount: b.settledTxCount,
        totalTxCount: b.totalTxCount,
        approvedGrossMinor: b.approvedGrossMinor.toString(),
        chargesMinor: b.chargesMinor.toString(),
        netDisbursableMinor: netDisbursableMinor.toString(),
        settledMinor: b.settledMinor.toString(),
        pendingMinor: b.pendingMinor.toString(),
        walletCreditedMinor: b.walletCreditedMinor.toString(),
        awaitingReleaseMinor: b.awaitingReleaseMinor.toString(),
        totalRequestedMinor: b.totalRequestedMinor.toString(),
        settlementPct,
        transactions: b.transactions.sort((x, y) => y.date.localeCompare(x.date)),
      };
    });

  const totActiveExposure = totSettled + totPending;
  const totDenom = totActiveExposure > BigInt(0) ? totActiveExposure : totApprovedGross;
  const overallSettlementPct = totDenom > BigInt(0)
    ? Math.min(100, Math.round((Number(totSettled) / Number(totDenom)) * 100))
    : 0;

  return {
    rows,
    totals: {
      settledTxCount: totPaidTx,
      totalTxCount: totTx,
      approvedGrossMinor: totApprovedGross.toString(),
      chargesMinor: totCharges.toString(),
      netDisbursableMinor: totNetDisbursable.toString(),
      settledMinor: totSettled.toString(),
      pendingMinor: totPending.toString(),
      walletCreditedMinor: totWalletCredited.toString(),
      awaitingReleaseMinor: totAwaitingRelease.toString(),
      totalRequestedMinor: totRequested.toString(),
      settlementPct: overallSettlementPct,
    },
  };
}

export async function GET(request: Request) {
  return walletHttp(request, async (actor) => {
    if (!hasCategoryAccess(actor.role, actor.customAdminPermissions, 'finance', 'Overview') && !['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'].includes(actor.role)) {
      invalid('Finance access is required to view Report Studio.', 403);
    }

    const url = new URL(request.url);
    const scope = url.searchParams.get('scope');
    const rawView = (url.searchParams.get('view') || 'ENTITIES').toUpperCase();
    const view: ReportView = (['ENTITIES', 'STAFF', 'ACCOUNTS', 'PAYMENT_TYPES', 'CATEGORIES', 'RECURRING', 'SALARY'].includes(rawView)
      ? rawView
      : 'ENTITIES') as ReportView;

    const period = resolvePeriodRange(
      url.searchParams.get('period'),
      url.searchParams.get('from'),
      url.searchParams.get('to'),
    );

    const requested = await resolveAuthorizedOrganizationScope(actor, scope, 'finance');
    const granted = getAllowedSubsidiariesForModule(actor.role, actor.customAdminPermissions, 'finance');
    const allowedIds = requested.organizationIds.filter((id) => granted === 'ALL' || granted.includes(id));

    const organizations = await prisma.organization.findMany({
      where: { status: 'ACTIVE', id: { in: allowedIds } },
      select: { id: true, legalName: true, code: true, type: true },
      orderBy: { legalName: 'asc' },
    });

    if (!organizations.length) {
      invalid('No authorized organization scope is available.', 403);
    }

    const orgIds = organizations.map((o) => o.id);
    const orgMap = new Map(organizations.map((o) => [o.id, o]));

    if (view === 'SALARY') {
      const requestedPayrollPeriodId = (url.searchParams.get('payrollPeriodId') || '').trim();
      const orgIdSet = new Set(orgIds);

      const allBatches = await prisma.payrollBatch.findMany({
        where: {
          status: { not: 'CANCELED' },
          items: { some: {} },
        },
        select: {
          id: true,
          periodId: true,
          version: true,
          payrollType: true,
          status: true,
          approvedAt: true,
          createdAt: true,
          period: {
            select: { id: true, year: true, month: true },
          },
        },
        orderBy: [
          { period: { year: 'desc' } },
          { period: { month: 'desc' } },
          { version: 'desc' },
        ],
      });

      // Keep the latest REGULAR batch per period PLUS all non-canceled SUPPLEMENTAL batches for that period
      const { primaryByPeriod, includedBatches, batchesByPeriodId } = selectActiveSalaryBatchesPerPeriod(allBatches);
      const availablePayrollPeriods = primaryByPeriod.map((b) => ({
        id: b.period.id,
        year: b.period.year,
        month: b.period.month,
        label: formatPayrollPeriodLabel(b.period.year, b.period.month),
        batchStatus: b.status,
      }));

      let selectedBatches = includedBatches;
      let selectedPayrollPeriodId = 'ALL';

      if (requestedPayrollPeriodId && requestedPayrollPeriodId !== 'ALL') {
        selectedBatches = batchesByPeriodId.get(requestedPayrollPeriodId) || [];
        selectedPayrollPeriodId = requestedPayrollPeriodId;
      } else if (period.key !== 'ALL_TIME') {
        const matchedPeriodIds = primaryByPeriod
          .filter((b) => {
            const periodBatches = batchesByPeriodId.get(b.period.id) || [b];
            return periodBatches.some((pb) => {
              const anchor = pb.approvedAt ?? new Date(Date.UTC(pb.period.year, pb.period.month - 1, 3, 12, 0, 0));
              return (
                (anchor >= period.start && anchor <= period.end) ||
                (pb.createdAt >= period.start && pb.createdAt <= period.end)
              );
            });
          })
          .map((b) => b.period.id);

        if (matchedPeriodIds.length > 0) {
          selectedBatches = matchedPeriodIds.flatMap((pid) => batchesByPeriodId.get(pid) || []);
          if (matchedPeriodIds.length === 1) selectedPayrollPeriodId = matchedPeriodIds[0];
        } else if (period.key === 'THIS_MONTH' && primaryByPeriod.length > 0) {
          // Default to latest active/credited payroll period (Regular + any Supplemental runs) when opening This Month before payday
          const latestPeriodId = primaryByPeriod[0].period.id;
          selectedBatches = batchesByPeriodId.get(latestPeriodId) || [primaryByPeriod[0]];
          selectedPayrollPeriodId = latestPeriodId;
        } else {
          selectedBatches = [];
        }
      }

      const selectedBatchIds = selectedBatches.map((b) => b.id);
      const payrollItems = selectedBatchIds.length
        ? await prisma.payrollItem.findMany({
            where: { batchId: { in: selectedBatchIds } },
            include: {
              batch: {
                select: {
                  id: true,
                  status: true,
                  periodId: true,
                  period: { select: { id: true, year: true, month: true } },
                },
              },
              employee: {
                select: {
                  id: true,
                  legalName: true,
                  employeeNumber: true,
                  workEmail: true,
                  status: true,
                  isOfflineStaff: true,
                  assignments: {
                    where: { status: 'ACTIVE' },
                    orderBy: [{ isPrimary: 'desc' }, { startsOn: 'desc' }],
                    take: 1,
                    select: { subsidiaryId: true },
                  },
                },
              },
              allocations: {
                select: { subsidiaryId: true },
                take: 1,
              },
              disbursement: {
                select: { id: true, paidAt: true, status: true },
              },
            },
          })
        : [];

      const scopedItems = payrollItems.filter((item) => {
        const subId = item.allocations[0]?.subsidiaryId || item.employee.assignments[0]?.subsidiaryId;
        return Boolean(subId && orgIdSet.has(subId));
      });

      const scopedItemIds = scopedItems.map((i) => i.id);
      const scopedEmpIds = [...new Set(scopedItems.map((i) => i.employeeId))];

      const [creditLotRows, offlineWithdrawalRows, reminderRows] = scopedItemIds.length
        ? await Promise.all([
            prisma.$queryRaw<
              Array<{
                id: string;
                proposalId: string;
                payrollItemId: string;
                organizationId: string;
                amountMinor: bigint;
                availableMinor: bigint;
                heldMinor: bigint;
                settledMinor: bigint;
                frozen: boolean;
                createdAt: Date;
              }>
            >`
              SELECT "id", "proposalId", "payrollItemId", "organizationId", "amountMinor", "availableMinor", "heldMinor", "settledMinor", "frozen", "createdAt"
              FROM "WalletCreditLot"
              WHERE "category" = 'SALARY'
                AND "payrollItemId" = ANY(${scopedItemIds}::text[])
            `.catch(() => []),
            prisma.$queryRaw<
              Array<{
                id: string;
                employeeId: string;
                proposalId: string | null;
                reference: string;
                status: string;
                amountMinor: bigint;
                feeMinor: bigint;
                bankCode: string;
                accountNumber: string;
                accountName: string;
                lastError: string | null;
                idempotencyKey: string;
                updatedAt: Date;
              }>
            >`
              SELECT "id", "employeeId", "proposalId", "reference", "status", "amountMinor", "feeMinor", "bankCode", "accountNumber", "accountName", "lastError", "idempotencyKey", "updatedAt"
              FROM "WalletWithdrawal"
              WHERE "employeeId" = ANY(${scopedEmpIds}::text[])
                AND "idempotencyKey" LIKE 'payroll:%'
              ORDER BY "updatedAt" DESC
            `.catch(() => []),
            prisma.systemNotification
              .findMany({
                where: {
                  employeeId: { in: scopedEmpIds },
                  kind: 'SALARY_WITHDRAWAL_REMINDER',
                },
                select: { employeeId: true, createdAt: true, metadata: true },
                orderBy: { createdAt: 'desc' },
              })
              .catch(() => []),
          ])
        : [[], [], []];

      const lotIds = creditLotRows.map((l) => l.id);
      const allocationRows = lotIds.length
        ? await prisma.$queryRaw<
            Array<{
              creditLotId: string;
              withdrawalId: string;
              allocatedMinor: bigint;
              reference: string;
              status: string;
              feeMinor: bigint;
              bankCode: string;
              accountNumber: string;
              accountName: string;
              lastError: string | null;
              updatedAt: Date;
            }>
          >`
            SELECT
              a."creditLotId",
              a."withdrawalId",
              a."amountMinor" AS "allocatedMinor",
              w."reference",
              w."status",
              w."feeMinor",
              w."bankCode",
              w."accountNumber",
              w."accountName",
              w."lastError",
              w."updatedAt"
            FROM "WalletWithdrawalAllocation" a
            JOIN "WalletWithdrawal" w ON w."id" = a."withdrawalId"
            WHERE a."creditLotId" = ANY(${lotIds}::text[])
            ORDER BY w."updatedAt" DESC
          `.catch(() => [])
        : [];

      const lotByPayrollItemId = new Map(creditLotRows.map((l) => [l.payrollItemId, l]));
      const transfersByLotId = new Map<string, typeof allocationRows>();
      for (const a of allocationRows) {
        const list = transfersByLotId.get(a.creditLotId) || [];
        list.push(a);
        transfersByLotId.set(a.creditLotId, list);
      }

      const offlineTransfersByItemId = new Map<string, typeof offlineWithdrawalRows>();
      for (const w of offlineWithdrawalRows) {
        const parsed = parseOfflinePayrollIdempotencyKey(w.idempotencyKey);
        if (!parsed) continue;
        const list = offlineTransfersByItemId.get(parsed.payrollItemId) || [];
        list.push(w);
        offlineTransfersByItemId.set(parsed.payrollItemId, list);
      }

      const lastNotifiedByItemId = new Map<string, Date>();
      const lastNotifiedByEmpId = new Map<string, Date>();
      for (const r of reminderRows) {
        const meta = (r.metadata && typeof r.metadata === 'object' ? r.metadata : null) as Record<string, any> | null;
        if (meta?.payrollItemId && !lastNotifiedByItemId.has(String(meta.payrollItemId))) {
          lastNotifiedByItemId.set(String(meta.payrollItemId), r.createdAt);
        }
        if (!lastNotifiedByEmpId.has(r.employeeId)) {
          lastNotifiedByEmpId.set(r.employeeId, r.createdAt);
        }
      }

      const holdMap = scopedEmpIds.length
        ? await getStaffWithdrawalHoldMap(scopedEmpIds, prisma).catch(() => new Map())
        : new Map();

      const proposalIds = [
        ...new Set([
          ...creditLotRows.map((l) => l.proposalId).filter(Boolean),
          ...offlineWithdrawalRows.map((w) => w.proposalId).filter((v): v is string => Boolean(v)),
        ]),
      ];
      const proposalApproverRows = proposalIds.length
        ? await prisma.$queryRaw<
            Array<{
              proposalId: string;
              approvedByName: string | null;
              approvedByRole: string | null;
              approvedAt: Date | null;
            }>
          >`
            SELECT
              p."id" AS "proposalId",
              e."legalName" AS "approvedByName",
              e."role" AS "approvedByRole",
              p."approvedAt"
            FROM "WalletReleaseProposal" p
            LEFT JOIN "Employee" e ON e."id" = p."approvedById"
            WHERE p."id" = ANY(${proposalIds}::text[])
          `.catch(() => [])
        : [];
      const approverByProposalId = new Map(proposalApproverRows.map((r) => [r.proposalId, r]));

      const now = new Date();
      const salaryRows: SalaryReportRow[] = scopedItems.map((item) => {
        const lot = lotByPayrollItemId.get(item.id) || null;
        const offlineList = offlineTransfersByItemId.get(item.id) || [];
        const proposalId = lot?.proposalId || offlineList.find((w) => w.proposalId)?.proposalId || null;
        const approver = proposalId ? approverByProposalId.get(proposalId) || null : null;
        const empHold = holdMap.get(item.employeeId) || null;
        const isWithdrawalFrozen = Boolean(
          lot?.frozen || (empHold?.held && (empHold.scope === 'ALL' || empHold.scope === 'SALARY'))
        );
        const withdrawalHoldReason = empHold?.held ? empHold.reason : null;
        const subId = lot?.organizationId || item.allocations[0]?.subsidiaryId || item.employee.assignments[0]?.subsidiaryId || orgIds[0];
        const org = orgMap.get(subId);

        const linkedTransfers = item.employee.isOfflineStaff
          ? (offlineTransfersByItemId.get(item.id) || []).map((w) => ({
              id: w.id,
              reference: w.reference,
              status: w.status,
              amountMinor: BigInt(w.amountMinor),
              feeMinor: BigInt(w.feeMinor || 0),
              bankCode: w.bankCode,
              accountNumber: w.accountNumber,
              accountName: w.accountName,
              lastError: w.lastError,
              updatedAt: w.updatedAt,
            }))
          : lot
            ? (transfersByLotId.get(lot.id) || []).map((a) => ({
                id: a.withdrawalId,
                reference: a.reference,
                status: a.status,
                amountMinor: BigInt(a.allocatedMinor),
                feeMinor: BigInt(a.feeMinor || 0),
                bankCode: a.bankCode,
                accountNumber: a.accountNumber,
                accountName: a.accountName,
                lastError: a.lastError,
                updatedAt: a.updatedAt,
              }))
            : [];

        const empFallbackReminder = lastNotifiedByEmpId.get(item.employeeId);
        const lastNotifiedAt =
          lastNotifiedByItemId.get(item.id) ||
          (empFallbackReminder && lot && empFallbackReminder >= lot.createdAt ? empFallbackReminder : null);

        const classified = classifySalaryWithdrawalState({
          isOfflineStaff: Boolean(item.employee.isOfflineStaff),
          payrollItemStatus: item.status,
          batchStatus: item.batch.status,
          netMinor: BigInt(item.netMinor),
          hasManualDisbursement: Boolean(item.disbursement),
          manualDisbursementPaidAt: item.disbursement?.paidAt ?? null,
          workEmail: item.employee.workEmail,
          employeeActive: ['ACTIVE', 'ON_LEAVE'].includes(item.employee.status),
          creditLot: lot
            ? {
                amountMinor: BigInt(lot.amountMinor),
                availableMinor: BigInt(lot.availableMinor),
                heldMinor: BigInt(lot.heldMinor),
                settledMinor: BigInt(lot.settledMinor),
                createdAt: lot.createdAt,
              }
            : null,
          transfers: linkedTransfers,
          lastNotifiedAt,
          isWithdrawalFrozen,
          now,
        });

        const denom = classified.creditedMinor > BigInt(0) ? classified.creditedMinor : BigInt(item.netMinor);
        const settlementPct =
          denom > BigInt(0) ? Math.min(100, Math.round((Number(classified.withdrawnMinor) / Number(denom)) * 100)) : 0;

        return {
          payrollItemId: item.id,
          batchId: item.batch.id,
          periodId: item.batch.period.id,
          periodLabel: formatPayrollPeriodLabel(item.batch.period.year, item.batch.period.month),
          paydayYear: item.batch.period.year,
          paydayMonth: item.batch.period.month,
          employeeId: item.employee.id,
          employeeName: item.employee.legalName,
          employeeNumber: item.employee.employeeNumber,
          workEmail: item.employee.workEmail,
          subsidiaryId: subId,
          subsidiaryName: org?.legalName || 'BEMS Group',
          subsidiaryCode: org?.code || 'BEMS',
          isOfflineStaff: Boolean(item.employee.isOfflineStaff),
          payrollItemStatus: item.status,
          withdrawalStatus: classified.withdrawalStatus,
          grossMinor: BigInt(item.grossMinor).toString(),
          deductionsMinor: BigInt(item.employeeDeductionsMinor).toString(),
          netMinor: BigInt(item.netMinor).toString(),
          creditedMinor: classified.creditedMinor.toString(),
          withdrawnMinor: classified.withdrawnMinor.toString(),
          inTransitMinor: classified.inTransitMinor.toString(),
          unwithdrawnMinor: classified.unwithdrawnMinor.toString(),
          chargesMinor: classified.chargesMinor.toString(),
          settlementPct,
          creditedAt: classified.creditedAt,
          withdrawnAt: classified.withdrawnAt,
          lastNotifiedAt: classified.lastNotifiedAt,
          notifyCooldownActive: classified.notifyCooldownActive,
          canNotify: classified.canNotify,
          isWithdrawalFrozen,
          withdrawalHoldReason,
          approvedByName: approver?.approvedByName || null,
          approvedByRole: approver?.approvedByRole || null,
          approvedAt: approver?.approvedAt instanceof Date ? approver.approvedAt.toISOString() : approver?.approvedAt ? String(approver.approvedAt) : null,
          transfers: linkedTransfers.map((t) => ({
            id: t.id,
            reference: t.reference,
            status: t.status,
            amountMinor: t.amountMinor.toString(),
            feeMinor: t.feeMinor.toString(),
            bankCode: t.bankCode,
            accountNumber: t.accountNumber,
            accountName: t.accountName,
            lastError: t.lastError,
            updatedAt: t.updatedAt instanceof Date ? t.updatedAt.toISOString() : String(t.updatedAt),
          })),
        };
      });

      salaryRows.sort((a, b) => {
        const orderDiff = SALARY_STATUS_SORT_ORDER[a.withdrawalStatus] - SALARY_STATUS_SORT_ORDER[b.withdrawalStatus];
        if (orderDiff !== 0) return orderDiff;
        if (a.withdrawnAt && b.withdrawnAt && a.withdrawnAt !== b.withdrawnAt) {
          return b.withdrawnAt.localeCompare(a.withdrawnAt);
        }
        return a.employeeName.localeCompare(b.employeeName);
      });

      const salarySummary = summarizeSalaryReportRows(salaryRows);
      const scopeSlug = requested.isGroup ? 'ALL-SCOPES' : organizations[0].code;
      const statementRef = `BEMS-REP-${period.key}-SALARY-${scopeSlug}`;

      return walletJson({
        view: 'SALARY',
        statementRef,
        period: {
          key: period.key,
          label: period.label,
          from: period.fromIso,
          to: period.toIso,
        },
        selectedPayrollPeriodId,
        availablePayrollPeriods,
        canManageWithdrawalHolds: canActorManageWithdrawalHold(actor as any),
        salarySummary,
        salaryRows,
        kpis: {
          approvedGrossMinor: salarySummary.creditedMinor,
          chargesMinor: salarySummary.chargesMinor,
          netSettledMinor: salarySummary.withdrawnMinor,
          pendingMinor: (BigInt(salarySummary.unwithdrawnMinor) + BigInt(salarySummary.inTransitMinor)).toString(),
          walletCreditedMinor: salarySummary.unwithdrawnMinor,
          awaitingReleaseMinor: salarySummary.inTransitMinor,
          totalRequestedMinor: salarySummary.totalNetMinor,
          settledTxCount: salarySummary.withdrawnStaffCount,
          totalTxCount: salarySummary.totalStaffCount,
          settlementPct: salarySummary.withdrawalPct,
          accountabilityClosedCount: salarySummary.withdrawnStaffCount,
          accountabilityTotalCount: salarySummary.totalStaffCount,
          accountabilityRatePct: salarySummary.withdrawalPct,
        },
        rows: [],
        totals: {
          settledTxCount: salarySummary.withdrawnStaffCount,
          totalTxCount: salarySummary.totalStaffCount,
          approvedGrossMinor: salarySummary.creditedMinor,
          chargesMinor: salarySummary.chargesMinor,
          netDisbursableMinor: salarySummary.totalNetMinor,
          settledMinor: salarySummary.withdrawnMinor,
          pendingMinor: (BigInt(salarySummary.unwithdrawnMinor) + BigInt(salarySummary.inTransitMinor)).toString(),
          walletCreditedMinor: salarySummary.unwithdrawnMinor,
          awaitingReleaseMinor: salarySummary.inTransitMinor,
          totalRequestedMinor: salarySummary.totalNetMinor,
          settlementPct: salarySummary.withdrawalPct,
        },
      });
    }

    const [requests, disbursements, walletWithdrawals, companyAccounts] = await Promise.all([
      prisma.expenditureRequest.findMany({
        where: {
          subsidiaryId: { in: orgIds },
          createdAt: { gte: period.start, lte: period.end },
          approvalStatus: { not: 'DRAFT' },
        },
        select: {
          id: true,
          requestNumber: true,
          title: true,
          subsidiaryId: true,
          requestedById: true,
          requestType: true,
          category: true,
          isRecurring: true,
          recurringInterval: true,
          amountMinor: true,
          approvalStatus: true,
          paymentStatus: true,
          accountabilityStatus: true,
          createdAt: true,
          requester: {
            select: {
              id: true,
              legalName: true,
              employeeNumber: true,
              role: true,
            },
          },
          vendor: {
            select: {
              id: true,
              name: true,
            },
          },
          disbursements: {
            select: {
              id: true,
              bankName: true,
              externalReference: true,
              paidAt: true,
              status: true,
            },
            orderBy: { paidAt: 'desc' },
            take: 1,
          },
        },
      }),
      prisma.disbursement.findMany({
        where: {
          payerOrgId: { in: orgIds },
          paidAt: { gte: period.start, lte: period.end },
        },
        select: {
          id: true,
          payerOrgId: true,
          requestId: true,
          beneficiaryEmployeeId: true,
          beneficiaryName: true,
          externalReference: true,
          bankName: true,
          amountMinor: true,
          status: true,
          paidAt: true,
        },
      }),
      prisma.walletWithdrawal.findMany({
        where: {
          createdAt: { gte: period.start, lte: period.end },
          status: { in: ['SUCCESS', 'SETTLED', 'COMPLETED', 'SUBMITTED', 'PROCESSING'] },
        },
        select: {
          id: true,
          employeeId: true,
          requestId: true,
          sourceAccount: true,
          bankCode: true,
          accountName: true,
          feeMinor: true,
          amountMinor: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.companyBankAccount.findMany({
        where: { organizationId: { in: orgIds } },
        select: { id: true, bankName: true, accountNumber: true, organizationId: true },
      }),
    ]);

    let accountabilityClosedCount = 0;
    let accountabilityTotalCount = 0;
    const reqMap = new Map<string, (typeof requests)[number]>();
    for (const r of requests) {
      reqMap.set(r.id, r);
      if (r.approvalStatus === 'APPROVED') {
        accountabilityTotalCount += 1;
        if (r.accountabilityStatus === 'VERIFIED' || r.accountabilityStatus === 'CLOSED') {
          accountabilityClosedCount += 1;
        }
      }
    }

    const feesByRequest = new Map<string, bigint>();
    for (const w of walletWithdrawals) {
      if (!w.requestId) continue;
      feesByRequest.set(w.requestId, (feesByRequest.get(w.requestId) ?? BigInt(0)) + (w.feeMinor ?? BigInt(0)));
    }

    const buckets = new Map<string, BucketAccumulator>();
    const getOrCreate = (id: string, name: string, code: string, subtitle?: string): BucketAccumulator => {
      const existing = buckets.get(id);
      if (existing) return existing;
      const created: BucketAccumulator = {
        id,
        name,
        code,
        subtitle,
        settledTxCount: 0,
        totalTxCount: 0,
        approvedGrossMinor: BigInt(0),
        chargesMinor: BigInt(0),
        settledMinor: BigInt(0),
        pendingMinor: BigInt(0),
        walletCreditedMinor: BigInt(0),
        awaitingReleaseMinor: BigInt(0),
        totalRequestedMinor: BigInt(0),
        transactions: [],
      };
      buckets.set(id, created);
      return created;
    };

    const SETTLED_PAYMENT_STATUSES = new Set([
      'PAID',
      'RECIPIENT_CONFIRMED',
      'SETTLED',
      'COMPLETED',
      'DISBURSED',
      'MONNIFY_SUCCEEDED',
    ]);
    const REJECTED_APPROVAL_STATUSES = new Set(['REJECTED', 'DECLINED', 'CANCELLED']);

    const applyRequestToBucket = (b: BucketAccumulator, r: (typeof requests)[number]) => {
      const isSettled = SETTLED_PAYMENT_STATUSES.has(r.paymentStatus);
      const isRejected = REJECTED_APPROVAL_STATUSES.has(r.approvalStatus);
      const fee = feesByRequest.get(r.id) ?? BigInt(0);
      const org = orgMap.get(r.subsidiaryId);
      const disb = r.disbursements?.[0];
      b.totalTxCount += 1;
      b.totalRequestedMinor += r.amountMinor;
      if (r.approvalStatus === 'APPROVED' || isSettled) {
        b.approvedGrossMinor += r.amountMinor;
      }
      if (isSettled) {
        b.settledTxCount += 1;
        b.settledMinor += r.amountMinor;
      } else if (!isRejected) {
        b.pendingMinor += r.amountMinor;
        if (r.paymentStatus === 'WALLET_CREDITED') {
          b.walletCreditedMinor += r.amountMinor;
        } else {
          b.awaitingReleaseMinor += r.amountMinor;
        }
      }
      b.chargesMinor += fee;

      b.transactions.push({
        id: r.id,
        reference: r.requestNumber,
        requestNumber: r.requestNumber,
        title: r.title,
        subsidiaryName: org?.legalName || 'BEMS Group',
        subsidiaryCode: org?.code || 'BEMS',
        requesterName: r.vendor?.name ? `${r.requester?.legalName || 'Staff'} → ${r.vendor.name}` : (r.requester?.legalName || 'Staff Member'),
        requesterCode: r.requester?.employeeNumber || r.requester?.role || 'STAFF',
        category: r.category || 'GENERAL',
        requestType: r.requestType || 'ORDINARY',
        isRecurring: Boolean(r.isRecurring),
        recurringInterval: r.recurringInterval || null,
        approvalStatus: r.approvalStatus,
        paymentStatus: r.paymentStatus,
        accountabilityStatus: r.accountabilityStatus || 'NOT_REQUIRED',
        channel: disb?.bankName || (isSettled ? 'Monnify / Wallet Release' : r.paymentStatus === 'WALLET_CREDITED' ? 'BEMS Staff Wallet (Awaiting Withdrawal)' : 'Awaiting Release'),
        amountMinor: r.amountMinor.toString(),
        feeMinor: fee.toString(),
        isSettled,
        date: (disb?.paidAt || r.createdAt).toISOString(),
      });
    };

    const applyDisbursementToBucket = (b: BucketAccumulator, d: (typeof disbursements)[number]) => {
      const isSettled = SETTLED_PAYMENT_STATUSES.has(d.status);
      const org = orgMap.get(d.payerOrgId);
      const linkedReq = d.requestId ? reqMap.get(d.requestId) : undefined;
      b.totalTxCount += 1;
      b.approvedGrossMinor += d.amountMinor;
      b.totalRequestedMinor += d.amountMinor;
      if (isSettled) {
        b.settledTxCount += 1;
        b.settledMinor += d.amountMinor;
      } else {
        b.pendingMinor += d.amountMinor;
        b.awaitingReleaseMinor += d.amountMinor;
      }
      b.transactions.push({
        id: d.id,
        reference: linkedReq?.requestNumber || d.externalReference || `DISB-${d.id.slice(0, 8)}`,
        requestNumber: linkedReq?.requestNumber || null,
        title: linkedReq?.title || `Disbursement to ${d.beneficiaryName || 'Beneficiary'}`,
        subsidiaryName: org?.legalName || 'BEMS Group',
        subsidiaryCode: org?.code || 'BEMS',
        requesterName: d.beneficiaryName || linkedReq?.requester?.legalName || 'Beneficiary',
        requesterCode: linkedReq?.requester?.employeeNumber || 'DISBURSEMENT',
        category: linkedReq?.category || 'DISBURSEMENT',
        requestType: linkedReq?.requestType || 'DIRECT_DISBURSEMENT',
        isRecurring: Boolean(linkedReq?.isRecurring),
        recurringInterval: linkedReq?.recurringInterval || null,
        approvalStatus: linkedReq?.approvalStatus || 'APPROVED',
        paymentStatus: d.status,
        accountabilityStatus: linkedReq?.accountabilityStatus || 'NOT_REQUIRED',
        channel: d.bankName || 'Bank Transfer',
        amountMinor: d.amountMinor.toString(),
        feeMinor: '0',
        isSettled,
        date: d.paidAt.toISOString(),
      });
    };

    if (view === 'ENTITIES') {
      for (const org of organizations) {
        getOrCreate(org.id, org.legalName, org.code, org.type);
      }
      for (const r of requests) {
        const b = buckets.get(r.subsidiaryId);
        if (!b) continue;
        applyRequestToBucket(b, r);
      }
      for (const d of disbursements) {
        if (SETTLED_PAYMENT_STATUSES.has(d.status) && !d.requestId) {
          const b = buckets.get(d.payerOrgId);
          if (b) applyDisbursementToBucket(b, d);
        }
      }
    } else if (view === 'STAFF') {
      const activeStaff = await prisma.employee.findMany({
        where: { status: 'ACTIVE', assignments: { some: { subsidiaryId: { in: orgIds }, status: 'ACTIVE' } } },
        select: {
          id: true,
          legalName: true,
          employeeNumber: true,
          role: true,
          assignments: { where: { status: 'ACTIVE' }, select: { subsidiaryId: true }, take: 1 },
        },
        orderBy: { legalName: 'asc' },
      });
      for (const emp of activeStaff) {
        const empOrgId = emp.assignments[0]?.subsidiaryId;
        const orgCode = (empOrgId && orgMap.get(empOrgId)?.code) || '';
        getOrCreate(emp.id, emp.legalName, emp.employeeNumber || emp.role, orgCode);
      }
      for (const r of requests) {
        const b = getOrCreate(
          r.requestedById,
          r.requester?.legalName || 'Staff Member',
          r.requester?.employeeNumber || r.requester?.role || 'STAFF',
          orgMap.get(r.subsidiaryId)?.code || '',
        );
        applyRequestToBucket(b, r);
      }
    } else if (view === 'ACCOUNTS') {
      getOrCreate('MONNIFY_MAIN', 'Monnify Treasury Wallet (Group Pool)', 'MONNIFY-POOL', 'WALLET');
      for (const acc of companyAccounts) {
        const orgCode = orgMap.get(acc.organizationId)?.code || '';
        getOrCreate(`BANK:${acc.bankName}`, acc.bankName, acc.accountNumber.slice(-4).padStart(4, '•'), orgCode);
      }
      for (const d of disbursements) {
        const b = getOrCreate(`BANK:${d.bankName || 'Bank Transfer'}`, d.bankName || 'Bank Transfer', 'BANK', orgMap.get(d.payerOrgId)?.code);
        applyDisbursementToBucket(b, d);
      }
      for (const w of walletWithdrawals) {
        const b = buckets.get('MONNIFY_MAIN')!;
        const isSettled = ['SUCCESS', 'SETTLED', 'COMPLETED'].includes(w.status);
        const linkedReq = w.requestId ? reqMap.get(w.requestId) : undefined;
        const org = linkedReq ? orgMap.get(linkedReq.subsidiaryId) : undefined;
        b.totalTxCount += 1;
        b.approvedGrossMinor += w.amountMinor;
        b.totalRequestedMinor += w.amountMinor;
        b.chargesMinor += w.feeMinor ?? BigInt(0);
        if (isSettled) {
          b.settledTxCount += 1;
          b.settledMinor += w.amountMinor;
        } else {
          b.pendingMinor += w.amountMinor;
          b.walletCreditedMinor += w.amountMinor;
        }
        b.transactions.push({
          id: w.id,
          reference: linkedReq?.requestNumber || `WDR-${w.id.slice(0, 8)}`,
          requestNumber: linkedReq?.requestNumber || null,
          title: linkedReq?.title || `Wallet Withdrawal (${w.accountName || 'Staff'})`,
          subsidiaryName: org?.legalName || 'BEMS Group',
          subsidiaryCode: org?.code || 'BEMS',
          requesterName: w.accountName || linkedReq?.requester?.legalName || 'Staff Member',
          requesterCode: linkedReq?.requester?.employeeNumber || 'WALLET',
          category: linkedReq?.category || 'WALLET_WITHDRAWAL',
          requestType: linkedReq?.requestType || 'WALLET',
          isRecurring: Boolean(linkedReq?.isRecurring),
          recurringInterval: linkedReq?.recurringInterval || null,
          approvalStatus: 'APPROVED',
          paymentStatus: w.status,
          accountabilityStatus: linkedReq?.accountabilityStatus || 'NOT_REQUIRED',
          channel: 'Monnify Treasury Wallet',
          amountMinor: w.amountMinor.toString(),
          feeMinor: (w.feeMinor ?? BigInt(0)).toString(),
          isSettled,
          date: w.createdAt.toISOString(),
        });
      }
    } else if (view === 'PAYMENT_TYPES') {
      for (const r of requests) {
        const typeKey = r.requestType || 'ORDINARY';
        const b = getOrCreate(typeKey, typeKey.replaceAll('_', ' '), typeKey, 'Request Flow');
        applyRequestToBucket(b, r);
      }
      const payrollDisb = disbursements.filter((d) => !d.requestId);
      if (payrollDisb.length > 0) {
        const b = getOrCreate('PAYROLL', 'Payroll & Salary Disbursements', 'PAYROLL', 'Salary Run');
        for (const d of payrollDisb) {
          applyDisbursementToBucket(b, d);
        }
      }
    } else if (view === 'CATEGORIES') {
      for (const r of requests) {
        const cat = r.category || 'UNCATEGORIZED';
        const b = getOrCreate(cat, cat.replaceAll('_', ' '), cat, 'Expense Category');
        applyRequestToBucket(b, r);
      }
    } else if (view === 'RECURRING') {
      getOrCreate('RECURRING_MONTHLY', 'Recurring Commitments (Monthly / Periodic)', 'RECURRING', 'Scheduled');
      getOrCreate('ONE_OFF', 'One-Off Expenditure Requests', 'ONE-OFF', 'Ad-hoc');
      for (const r of requests) {
        const key = r.isRecurring ? 'RECURRING_MONTHLY' : 'ONE_OFF';
        const b = buckets.get(key)!;
        applyRequestToBucket(b, r);
      }
    }

    const { rows, totals } = finalizeBuckets(Array.from(buckets.values()));
    const accountabilityRatePct = accountabilityTotalCount > 0
      ? Math.round((accountabilityClosedCount / accountabilityTotalCount) * 100)
      : 100;

    const scopeSlug = requested.isGroup ? 'ALL-SCOPES' : organizations[0].code;
    const statementRef = `BEMS-REP-${period.key}-${view}-${scopeSlug}`;

    return walletJson({
      view,
      statementRef,
      period: {
        key: period.key,
        label: period.label,
        from: period.fromIso,
        to: period.toIso,
      },
      kpis: {
        approvedGrossMinor: totals.approvedGrossMinor,
        chargesMinor: totals.chargesMinor,
        netSettledMinor: totals.settledMinor,
        pendingMinor: totals.pendingMinor,
        walletCreditedMinor: totals.walletCreditedMinor,
        awaitingReleaseMinor: totals.awaitingReleaseMinor,
        totalRequestedMinor: totals.totalRequestedMinor,
        settledTxCount: totals.settledTxCount,
        totalTxCount: totals.totalTxCount,
        settlementPct: totals.settlementPct,
        accountabilityClosedCount,
        accountabilityTotalCount,
        accountabilityRatePct,
      },
      rows,
      totals,
    });
  });
}
