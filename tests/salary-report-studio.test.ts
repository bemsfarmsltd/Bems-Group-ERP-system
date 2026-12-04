import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockState = vi.hoisted(() => ({
  payrollItems: [] as any[],
  creditLots: [] as any[],
  recentReminders: [] as any[],
  allowedOrgIds: ['org-1', 'org-2'],
  sendSalaryWithdrawalReminderEmail: vi.fn(),
  dispatchNotification: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    payrollItem: {
      findMany: vi.fn(async () => mockState.payrollItems),
    },
    systemNotification: {
      findMany: vi.fn(async () => mockState.recentReminders),
    },
    auditEvent: {
      create: mockState.auditCreate,
    },
    $queryRaw: vi.fn(async () => mockState.creditLots),
  },
}));

vi.mock('@/lib/organizations', () => ({
  resolveAuthorizedOrganizationScope: vi.fn(async () => ({
    organizationIds: mockState.allowedOrgIds,
    isGroup: true,
  })),
}));

vi.mock('@/lib/admin-permissions', () => ({
  getAllowedSubsidiariesForModule: vi.fn(() => 'ALL'),
  hasCategoryAccess: vi.fn(() => false),
}));

vi.mock('@/lib/email', () => ({
  sendSalaryWithdrawalReminderEmail: mockState.sendSalaryWithdrawalReminderEmail,
}));

vi.mock('@/lib/notifications/service', () => ({
  dispatchNotification: mockState.dispatchNotification,
}));

import {
  classifySalaryWithdrawalState,
  selectActiveSalaryBatchesPerPeriod,
  summarizeSalaryReportRows,
  type SalaryReportRow,
} from '@/lib/finance/salary-report';
import { notifyUnwithdrawnSalaryStaff } from '@/lib/finance/salary-notify';

const gmdActor: any = {
  id: 'gmd-1',
  role: 'GMD',
  legalName: 'Dr. Pastra',
  workEmail: 'gmd@bems.ng',
  employeeNumber: 'BEMS-GMD-001',
};

const staffActor: any = {
  id: 'staff-1',
  role: 'STAFF',
  legalName: 'Regular Staff',
  workEmail: 'staff@bems.ng',
  employeeNumber: 'BEMS-STF-001',
};

describe('Report Studio — By Salary Withdrawal Classification & Summary', () => {
  it('classifies WITHDRAWN, PARTIALLY_WITHDRAWN, IN_TRANSIT, NOT_WITHDRAWN, OFFLINE, and LEGACY accurately', () => {
    const now = new Date('2026-12-03T06:00:00.000Z');

    const withdrawn = classifySalaryWithdrawalState({
      isOfflineStaff: false,
      payrollItemStatus: 'WALLET_CREDITED',
      batchStatus: 'WALLET_CREDITED',
      netMinor: BigInt(20_000_000),
      hasManualDisbursement: false,
      workEmail: 'henry@bems.ng',
      employeeActive: true,
      creditLot: {
        amountMinor: BigInt(20_000_000),
        availableMinor: BigInt(0),
        heldMinor: BigInt(0),
        settledMinor: BigInt(20_000_000),
        createdAt: new Date('2026-12-02T16:14:41.000Z'),
      },
      transfers: [
        {
          id: 'w-1',
          reference: 'BEMS-W-1',
          status: 'SUCCEEDED',
          amountMinor: BigInt(20_000_000),
          feeMinor: BigInt(4000),
          bankCode: '999992',
          accountNumber: '9152777303',
          accountName: 'HENRY ADELEKE',
          lastError: null,
          updatedAt: new Date('2026-12-03T04:00:11.000Z'),
        },
      ],
      now,
    });
    expect(withdrawn.withdrawalStatus).toBe('WITHDRAWN');
    expect(withdrawn.canNotify).toBe(false);
    expect(withdrawn.withdrawnAt).toBe('2026-12-03T04:00:11.000Z');
    expect(withdrawn.chargesMinor).toBe(BigInt(4000));

    const partial = classifySalaryWithdrawalState({
      isOfflineStaff: false,
      payrollItemStatus: 'WALLET_CREDITED',
      batchStatus: 'WALLET_CREDITED',
      netMinor: BigInt(10_000_000),
      hasManualDisbursement: false,
      workEmail: 'woyike@bems.ng',
      employeeActive: true,
      creditLot: {
        amountMinor: BigInt(10_000_000),
        availableMinor: BigInt(4_000_000),
        heldMinor: BigInt(0),
        settledMinor: BigInt(6_000_000),
        createdAt: new Date('2026-12-02T16:14:41.000Z'),
      },
      transfers: [
        {
          id: 'w-2',
          reference: 'BEMS-W-2',
          status: 'SUCCEEDED',
          amountMinor: BigInt(6_000_000),
          feeMinor: BigInt(2000),
          bankCode: '044',
          accountNumber: '1234567890',
          accountName: 'WOYIKE DESTINY',
          lastError: null,
          updatedAt: new Date('2026-12-03T04:25:00.000Z'),
        },
      ],
      now,
    });
    expect(partial.withdrawalStatus).toBe('PARTIALLY_WITHDRAWN');
    expect(partial.canNotify).toBe(true);
    expect(partial.unwithdrawnMinor).toBe(BigInt(4_000_000));

    const inTransit = classifySalaryWithdrawalState({
      isOfflineStaff: false,
      payrollItemStatus: 'WALLET_CREDITED',
      batchStatus: 'WALLET_CREDITED',
      netMinor: BigInt(5_000_000),
      hasManualDisbursement: false,
      workEmail: 'transit@bems.ng',
      employeeActive: true,
      creditLot: {
        amountMinor: BigInt(5_000_000),
        availableMinor: BigInt(0),
        heldMinor: BigInt(5_000_000),
        settledMinor: BigInt(0),
        createdAt: new Date('2026-12-02T16:14:41.000Z'),
      },
      transfers: [],
      now,
    });
    expect(inTransit.withdrawalStatus).toBe('IN_TRANSIT');
    expect(inTransit.canNotify).toBe(false);

    const notWithdrawnCooldown = classifySalaryWithdrawalState({
      isOfflineStaff: false,
      payrollItemStatus: 'WALLET_CREDITED',
      batchStatus: 'WALLET_CREDITED',
      netMinor: BigInt(10_000_000),
      hasManualDisbursement: false,
      workEmail: 'pending@bems.ng',
      employeeActive: true,
      creditLot: {
        amountMinor: BigInt(10_000_000),
        availableMinor: BigInt(10_000_000),
        heldMinor: BigInt(0),
        settledMinor: BigInt(0),
        createdAt: new Date('2026-12-02T16:14:41.000Z'),
      },
      transfers: [],
      lastNotifiedAt: new Date('2026-12-03T05:45:00.000Z'), // 15 mins ago
      now,
    });
    expect(notWithdrawnCooldown.withdrawalStatus).toBe('NOT_WITHDRAWN');
    expect(notWithdrawnCooldown.canNotify).toBe(true);
    expect(notWithdrawnCooldown.notifyCooldownActive).toBe(true);

    const offlineFailed = classifySalaryWithdrawalState({
      isOfflineStaff: true,
      payrollItemStatus: 'MONNIFY_FAILED',
      batchStatus: 'WALLET_CREDITED',
      netMinor: BigInt(6_000_000),
      hasManualDisbursement: false,
      workEmail: 'offline.bems-gro-2026-1352@bems.internal',
      employeeActive: true,
      creditLot: null,
      transfers: [],
      now,
    });
    expect(offlineFailed.withdrawalStatus).toBe('DIRECT_FAILED');
    expect(offlineFailed.canNotify).toBe(false);

    const legacyPaid = classifySalaryWithdrawalState({
      isOfflineStaff: false,
      payrollItemStatus: 'PAID',
      batchStatus: 'PAID',
      netMinor: BigInt(15_000_000),
      hasManualDisbursement: true,
      workEmail: 'legacy@bems.ng',
      employeeActive: true,
      creditLot: null,
      transfers: [],
      now,
    });
    expect(legacyPaid.withdrawalStatus).toBe('PAID_LEGACY');
    expect(legacyPaid.canNotify).toBe(false);
  });

  it('summarizes consolidated salary rows accurately', () => {
    const rows: SalaryReportRow[] = [
      {
        payrollItemId: 'pi-1',
        batchId: 'b-1',
        periodId: 'p-1',
        periodLabel: 'November 2026',
        paydayYear: 2026,
        paydayMonth: 12,
        employeeId: 'e-1',
        employeeName: 'Staff A',
        employeeNumber: 'BEMS-001',
        workEmail: 'a@bems.ng',
        subsidiaryId: 'org-1',
        subsidiaryName: 'BEMS Group',
        subsidiaryCode: 'BEMS',
        isOfflineStaff: false,
        payrollItemStatus: 'WALLET_CREDITED',
        withdrawalStatus: 'WITHDRAWN',
        grossMinor: '20000000',
        deductionsMinor: '0',
        netMinor: '20000000',
        creditedMinor: '20000000',
        withdrawnMinor: '20000000',
        inTransitMinor: '0',
        unwithdrawnMinor: '0',
        chargesMinor: '4000',
        settlementPct: 100,
        creditedAt: '2026-12-02T16:14:41.000Z',
        withdrawnAt: '2026-12-03T04:00:00.000Z',
        lastNotifiedAt: null,
        notifyCooldownActive: false,
        canNotify: false,
        transfers: [],
      },
      {
        payrollItemId: 'pi-2',
        batchId: 'b-1',
        periodId: 'p-1',
        periodLabel: 'November 2026',
        paydayYear: 2026,
        paydayMonth: 12,
        employeeId: 'e-2',
        employeeName: 'Staff B',
        employeeNumber: 'BEMS-002',
        workEmail: 'b@bems.ng',
        subsidiaryId: 'org-1',
        subsidiaryName: 'BEMS Group',
        subsidiaryCode: 'BEMS',
        isOfflineStaff: false,
        payrollItemStatus: 'WALLET_CREDITED',
        withdrawalStatus: 'NOT_WITHDRAWN',
        grossMinor: '10000000',
        deductionsMinor: '0',
        netMinor: '10000000',
        creditedMinor: '10000000',
        withdrawnMinor: '0',
        inTransitMinor: '0',
        unwithdrawnMinor: '10000000',
        chargesMinor: '0',
        settlementPct: 0,
        creditedAt: '2026-12-02T16:14:41.000Z',
        withdrawnAt: null,
        lastNotifiedAt: null,
        notifyCooldownActive: false,
        canNotify: true,
        transfers: [],
      },
    ];

    const summary = summarizeSalaryReportRows(rows);
    expect(summary.totalStaffCount).toBe(2);
    expect(summary.withdrawnStaffCount).toBe(1);
    expect(summary.notWithdrawnStaffCount).toBe(1);
    expect(summary.notifiableCount).toBe(1);
    expect(summary.creditedMinor).toBe('30000000');
    expect(summary.withdrawnMinor).toBe('20000000');
    expect(summary.unwithdrawnMinor).toBe('10000000');
    expect(summary.chargesMinor).toBe('4000');
    expect(summary.withdrawalPct).toBe(67);
  });
});

describe('Report Studio — Salary Withdrawal Reminder Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.payrollItems = [];
    mockState.creditLots = [];
    mockState.recentReminders = [];
    mockState.allowedOrgIds = ['org-1'];
    mockState.sendSalaryWithdrawalReminderEmail.mockResolvedValue({ success: true, messageId: 'resend-1' });
    mockState.dispatchNotification.mockResolvedValue({ id: 'notif-1' });
    mockState.auditCreate.mockResolvedValue({ id: 'audit-1' });
  });

  it('rejects non-executive STAFF actors with 403', async () => {
    await expect(
      notifyUnwithdrawnSalaryStaff(staffActor, { payrollItemIds: ['pi-1'] })
    ).rejects.toMatchObject({ code: 'NOT_PERMITTED', status: 403 });
  });

  it('notifies genuinely unwithdrawn staff while skipping already-withdrawn, cooldown, and offline staff', async () => {
    mockState.payrollItems = [
      {
        id: 'pi-unwithdrawn',
        employeeId: 'emp-1',
        batch: { id: 'b-1', period: { year: 2026, month: 12 } },
        allocations: [{ subsidiaryId: 'org-1' }],
        employee: {
          id: 'emp-1',
          legalName: 'Unwithdrawn Staff',
          employeeNumber: 'BEMS-001',
          workEmail: 'unwithdrawn@bems.ng',
          status: 'ACTIVE',
          approvalStatus: 'APPROVED',
          isOfflineStaff: false,
          assignments: [{ subsidiaryId: 'org-1' }],
        },
      },
      {
        id: 'pi-already-withdrawn',
        employeeId: 'emp-2',
        batch: { id: 'b-1', period: { year: 2026, month: 12 } },
        allocations: [{ subsidiaryId: 'org-1' }],
        employee: {
          id: 'emp-2',
          legalName: 'Already Withdrew',
          employeeNumber: 'BEMS-002',
          workEmail: 'withdrew@bems.ng',
          status: 'ACTIVE',
          approvalStatus: 'APPROVED',
          isOfflineStaff: false,
          assignments: [{ subsidiaryId: 'org-1' }],
        },
      },
      {
        id: 'pi-cooldown',
        employeeId: 'emp-3',
        batch: { id: 'b-1', period: { year: 2026, month: 12 } },
        allocations: [{ subsidiaryId: 'org-1' }],
        employee: {
          id: 'emp-3',
          legalName: 'Recently Reminded',
          employeeNumber: 'BEMS-003',
          workEmail: 'cooldown@bems.ng',
          status: 'ACTIVE',
          approvalStatus: 'APPROVED',
          isOfflineStaff: false,
          assignments: [{ subsidiaryId: 'org-1' }],
        },
      },
      {
        id: 'pi-offline',
        employeeId: 'emp-4',
        batch: { id: 'b-1', period: { year: 2026, month: 12 } },
        allocations: [{ subsidiaryId: 'org-1' }],
        employee: {
          id: 'emp-4',
          legalName: 'Offline Staff',
          employeeNumber: 'BEMS-004',
          workEmail: 'offline@bems.internal',
          status: 'ACTIVE',
          approvalStatus: 'APPROVED',
          isOfflineStaff: true,
          assignments: [{ subsidiaryId: 'org-1' }],
        },
      },
    ];

    mockState.creditLots = [
      {
        id: 'lot-1',
        payrollItemId: 'pi-unwithdrawn',
        organizationId: 'org-1',
        amountMinor: BigInt(10_000_000),
        availableMinor: BigInt(10_000_000),
        settledMinor: BigInt(0),
      },
      {
        id: 'lot-2',
        payrollItemId: 'pi-already-withdrawn',
        organizationId: 'org-1',
        amountMinor: BigInt(10_000_000),
        availableMinor: BigInt(0),
        settledMinor: BigInt(10_000_000),
      },
      {
        id: 'lot-3',
        payrollItemId: 'pi-cooldown',
        organizationId: 'org-1',
        amountMinor: BigInt(10_000_000),
        availableMinor: BigInt(10_000_000),
        settledMinor: BigInt(0),
      },
    ];

    mockState.recentReminders = [
      {
        employeeId: 'emp-3',
        createdAt: new Date(),
        metadata: { payrollItemId: 'pi-cooldown' },
      },
    ];

    const res = await notifyUnwithdrawnSalaryStaff(
      gmdActor,
      { payrollItemIds: ['pi-unwithdrawn', 'pi-already-withdrawn', 'pi-cooldown', 'pi-offline'] },
      { paceMs: 0 }
    );

    expect(res.notifiedCount).toBe(1);
    expect(res.skippedAlreadyWithdrawn).toBe(1);
    expect(res.skippedCooldown).toBe(1);
    expect(res.skippedIneligible).toBe(1);
    expect(res.failedCount).toBe(0);
    expect(mockState.sendSalaryWithdrawalReminderEmail).toHaveBeenCalledTimes(1);
    expect(mockState.sendSalaryWithdrawalReminderEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'unwithdrawn@bems.ng',
        periodName: 'November 2026',
        unwithdrawnMinor: 10_000_000,
      })
    );
    expect(mockState.dispatchNotification).toHaveBeenCalledTimes(1);
  });

  it('merges the latest REGULAR batch with all SUPPLEMENTAL batches in a payroll period without shadowing', () => {
    const novPeriod = { id: 'p-nov', year: 2026, month: 12 };
    const octPeriod = { id: 'p-oct', year: 2026, month: 11 };

    const result = selectActiveSalaryBatchesPerPeriod([
      // Ordered period desc, version desc (exact Prisma order)
      {
        id: 'nov-v8-sup',
        periodId: 'p-nov',
        version: 8,
        payrollType: 'SUPPLEMENTAL',
        status: 'SUBMITTED',
        approvedAt: null,
        createdAt: new Date('2026-12-04T14:00:00Z'),
        period: novPeriod,
      },
      {
        id: 'nov-v7-reg',
        periodId: 'p-nov',
        version: 7,
        payrollType: 'REGULAR',
        status: 'WALLET_CREDITED',
        approvedAt: new Date('2026-12-02T16:14:41Z'),
        createdAt: new Date('2026-12-01T10:00:00Z'),
        period: novPeriod,
      },
      {
        id: 'nov-v6-reg-old',
        periodId: 'p-nov',
        version: 6,
        payrollType: 'REGULAR',
        status: 'DRAFT',
        approvedAt: null,
        createdAt: new Date('2026-11-30T10:00:00Z'),
        period: novPeriod,
      },
      {
        id: 'oct-v2-reg',
        periodId: 'p-oct',
        version: 2,
        payrollType: 'REGULAR',
        status: 'PAID',
        approvedAt: new Date('2026-11-03T12:00:00Z'),
        createdAt: new Date('2026-11-01T10:00:00Z'),
        period: octPeriod,
      },
    ]);

    // One primary period option per month using the latest REGULAR batch
    expect(result.primaryByPeriod.map((b) => b.id)).toEqual(['nov-v7-reg', 'oct-v2-reg']);
    // November includes BOTH Regular v7 AND Supplemental v8, excluding stale Regular v6
    expect(result.batchesByPeriodId.get('p-nov')?.map((b) => b.id)).toEqual(['nov-v7-reg', 'nov-v8-sup']);
    expect(result.batchesByPeriodId.get('p-oct')?.map((b) => b.id)).toEqual(['oct-v2-reg']);
    expect(result.includedBatches.map((b) => b.id)).toEqual(['nov-v7-reg', 'nov-v8-sup', 'oct-v2-reg']);
  });
});
