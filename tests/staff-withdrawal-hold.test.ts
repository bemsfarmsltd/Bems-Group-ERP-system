import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockState = vi.hoisted(() => ({
  actor: null as any,
  orgId: 'org-group',
  settingStore: new Map<string, string>(),
  targetEmployee: null as any,
  creditLots: [] as Array<{ id: string; availableMinor: bigint }>,
  executeRawCalls: [] as any[],
  auditCreate: vi.fn(),
  notifCreate: vi.fn(),
  dispatchMatrix: vi.fn(async () => undefined),
}));

vi.mock('@/lib/auth', () => ({
  getAuthenticatedEmployee: vi.fn(async () => mockState.actor),
  hasAnyRole: vi.fn((actor: any, roles: string[]) => Boolean(actor && roles.includes(actor.role))),
  hasEmployeePermission: vi.fn(() => false),
}));

vi.mock('@/lib/employee-lifecycle', () => ({
  verifyTargetEmployeeAccess: vi.fn(async () => undefined),
}));

vi.mock('@/lib/notifications/policy-matrix', () => ({
  dispatchMatrixNotifications: mockState.dispatchMatrix,
}));

vi.mock('@/lib/wallet/core', async () => {
  const actual = await vi.importActual<typeof import('@/lib/wallet/core')>('@/lib/wallet/core');
  return {
    ...actual,
    liveWalletActor: vi.fn(async (_tx: any, actor: any) => actor),
    walletTransaction: vi.fn(async (work: any) => {
      const { prisma } = await import('@/lib/prisma');
      return work(prisma);
    }),
  };
});

vi.mock('@/lib/prisma', () => {
  const db: any = {
    organization: {
      findFirst: vi.fn(async () => ({ id: mockState.orgId })),
    },
    workspaceSetting: {
      findUnique: vi.fn(async ({ where }: any) => {
        const key = where?.organizationId_key?.key;
        const val = mockState.settingStore.get(key);
        return val ? { key, value: val, updatedAt: new Date('2026-12-05T08:00:00Z') } : null;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const keys: string[] = where?.key?.in || [];
        return keys
          .filter((k) => mockState.settingStore.has(k))
          .map((k) => ({ key: k, value: mockState.settingStore.get(k)!, updatedAt: new Date('2026-12-05T08:00:00Z') }));
      }),
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const key = where?.organizationId_key?.key || create?.key;
        const val = update?.value ?? create?.value;
        mockState.settingStore.set(key, val);
        return { key, value: val, updatedAt: new Date('2026-12-05T08:00:00Z') };
      }),
    },
    employee: {
      findUnique: vi.fn(async () => mockState.targetEmployee),
    },
    auditEvent: {
      create: mockState.auditCreate,
    },
    systemNotification: {
      create: mockState.notifCreate,
    },
    $queryRaw: vi.fn(async () => mockState.creditLots),
    $executeRaw: vi.fn(async (...args: any[]) => {
      mockState.executeRawCalls.push(args);
      return 1;
    }),
  };
  return { prisma: db };
});

import {
  assertStaffNotOnWithdrawalHold,
  getStaffWithdrawalHold,
  setStaffWithdrawalHold,
  staffHoldSettingKey,
} from '@/lib/wallet/withdrawal-hold';
import { POST as postWithdrawalHold } from '../backend/api/wallet/staff/[employeeId]/withdrawal-hold/route';
import { classifySalaryWithdrawalState } from '@/lib/finance/salary-report';

describe('Per-staff wallet & salary withdrawal hold', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.settingStore.clear();
    mockState.executeRawCalls = [];
    mockState.actor = {
      id: 'super-admin-1',
      legalName: 'Henry N.',
      role: 'SUPER_ADMIN',
    };
    mockState.targetEmployee = {
      id: 'emp-temi',
      legalName: 'Oyeleye Tope Catherine',
      employeeNumber: 'BEMS-BED-2026-0001',
      role: 'STAFF',
      status: 'ACTIVE',
      assignments: [{ subsidiaryId: 'org-bedu' }],
    };
    mockState.creditLots = [{ id: 'lot-nov-temi', availableMinor: BigInt(6_000_000) }];
  });

  it('rejects non-executive callers with 403', async () => {
    mockState.actor = { id: 'staff-other', legalName: 'Other Staff', role: 'STAFF' };
    const req = new Request('http://localhost/api/wallet/staff/emp-temi/withdrawal-hold', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hold: true, scope: 'SALARY' }),
    });
    const res = await postWithdrawalHold(req, { params: Promise.resolve({ employeeId: 'emp-temi' }) });
    expect(res.status).toBe(403);
  });

  it('holds a specific month salary lot, invalidates pending challenges, audits, and notifies staff', async () => {
    const res = await setStaffWithdrawalHold(mockState.actor, 'emp-temi', {
      hold: true,
      scope: 'SALARY',
      payrollItemId: 'pi-nov-temi',
      reason: 'Pending disciplinary handover',
    });

    expect(res.success).toBe(true);
    expect(res.held).toBe(true);
    expect(res.payrollItemId).toBe('pi-nov-temi');
    expect(res.affectedLotCount).toBe(1);
    expect(res.affectedAmountMinor).toBe('6000000');
    // 1st executeRaw freezes the credit lot; 2nd invalidates pending WalletChallenge
    expect(mockState.executeRawCalls.length).toBe(2);
    expect(mockState.auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'STAFF_WALLET_WITHDRAWAL_HELD',
          targetId: 'emp-temi',
        }),
      })
    );
    expect(mockState.notifCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          employeeId: 'emp-temi',
          kind: 'WALLET_WITHDRAWAL_HELD',
        }),
      })
    );
  });

  it('sets per-staff standing SALARY hold that blocks SALARY channel while leaving REQUEST channel open', async () => {
    await setStaffWithdrawalHold(mockState.actor, 'emp-temi', {
      hold: true,
      scope: 'SALARY',
      reason: 'Salary under review',
    });

    const stored = await getStaffWithdrawalHold('emp-temi');
    expect(stored.held).toBe(true);
    expect(stored.scope).toBe('SALARY');
    expect(stored.reason).toBe('Salary under review');
    expect(mockState.settingStore.has(staffHoldSettingKey('emp-temi'))).toBe(true);

    await expect(assertStaffNotOnWithdrawalHold('emp-temi', 'SALARY')).rejects.toThrow(/Salary withdrawal is currently placed on hold/i);
    await expect(assertStaffNotOnWithdrawalHold('emp-temi', 'REQUEST')).resolves.toBeUndefined();
  });

  it('sets standing ALL hold blocking both channels, then releases cleanly', async () => {
    await setStaffWithdrawalHold(mockState.actor, 'emp-temi', {
      hold: true,
      scope: 'ALL',
      reason: 'Full wallet freeze pending audit',
    });

    await expect(assertStaffNotOnWithdrawalHold('emp-temi', 'SALARY')).rejects.toThrow(/Wallet withdrawals are currently placed on hold/i);
    await expect(assertStaffNotOnWithdrawalHold('emp-temi', 'REQUEST')).rejects.toThrow(/Wallet withdrawals are currently placed on hold/i);

    const released = await setStaffWithdrawalHold(mockState.actor, 'emp-temi', {
      hold: false,
      scope: 'ALL',
      reason: 'Audit cleared',
    });
    expect(released.held).toBe(false);
    expect(mockState.auditCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'STAFF_WALLET_WITHDRAWAL_RELEASED',
          targetId: 'emp-temi',
        }),
      })
    );
    await expect(assertStaffNotOnWithdrawalHold('emp-temi', 'SALARY')).resolves.toBeUndefined();
    await expect(assertStaffNotOnWithdrawalHold('emp-temi', 'REQUEST')).resolves.toBeUndefined();
  });

  it('suppresses withdrawal reminder eligibility in Report Studio when salary is frozen', () => {
    const state = classifySalaryWithdrawalState({
      isOfflineStaff: false,
      payrollItemStatus: 'WALLET_CREDITED',
      batchStatus: 'WALLET_CREDITED',
      netMinor: BigInt(6_000_000),
      hasManualDisbursement: false,
      workEmail: 'temi@bems.ng',
      employeeActive: true,
      isWithdrawalFrozen: true,
      creditLot: {
        amountMinor: BigInt(6_000_000),
        availableMinor: BigInt(6_000_000),
        heldMinor: BigInt(0),
        settledMinor: BigInt(0),
        createdAt: new Date('2026-12-02T16:14:41.000Z'),
      },
      transfers: [],
    });
    expect(state.withdrawalStatus).toBe('NOT_WITHDRAWN');
    expect(state.canNotify).toBe(false);
  });
});
