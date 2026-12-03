import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockState = vi.hoisted(() => ({
  tx: null as any,
  canApproveFunds: true,
  verifyMonnifyDestination: vi.fn(),
  verifyWalletPassword: vi.fn(),
  verifyTargetEmployeeAccess: vi.fn(),
  prismaEmployeeFindUnique: vi.fn(),
  prismaQueryRaw: vi.fn(),
  prismaPayrollItemFindUnique: vi.fn(),
  checkApprovalPin: vi.fn(),
  processSpecificWalletWithdrawal: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    employee: { findUnique: mockState.prismaEmployeeFindUnique },
    payrollItem: { findUnique: mockState.prismaPayrollItemFindUnique },
    $queryRaw: mockState.prismaQueryRaw,
    $transaction: vi.fn(async (fn: any) => fn(mockState.tx)),
  },
}));

vi.mock('@/lib/wallet/approval-security', () => ({
  checkApprovalPin: mockState.checkApprovalPin,
}));

vi.mock('@/lib/wallet/worker', () => ({
  processSpecificWalletWithdrawal: mockState.processSpecificWalletWithdrawal,
}));

vi.mock('@/lib/wallet/provider', () => ({
  verifyMonnifyDestination: mockState.verifyMonnifyDestination,
}));

vi.mock('@/lib/wallet/security', () => ({
  verifyWalletPassword: mockState.verifyWalletPassword,
  consumeWalletChallenge: vi.fn(async () => undefined),
}));

vi.mock('@/lib/employee-lifecycle', () => ({
  verifyTargetEmployeeAccess: mockState.verifyTargetEmployeeAccess,
}));

vi.mock('@/lib/gmd-access', () => ({
  canActorApproveFunds: vi.fn(async () => mockState.canApproveFunds),
  financialApproverLabel: vi.fn(() => 'Group Managing Director (GMD)'),
}));

vi.mock('@/lib/wallet/payout-control', () => ({
  assertPayoutsEnabled: vi.fn(async () => undefined),
}));

vi.mock('@/lib/wallet/monnify-balance', () => ({
  ensureWalletFundingFresh: vi.fn(async () => undefined),
}));

vi.mock('@/lib/wallet/fees', () => ({
  requiredFeeReserve: vi.fn(async () => BigInt(0)),
}));

vi.mock('@/lib/services/intercompany', () => ({
  generateOperationalIntercompanyNotes: vi.fn(),
  generatePayrollIntercompanyNotes: vi.fn(async () => ({ generatedCount: 0, notes: [] })),
}));

vi.mock('@/lib/email', () => ({
  sendApprovalDecisionEmail: vi.fn(async () => undefined),
  sendSalaryWalletCreditedEmail: vi.fn(async () => undefined),
}));

vi.mock('@/lib/notifications/policy-matrix', () => ({
  dispatchMatrixNotifications: vi.fn(async () => undefined),
}));

vi.mock('@/lib/wallet/runtime-worker', () => ({
  tickWalletWorker: vi.fn(async () => undefined),
}));

vi.mock('@/lib/wallet/core', async () => {
  const actual = await vi.importActual<typeof import('@/lib/wallet/core')>('@/lib/wallet/core');
  return {
    ...actual,
    requireCommitments: vi.fn(),
    liveWalletActor: vi.fn(async (_tx: any, actor: any) => actor),
    fundingState: vi.fn(async () => ({
      poolBalanceMinor: BigInt(10_000_000),
      freeMinor: BigInt(50_000_000),
      feeReserveMinor: BigInt(500_000),
    })),
    journal: vi.fn(async () => undefined),
    walletTransaction: vi.fn(async (fn: any) => fn(mockState.tx)),
  };
});

import { saveVerifiedOfflineStaffBank } from '@/lib/wallet/offline-staff-bank';
import { stageWalletRelease, approveWalletRelease } from '@/lib/wallet/releases';
import { hasAuthorizedTransfer, parseOfflinePayrollIdempotencyKey } from '@/lib/wallet/transfer-authorization';
import { retryOfflinePayrollTransfer } from '@/lib/wallet/offline-payroll-retry';
import { hash, journal } from '@/lib/wallet/core';

const adminActor: any = {
  id: 'admin-1',
  role: 'SUPER_ADMIN',
  legalName: 'Henry Adeleke',
  workEmail: 'henry@bems.ng',
  employeeNumber: 'BEMS-001',
};

const gmdActor: any = {
  id: 'gmd-1',
  role: 'GMD',
  legalName: 'Dr. Pastra',
  workEmail: 'gmd@bems.ng',
  employeeNumber: 'BEMS-GMD-001',
};

describe('Offline Staff Direct-to-Bank Payroll Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.canApproveFunds = true;
    mockState.checkApprovalPin.mockResolvedValue('pin-hash-ok');
    mockState.processSpecificWalletWithdrawal.mockResolvedValue({ processed: true, status: 'SUCCEEDED' });
    process.env.BEMS_WALLET_TRANSFERS_ENABLED = 'true';
    process.env.BEMS_WALLET_MAX_TRANSFER_FEE_MINOR = '4500';
  });

  it('rejects online staff from HR/Admin bank verification endpoint', async () => {
    mockState.prismaEmployeeFindUnique.mockResolvedValue({
      id: 'emp-online',
      legalName: 'Online Staff',
      role: 'STAFF',
      status: 'ACTIVE',
      isOfflineStaff: false,
      bankName: 'GTBank',
      accountNumber: '0123456789',
    });

    await expect(
      saveVerifiedOfflineStaffBank(adminActor, 'emp-online', {
        accountNumber: '0123456789',
        bankCode: '058',
        password: 'secret',
      })
    ).rejects.toMatchObject({ code: 'OFFLINE_STAFF_ONLY' });
    expect(mockState.verifyMonnifyDestination).not.toHaveBeenCalled();
  });

  it('verifies and saves bank account for offline staff only', async () => {
    const executedSql: string[] = [];
    const auditEvents: any[] = [];
    const employeeUpdates: any[] = [];

    mockState.prismaEmployeeFindUnique.mockResolvedValue({
      id: 'wisdom-1',
      legalName: 'Wisdom Christopher',
      role: 'STAFF',
      status: 'ACTIVE',
      isOfflineStaff: true,
      bankName: 'Nill',
      accountNumber: '000',
    });

    mockState.verifyMonnifyDestination.mockResolvedValue({
      accountNumber: '0123456789',
      bankCode: '058',
      accountName: 'WISDOM CHRISTOPHER',
    });

    mockState.tx = {
      employee: {
        findUniqueOrThrow: vi.fn(async () => ({
          id: 'wisdom-1',
          legalName: 'Wisdom Christopher',
          status: 'ACTIVE',
          isOfflineStaff: true,
          bankName: 'Nill',
          accountNumber: '000',
          assignments: [{ subsidiaryId: 'sub-1' }],
        })),
        update: vi.fn(async (args: any) => {
          employeeUpdates.push(args);
          return args;
        }),
      },
      auditEvent: {
        create: vi.fn(async (args: any) => {
          auditEvents.push(args);
          return args;
        }),
      },
      $queryRaw: vi.fn(async () => []),
      $executeRaw: vi.fn(async (strings: TemplateStringsArray) => {
        executedSql.push(strings.join('?'));
        return 1;
      }),
    };

    const res = await saveVerifiedOfflineStaffBank(adminActor, 'wisdom-1', {
      accountNumber: '0123456789',
      bankCode: '058',
      bankName: 'GTBank',
      password: 'secret',
    });

    expect(res.verified).toBe(true);
    expect(res.accountName).toBe('WISDOM CHRISTOPHER');
    expect(executedSql.some((s) => s.includes('INSERT INTO "WalletBankAccount"'))).toBe(true);
    expect(employeeUpdates[0].data.salaryAccountNumber).toBe('0123456789');
    expect(auditEvents[0].data.action).toBe('OFFLINE_STAFF_BANK_VERIFIED');
  });

  it('blocks staging PAYROLL_BATCH if an offline staff member has no verified bank', async () => {
    mockState.tx = {
      payrollBatch: {
        findUnique: vi.fn(async () => ({
          id: 'batch-1',
          status: 'SUBMITTED',
          payrollType: 'REGULAR',
          totalGrossMinor: BigInt(10_000_000),
          totalNetMinor: BigInt(10_000_000),
          bulkFundedAt: null,
          bulkFundedAmountMinor: null,
          period: { year: 2026, month: 12 },
          items: [
            {
              id: 'item-wisdom',
              employeeId: 'wisdom-1',
              currency: 'NGN',
              grossMinor: BigInt(10_000_000),
              employeeDeductionsMinor: BigInt(0),
              employerCostMinor: BigInt(0),
              netMinor: BigInt(10_000_000),
              status: 'PENDING',
              disbursement: null,
              allocations: [{ subsidiaryId: 'sub-1', allocableCostMinor: BigInt(10_000_000), percentage: 100 }],
              employee: {
                id: 'wisdom-1',
                legalName: 'Wisdom Christopher',
                employeeNumber: 'BEMS-GRO-2026-1352',
                role: 'STAFF',
                status: 'ACTIVE',
                approvalStatus: 'APPROVED',
                workEmail: 'offline@bems.internal',
                isOfflineStaff: true,
                assignments: [{ subsidiaryId: 'sub-1' }],
              },
            },
          ],
        })),
      },
      $queryRaw: vi.fn(async () => []),
    };

    await expect(
      stageWalletRelease(gmdActor, { sourceType: 'PAYROLL_BATCH', sourceId: 'batch-1' })
    ).rejects.toMatchObject({ code: 'OFFLINE_STAFF_BANK_VERIFICATION_REQUIRED' });
  });

  it('queues direct WalletWithdrawal for offline staff and WalletCreditLot for online staff on GMD approval', async () => {
    const verifiedBank = {
      accountNumber: '0123456789',
      bankCode: '058',
      accountName: 'WISDOM CHRISTOPHER',
    };
    const bankSnapshot = {
      bankAccountId: 'bank-wisdom-1',
      ...verifiedBank,
      isOfflineDirectPay: true,
    };

    const batchObj = {
      id: 'batch-1',
      status: 'SUBMITTED',
      payrollType: 'REGULAR',
      totalGrossMinor: BigInt(15_000_000),
      totalNetMinor: BigInt(15_000_000),
      bulkFundedAt: null,
      bulkFundedAmountMinor: null,
      period: { year: 2026, month: 12 },
      items: [
        {
          id: 'item-wisdom',
          employeeId: 'wisdom-1',
          currency: 'NGN',
          grossMinor: BigInt(5_000_000),
          employeeDeductionsMinor: BigInt(0),
          employerCostMinor: BigInt(0),
          netMinor: BigInt(5_000_000),
          status: 'PENDING',
          disbursement: null,
          allocations: [{ subsidiaryId: 'sub-1', allocableCostMinor: BigInt(5_000_000), percentage: 100 }],
          employee: {
            id: 'wisdom-1',
            legalName: 'Wisdom Christopher',
            employeeNumber: 'BEMS-GRO-2026-1352',
            role: 'STAFF',
            status: 'ACTIVE',
            approvalStatus: 'APPROVED',
            workEmail: 'offline@bems.internal',
            isOfflineStaff: true,
            assignments: [{ subsidiaryId: 'sub-1' }],
          },
        },
        {
          id: 'item-online',
          employeeId: 'online-1',
          currency: 'NGN',
          grossMinor: BigInt(10_000_000),
          employeeDeductionsMinor: BigInt(0),
          employerCostMinor: BigInt(0),
          netMinor: BigInt(10_000_000),
          status: 'PENDING',
          disbursement: null,
          allocations: [{ subsidiaryId: 'sub-1', allocableCostMinor: BigInt(10_000_000), percentage: 100 }],
          employee: {
            id: 'online-1',
            legalName: 'Online Staff',
            employeeNumber: 'BEMS-GRO-2026-0002',
            role: 'STAFF',
            status: 'ACTIVE',
            approvalStatus: 'APPROVED',
            workEmail: 'online@bems.ng',
            isOfflineStaff: false,
            assignments: [{ subsidiaryId: 'sub-1' }],
          },
        },
      ],
    };
    const expectedSourceHash = hash({
      ...batchObj,
      items: batchObj.items.map((i) => ({
        ...i,
        employee: {
          id: i.employee.id,
          role: i.employee.role,
          status: i.employee.status,
          approvalStatus: i.employee.approvalStatus,
          legalName: i.employee.legalName,
          workEmail: i.employee.workEmail,
          employeeNumber: i.employee.employeeNumber,
          isOfflineStaff: i.employee.isOfflineStaff,
        },
      })),
    });

    const proposalRow = {
      id: 'prop-1',
      sourceType: 'PAYROLL_BATCH',
      sourceId: 'batch-1',
      envelopeId: null,
      amountMinor: BigInt(15_000_000),
      status: 'PENDING',
      sourceHash: expectedSourceHash,
      expiresAt: new Date(Date.now() + 600_000),
      confirmationHash: '',
    };
    const releaseItems = [
      {
        id: 'ri-wisdom',
        proposalId: 'prop-1',
        sourceType: 'PAYROLL_ITEM',
        sourceId: 'item-wisdom',
        employeeId: 'wisdom-1',
        organizationId: 'sub-1',
        envelopeId: null,
        amountMinor: BigInt(5_000_000),
        category: 'SALARY',
        vendorId: null,
        bankSnapshot: JSON.stringify(bankSnapshot),
      },
      {
        id: 'ri-online',
        proposalId: 'prop-1',
        sourceType: 'PAYROLL_ITEM',
        sourceId: 'item-online',
        employeeId: 'online-1',
        organizationId: 'sub-1',
        envelopeId: null,
        amountMinor: BigInt(10_000_000),
        category: 'SALARY',
        vendorId: null,
        bankSnapshot: null,
      },
    ];
    proposalRow.confirmationHash = hash({
      id: proposalRow.id,
      sourceHash: proposalRow.sourceHash,
      expiresAt: proposalRow.expiresAt,
      items: releaseItems.map((i) => ({
        id: i.id,
        sourceType: i.sourceType,
        sourceId: i.sourceId,
        employeeId: i.employeeId,
        vendorId: i.vendorId,
        organizationId: i.organizationId,
        envelopeId: i.envelopeId,
        amountMinor: i.amountMinor,
        category: i.category,
        bankSnapshot: i.bankSnapshot,
      })),
    });

    const withdrawalsInserted: any[] = [];
    const creditLotsInserted: any[] = [];
    const envelopeUpdates: any[] = [];
    const payrollItemUpdates: any[] = [];

    mockState.tx = {
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join('?');
        if (sql.includes('FROM "WalletReleaseProposal"')) return [proposalRow];
        if (sql.includes('FROM "WalletReleaseItem"')) return releaseItems;
        if (sql.includes('FROM "WalletBankAccount"')) {
          return [{
            id: 'bank-wisdom-1',
            employeeId: 'wisdom-1',
            ...verifiedBank,
            fingerprint: hash(verifiedBank),
            verifiedAt: new Date(),
          }];
        }
        if (sql.includes('SUM("feeLimitMinor")') || sql.includes('sum("feeLimitMinor")')) return [{ amount: BigInt(0) }];
        if (sql.includes('FROM "WalletWithdrawal"')) return [];
        return [];
      }),
      $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = strings.join('?');
        if (sql.includes('UPDATE "WalletBudgetEnvelope"')) envelopeUpdates.push(values);
        if (sql.includes('INSERT INTO "WalletWithdrawal"')) withdrawalsInserted.push(values);
        if (sql.includes('INSERT INTO "WalletCreditLot"')) creditLotsInserted.push(values);
        return 1;
      }),
      walletBudgetEnvelope: {
        findMany: vi.fn(async () => []),
      },
      organization: {
        findUniqueOrThrow: vi.fn(async () => ({ id: 'sub-1', parentGroupId: 'grp-1' })),
      },
      auditEvent: {
        create: vi.fn(async () => ({})),
      },
      systemNotification: {
        create: vi.fn(async () => ({})),
      },
      payrollBatch: {
        findUnique: vi.fn(async () => batchObj),
        update: vi.fn(async () => ({ periodId: 'period-1', paymentEntityId: 'grp-1', period: { year: 2026, month: 12 } })),
      },
      payrollDeductionAdjustment: {
        updateMany: vi.fn(async () => ({ count: 0 })),
      },
      payrollItem: {
        updateMany: vi.fn(async (args: any) => {
          payrollItemUpdates.push(args);
          return { count: 1 };
        }),
        findMany: vi.fn(async () => [
          {
            grossMinor: BigInt(10_000_000),
            employeeDeductionsMinor: BigInt(0),
            netMinor: BigInt(10_000_000),
            employee: {
              workEmail: 'online@bems.ng',
              legalName: 'Online Staff',
              employeeNumber: 'BEMS-002',
            },
          },
        ]),
      },
    };

    const result = await approveWalletRelease(gmdActor, 'prop-1', proposalRow.confirmationHash);

    expect(result.status).toBe('WALLET_CREDITED');
    expect(envelopeUpdates).toHaveLength(0);
    expect(withdrawalsInserted).toHaveLength(1);
    expect(creditLotsInserted).toHaveLength(1);
    expect(payrollItemUpdates).toEqual([
      { where: { id: { in: ['item-online'] } }, data: { status: 'WALLET_CREDITED' } },
      { where: { id: { in: ['item-wisdom'] } }, data: { status: 'MONNIFY_PENDING' } },
    ]);
  });

  it('authorizes offline direct-pay payroll transfer in hasAuthorizedTransfer and rejects tampered amount', async () => {
    const offlineBank = {
      bankAccountId: 'bank-wisdom-1',
      accountNumber: '0022956427',
      bankCode: '044',
      accountName: 'CHJRISTOPHER WISDOM OKONA',
      isOfflineDirectPay: true,
    };
    const amountMinor = BigInt(6_000_000);
    const tx = {
      $queryRaw: vi.fn(async () => [{ bankSnapshot: JSON.stringify(offlineBank), bankVerified: true }]),
    } as any;

    const validTransfer = {
      id: 'w-1',
      employeeId: 'wisdom-1',
      targetType: 'STAFF',
      proposalId: 'prop-1',
      requestId: null,
      vendorId: null,
      bankAccountId: 'bank-wisdom-1',
      idempotencyKey: 'payroll:item-wisdom',
      amountMinor,
      bankCode: '044',
      accountNumber: '0022956427',
      accountName: 'CHJRISTOPHER WISDOM OKONA',
      intentHash: hash({ id: 'prop-1', bank: offlineBank, amount: amountMinor }),
    };

    expect(await hasAuthorizedTransfer(tx, validTransfer)).toBe(true);
    expect(await hasAuthorizedTransfer(tx, { ...validTransfer, amountMinor: BigInt(9_000_000) })).toBe(false);
  });

  it('parses original and retry offline payroll idempotency keys and blocks competing active transfers', async () => {
    expect(parseOfflinePayrollIdempotencyKey('payroll:item-wisdom')).toEqual({
      payrollItemId: 'item-wisdom',
      retryAttempt: 1,
    });
    expect(parseOfflinePayrollIdempotencyKey('payroll:item-wisdom:retry:2')).toEqual({
      payrollItemId: 'item-wisdom',
      retryAttempt: 2,
    });
    expect(parseOfflinePayrollIdempotencyKey('payroll:item-wisdom:retry:1')).toBeNull();
    expect(parseOfflinePayrollIdempotencyKey('payroll:item-wisdom:retry:0')).toBeNull();
    expect(parseOfflinePayrollIdempotencyKey('mobile-123')).toBeNull();

    const offlineBank = {
      bankAccountId: 'bank-wisdom-1',
      accountNumber: '0022956427',
      bankCode: '044',
      accountName: 'CHJRISTOPHER WISDOM OKONA',
      isOfflineDirectPay: true,
    };
    const amountMinor = BigInt(6_000_000);
    const retryTransfer = {
      id: 'w-2',
      employeeId: 'wisdom-1',
      targetType: 'STAFF',
      proposalId: 'prop-1',
      requestId: null,
      vendorId: null,
      bankAccountId: 'bank-wisdom-1',
      idempotencyKey: 'payroll:item-wisdom:retry:2',
      amountMinor,
      bankCode: '044',
      accountNumber: '0022956427',
      accountName: 'CHJRISTOPHER WISDOM OKONA',
      intentHash: hash({ id: 'prop-1', bank: offlineBank, amount: amountMinor }),
    };

    const okTx = {
      $queryRaw: vi.fn(async () => [
        { bankSnapshot: JSON.stringify(offlineBank), bankVerified: true, hasCompetingTransfer: false },
      ]),
    } as any;
    expect(await hasAuthorizedTransfer(okTx, retryTransfer)).toBe(true);

    const competingTx = {
      $queryRaw: vi.fn(async () => [
        { bankSnapshot: JSON.stringify(offlineBank), bankVerified: true, hasCompetingTransfer: true },
      ]),
    } as any;
    expect(await hasAuthorizedTransfer(competingTx, retryTransfer)).toBe(false);
  });

  it('rejects non-GMD roles and active competing transfers in retryOfflinePayrollTransfer', async () => {
    mockState.canApproveFunds = false;
    await expect(
      retryOfflinePayrollTransfer(adminActor, 'item-wisdom', { pin: '12345678' }, 'sess-hash')
    ).rejects.toMatchObject({ code: 'GMD_REQUIRED' });

    mockState.canApproveFunds = true;
    mockState.tx = {
      $executeRaw: vi.fn(async () => 1),
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join('?');
        if (sql.includes('FROM "PayrollItem"')) return [{ id: 'item-wisdom' }];
        if (sql.includes('FROM "WalletWithdrawal"')) {
          return [{ id: 'w-1', status: 'PENDING', reference: 'BEMS-S-1', idempotencyKey: 'payroll:item-wisdom' }];
        }
        return [];
      }),
      payrollItem: {
        findUnique: vi.fn(async () => ({
          id: 'item-wisdom',
          employeeId: 'wisdom-1',
          currency: 'NGN',
          netMinor: BigInt(6_000_000),
          status: 'MONNIFY_FAILED',
          disbursement: null,
          employee: {
            id: 'wisdom-1',
            legalName: 'Wisdom Christopher',
            employeeNumber: 'BEMS-GRO-2026-1352',
            role: 'STAFF',
            status: 'ACTIVE',
            approvalStatus: 'APPROVED',
            isOfflineStaff: true,
          },
          batch: { id: 'batch-1', status: 'WALLET_CREDITED', period: { year: 2026, month: 12 } },
        })),
      },
    };

    await expect(
      retryOfflinePayrollTransfer(gmdActor, 'item-wisdom', { pin: '12345678' }, 'sess-hash')
    ).rejects.toMatchObject({ code: 'OFFLINE_TRANSFER_ALREADY_ACTIVE' });
  });

  it('queues a fresh retry WalletWithdrawal with unique reference and journal for MONNIFY_FAILED offline payroll', async () => {
    const offlineBank = {
      bankAccountId: 'bank-wisdom-1',
      accountNumber: '0022956427',
      bankCode: '044',
      accountName: 'CHJRISTOPHER WISDOM OKONA',
      isOfflineDirectPay: true,
    };
    const executedSql: Array<{ sql: string; values: unknown[] }> = [];
    const payrollItemUpdates: any[] = [];
    const auditEvents: any[] = [];

    mockState.tx = {
      $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
        executedSql.push({ sql: strings.join('?'), values });
        return 1;
      }),
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join('?');
        if (sql.includes('FROM "PayrollItem"')) return [{ id: 'item-wisdom' }];
        if (sql.includes('FROM "WalletWithdrawal"') && sql.includes('idempotencyKey')) {
          return [{ id: 'w-1', status: 'FAILED', reference: 'BEMS-S-old', idempotencyKey: 'payroll:item-wisdom' }];
        }
        if (sql.includes('FROM "WalletReleaseItem"')) {
          return [{
            id: 'ri-1',
            proposalId: 'prop-1',
            organizationId: 'grp-1',
            envelopeId: null,
            amountMinor: BigInt(6_000_000),
            bankSnapshot: JSON.stringify(offlineBank),
          }];
        }
        if (sql.includes('FROM "WalletBankAccount"')) {
          return [{
            id: 'bank-wisdom-1',
            employeeId: 'wisdom-1',
            accountNumber: '0022956427',
            bankCode: '044',
            accountName: 'CHJRISTOPHER WISDOM OKONA',
            fingerprint: hash({
              accountNumber: '0022956427',
              bankCode: '044',
              accountName: 'CHJRISTOPHER WISDOM OKONA',
            }),
            verifiedAt: new Date(),
          }];
        }
        if (sql.includes('sum("feeLimitMinor")')) {
          return [{ amount: BigInt(0) }];
        }
        return [];
      }),
      payrollItem: {
        findUnique: vi.fn(async () => ({
          id: 'item-wisdom',
          employeeId: 'wisdom-1',
          currency: 'NGN',
          netMinor: BigInt(6_000_000),
          status: 'MONNIFY_FAILED',
          disbursement: null,
          employee: {
            id: 'wisdom-1',
            legalName: 'Wisdom Christopher',
            employeeNumber: 'BEMS-GRO-2026-1352',
            role: 'STAFF',
            status: 'ACTIVE',
            approvalStatus: 'APPROVED',
            isOfflineStaff: true,
          },
          batch: { id: 'batch-1', status: 'WALLET_CREDITED', period: { year: 2026, month: 12 } },
        })),
        update: vi.fn(async (args: any) => {
          payrollItemUpdates.push(args);
          return args;
        }),
      },
      organization: {
        findUniqueOrThrow: vi.fn(async () => ({ id: 'grp-1', parentGroupId: null })),
      },
      auditEvent: {
        create: vi.fn(async (args: any) => {
          auditEvents.push(args);
          return args;
        }),
      },
    };

    mockState.prismaQueryRaw.mockResolvedValue([
      { status: 'SUCCEEDED', providerStatus: 'SUCCESS', providerReference: 'MFDS-NEW-1', lastError: null },
    ]);
    mockState.prismaPayrollItemFindUnique.mockResolvedValue({ status: 'PAID' });

    const res: any = await retryOfflinePayrollTransfer(
      gmdActor,
      'item-wisdom',
      { pin: '12345678', note: 'Retrying after IP fix' },
      'sess-hash'
    );

    expect(res.status).toBe('SUCCEEDED');
    expect(res.payrollItemStatus).toBe('PAID');
    expect(res.attempt).toBe(2);
    expect(res.reference).toMatch(/^BEMS-S-/);
    const insertCall = executedSql.find((e) => e.sql.includes('INSERT INTO "WalletWithdrawal"'));
    expect(insertCall).toBeTruthy();
    expect(insertCall?.values).toContain('payroll:item-wisdom:retry:2');
    expect(journal).toHaveBeenCalledWith(
      mockState.tx,
      gmdActor.id,
      'OFFLINE_SALARY_HELD',
      expect.stringMatching(/^ri-1:retry:/),
      'MONNIFY_PAYROLL:grp-1',
      expect.stringMatching(/^HELD:/),
      BigInt(6_000_000)
    );
    expect(payrollItemUpdates).toEqual([{ where: { id: 'item-wisdom' }, data: { status: 'MONNIFY_PENDING' } }]);
    expect(auditEvents[0].data.action).toBe('GMD_OFFLINE_SALARY_RETRIED');
    expect(mockState.processSpecificWalletWithdrawal).toHaveBeenCalledTimes(1);
  });
});
