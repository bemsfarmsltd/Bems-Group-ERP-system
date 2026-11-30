import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

const mockState = vi.hoisted(() => ({
  tx: null as any,
  canApproveFunds: true,
  generateIcNotes: vi.fn(),
  consumeChallenge: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    expenditureRequest: { findUnique: vi.fn() },
    $transaction: vi.fn(async (fn: any) => fn(mockState.tx)),
  },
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

vi.mock('@/lib/wallet/security', () => ({
  consumeWalletChallenge: mockState.consumeChallenge,
}));

vi.mock('@/lib/services/intercompany', () => ({
  generateOperationalIntercompanyNotes: mockState.generateIcNotes,
}));

vi.mock('@/lib/email', () => ({
  sendApprovalDecisionEmail: vi.fn(async () => undefined),
}));

vi.mock('@/lib/notifications/policy-matrix', () => ({
  dispatchMatrixNotifications: vi.fn(async () => undefined),
}));

vi.mock('@/lib/wallet/runtime-worker', () => ({
  tickWalletWorker: vi.fn(async () => undefined),
}));

vi.mock('@/lib/wallet/core', async () => {
  const { createHash } = await import('node:crypto');
  const { WalletError } = await import('@/lib/wallet/errors');
  return {
    WalletError,
    walletJson: (v: unknown) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x))),
    hash: (v: unknown) =>
      createHash('sha256')
        .update(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)))
        .digest('hex'),
    requireCommitments: vi.fn(),
    liveWalletActor: vi.fn(async () => undefined),
    fundingState: vi.fn(async () => ({ feeReserveMinor: BigInt(9000), freeMinor: BigInt(1000000) })),
    journal: vi.fn(async () => undefined),
    walletTransaction: vi.fn(async (fn: any) => fn(mockState.tx)),
  };
});

import { stageWalletRelease, approveWalletRelease } from '@/lib/wallet/releases';
import { WalletError } from '@/lib/wallet/errors';

const gmdActor = { id: 'gmd-1', role: 'GMD', legalName: 'Dr. Pastra' };
const superAdminActor = { id: 'sa-1', role: 'SUPER_ADMIN', legalName: 'Bems Group' };

const sampleRequest = {
  id: 'req-11',
  requestNumber: 'REQ-2026-0011',
  subsidiaryId: 'org-farms',
  requestedById: 'staff-1',
  vendorId: null,
  requestType: 'ORDINARY',
  category: 'ASSET',
  amountMinor: BigInt(2600000),
  currency: 'NGN',
  title: 'Label Printer Paper',
  approvalStatus: 'IN_REVIEW',
  paymentStatus: 'UNPAID',
  disbursements: [],
  requester: {
    id: 'staff-1',
    role: 'STAFF',
    status: 'ACTIVE',
    approvalStatus: 'APPROVED',
    legalName: 'Henry Solomon Adeleke',
    workEmail: 'henry@bems.test',
    employeeNumber: 'BEMS-GRO-2026-0001',
  },
  vendor: null,
  invoices: [],
  goodsReceipts: [],
};

describe('Cross-Subsidiary Wallet Budget Auto-Balance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.canApproveFunds = true;
  });

  it('returns INSUFFICIENT_BUDGET_BUFFER with covering options instead of hiding the shortfall during PREPARE', async () => {
    const queryRaw = vi.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join(' ');
      if (sql.includes('FROM "WalletBudgetEnvelope" WHERE "organizationId"')) {
        return [{ id: 'env-farms', organizationId: 'org-farms', label: 'Bems Farms Global Ltd Budget', status: 'ACTIVE', remainingMinor: BigInt(2100000) }];
      }
      if (sql.includes('JOIN "Organization" o ON o."id" = e."organizationId"')) {
        return [
          { id: 'env-group', organizationId: 'org-group', label: 'BEMS Group Budget', remainingMinor: BigInt(4000000), organizationName: 'BEMS Group' },
          { id: 'env-small', organizationId: 'org-small', label: 'Small Budget', remainingMinor: BigInt(100000), organizationName: 'Small Sub' },
        ];
      }
      return [];
    });

    mockState.tx = {
      expenditureRequest: { findUnique: vi.fn(async () => sampleRequest) },
      employee: { findUnique: vi.fn(async () => sampleRequest.requester) },
      organization: { findUnique: vi.fn(async () => ({ legalName: 'Bems Farms Global Ltd' })) },
      $queryRaw: queryRaw,
      $executeRaw: vi.fn(async () => 1),
    };

    await expect(
      stageWalletRelease(gmdActor, { sourceType: 'REQUEST', sourceId: 'req-11' }, { staffRequestOnly: true })
    ).rejects.toMatchObject({
      code: 'INSUFFICIENT_BUDGET_BUFFER',
      status: 409,
      data: expect.objectContaining({
        shortfallMinor: '500000',
        requiredMinor: '2600000',
        canGmdRebalance: true,
        coveringOptions: [
          expect.objectContaining({ envelopeId: 'env-group', canCover: true }),
          expect.objectContaining({ envelopeId: 'env-small', canCover: false }),
        ],
      }),
    });
  });

  it('blocks non-GMD actors from staging or approving cross-subsidiary auto-balancing', async () => {
    const queryRaw = vi.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join(' ');
      if (sql.includes('FROM "WalletBudgetEnvelope" WHERE "organizationId"')) {
        return [{ id: 'env-farms', organizationId: 'org-farms', label: 'Bems Farms Global Ltd Budget', status: 'ACTIVE', remainingMinor: BigInt(2100000) }];
      }
      if (sql.includes('JOIN "Organization" o ON o."id" = e."organizationId"')) {
        return [{ id: 'env-group', organizationId: 'org-group', label: 'BEMS Group Budget', remainingMinor: BigInt(4000000), organizationName: 'BEMS Group' }];
      }
      return [];
    });

    mockState.tx = {
      expenditureRequest: { findUnique: vi.fn(async () => sampleRequest) },
      employee: { findUnique: vi.fn(async () => sampleRequest.requester) },
      organization: { findUnique: vi.fn(async () => ({ legalName: 'Bems Farms Global Ltd' })) },
      $queryRaw: queryRaw,
      $executeRaw: vi.fn(async () => 1),
    };

    await expect(
      stageWalletRelease(superAdminActor, { sourceType: 'REQUEST', sourceId: 'req-11', coveringEnvelopeId: 'env-group' }, { staffRequestOnly: true })
    ).rejects.toMatchObject({ code: 'GMD_REQUIRED', status: 403 });
  });

  it('stages with coveringEnvelopeId and atomically rebalances + generates Intercompany Notes on GMD approval', async () => {
    const executedSql: string[] = [];
    let stagedProposal: any = null;
    let stagedItems: any[] = [];

    const queryRaw = vi.fn(async (strings: TemplateStringsArray, ...vals: any[]) => {
      const sql = strings.join(' ');
      if (sql.includes('FROM "WalletBudgetEnvelope" WHERE "organizationId"')) {
        return [{ id: 'env-farms', organizationId: 'org-farms', label: 'Bems Farms Global Ltd Budget', status: 'ACTIVE', remainingMinor: BigInt(2100000) }];
      }
      if (sql.includes('JOIN "Organization" o ON o."id" = e."organizationId"') && sql.includes('<>')) {
        return [{ id: 'env-group', organizationId: 'org-group', label: 'BEMS Group Budget', remainingMinor: BigInt(4000000), organizationName: 'BEMS Group' }];
      }
      if (sql.includes('FROM "WalletReleaseProposal"')) {
        return [stagedProposal];
      }
      if (sql.includes('FROM "WalletReleaseItem"')) {
        return stagedItems;
      }
      if (sql.includes('FROM "WalletPaidSource"')) {
        return [];
      }
      if (sql.includes('WHERE e."id"=')) {
        const targetId = vals[0];
        if (targetId === 'env-farms') {
          return [{ id: 'env-farms', organizationId: 'org-farms', label: 'Bems Farms Global Ltd Budget', status: 'ACTIVE', remainingMinor: BigInt(2100000), organizationName: 'Bems Farms Global Ltd', parentGroupId: 'org-group' }];
        }
        return [{ id: 'env-group', organizationId: 'org-group', label: 'BEMS Group Budget', status: 'ACTIVE', remainingMinor: BigInt(4000000), organizationName: 'BEMS Group', parentGroupId: null }];
      }
      return [];
    });

    const executeRaw = vi.fn(async (strings: TemplateStringsArray, ...vals: any[]) => {
      const sql = strings.join(' ');
      executedSql.push(sql);
      if (sql.includes('INSERT INTO "WalletReleaseProposal"')) {
        stagedProposal = {
          id: vals[0],
          sourceType: vals[2],
          sourceId: vals[3],
          envelopeId: vals[4],
          amountMinor: vals[5],
          sourceHash: vals[7],
          confirmationHash: vals[8],
          expiresAt: vals[9],
          status: 'PENDING',
        };
      }
      if (sql.includes('INSERT INTO "WalletReleaseItem"')) {
        stagedItems.push({
          id: vals[0],
          proposalId: vals[1],
          sourceType: vals[2],
          sourceId: vals[3],
          employeeId: vals[4],
          organizationId: vals[5],
          envelopeId: vals[6],
          amountMinor: vals[7],
          category: vals[8],
          vendorId: vals[9],
          bankSnapshot: vals[10],
        });
      }
      return 1;
    });

    mockState.generateIcNotes.mockResolvedValue({
      debitNote: { noteNumber: 'DN-202611-TEST01' },
      creditNote: { noteNumber: 'CN-202611-TEST01' },
    });

    mockState.tx = {
      expenditureRequest: {
        findUnique: vi.fn(async () => sampleRequest),
        findUniqueOrThrow: vi.fn(async () => sampleRequest),
        update: vi.fn(async () => sampleRequest),
      },
      employee: { findUnique: vi.fn(async () => sampleRequest.requester) },
      organization: {
        findUnique: vi.fn(async () => ({ legalName: 'Bems Farms Global Ltd' })),
        findUniqueOrThrow: vi.fn(async () => ({ id: 'org-farms', parentGroupId: 'org-group', legalName: 'Bems Farms Global Ltd' })),
      },
      walletBudgetEnvelope: { findMany: vi.fn(async () => []) },
      approvalStep: { updateMany: vi.fn(async () => ({ count: 1 })) },
      auditEvent: { create: vi.fn(async () => ({ id: 'aud-1' })) },
      systemNotification: { create: vi.fn(async () => ({ id: 'notif-1' })) },
      $queryRaw: queryRaw,
      $executeRaw: executeRaw,
    };

    const preview = await stageWalletRelease(
      gmdActor,
      { sourceType: 'REQUEST', sourceId: 'req-11', coveringEnvelopeId: 'env-group' },
      { staffRequestOnly: true }
    );

    expect(preview.rebalance).toMatchObject({
      coveringEnvelopeId: 'env-group',
      coveringOrganizationName: 'BEMS Group',
      shortfallMinor: '500000',
    });
    expect(stagedProposal.envelopeId).toBe('env-group');

    const approved = await approveWalletRelease(gmdActor, preview.id, preview.confirmationHash, {
      id: 'ch-1',
      token: 'tok-1',
      sessionHash: 'sess-1',
    });

    expect(mockState.generateIcNotes).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceEntityId: 'org-group',
        targetEntityId: 'org-farms',
        amountMinor: BigInt(500000),
      })
    );
    expect(approved).toMatchObject({
      status: 'WALLET_CREDITED',
      rebalanced: {
        coveringOrganizationName: 'BEMS Group',
        amountMinor: '500000',
        debitNoteNumber: 'DN-202611-TEST01',
        creditNoteNumber: 'CN-202611-TEST01',
      },
    });
    expect(NextResponse).toBeDefined();
    expect(new WalletError('TEST', 'msg', 409, { x: 1 }).data).toEqual({ x: 1 });
  });
});
