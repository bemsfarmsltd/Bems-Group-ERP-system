import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockState = vi.hoisted(() => ({
  employee: null as any,
  queryRawImpl: vi.fn(),
  executeRawImpl: vi.fn(),
  verifyMonnifyDestination: vi.fn(),
  tx: null as any,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    employee: {
      findUnique: vi.fn(async () => mockState.employee),
    },
    $queryRaw: mockState.queryRawImpl,
    $executeRaw: mockState.executeRawImpl,
    $transaction: vi.fn(async (fn: any) => fn(mockState.tx)),
  },
}));

vi.mock('@/lib/wallet/provider', () => ({
  verifyMonnifyDestination: mockState.verifyMonnifyDestination,
}));

vi.mock('@/lib/wallet/payout-control', () => ({
  assertPayoutsEnabled: vi.fn(async () => undefined),
}));

vi.mock('@/lib/wallet/core', async () => {
  const actual = await vi.importActual<typeof import('@/lib/wallet/core')>('@/lib/wallet/core');
  return {
    ...actual,
    liveWalletActor: vi.fn(async (_tx: any, actor: any) => actor),
    walletTransaction: vi.fn(async (fn: any) => fn(mockState.tx)),
  };
});

import { resolveBankCode } from '@/lib/monnify';
import {
  clearAutoVerifyFailureCacheForTests,
  ensureRegistrationBankVerified,
} from '@/lib/wallet/auto-verify-bank';
import { planWalletWithdrawal } from '@/lib/wallet/withdrawals';

const staffActor: any = {
  id: 'emp-1',
  role: 'STAFF',
  legalName: 'Emelike John Nwangoro',
};

describe('Registration Bank Auto-Verification & Wallet Compatibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAutoVerifyFailureCacheForTests();
    mockState.employee = null;
    mockState.queryRawImpl.mockResolvedValue([]);
    mockState.executeRawImpl.mockResolvedValue(1);
  });

  it('resolves Monnify bank codes for every staff registration bank name variant', () => {
    expect(resolveBankCode('OPay Digital Services')).toBe('999992');
    expect(resolveBankCode('Access Bank')).toBe('044');
    expect(resolveBankCode('Access Bank Plc')).toBe('044');
    expect(resolveBankCode('Guaranty Trust Bank (GTBank)')).toBe('058');
    expect(resolveBankCode('United Bank for Africa (UBA)')).toBe('033');
    expect(resolveBankCode('First City Monument Bank (FCMB)')).toBe('214');
    expect(resolveBankCode('Stanbic IBTC Bank')).toBe('221');
    expect(resolveBankCode('First Bank of Nigeria')).toBe('011');
    expect(resolveBankCode('Ecobank Nigeria')).toBe('050');
  });

  it('auto-verifies a staff member registration bank with Monnify and inserts a fingerprinted WalletBankAccount', async () => {
    mockState.employee = {
      id: 'emp-1',
      role: 'STAFF',
      status: 'ACTIVE',
      isOfflineStaff: false,
      bankName: 'OPay Digital Services',
      accountNumber: '8077291072',
      salaryBankName: 'OPay Digital Services',
      salaryAccountNumber: '8077291072',
    };
    mockState.queryRawImpl.mockResolvedValue([]);
    mockState.verifyMonnifyDestination.mockResolvedValue({
      accountNumber: '8077291072',
      bankCode: '999992',
      accountName: 'OBISESAN ESTHER',
    });

    const result = await ensureRegistrationBankVerified(staffActor);

    expect(result).toMatchObject({
      bankCode: '999992',
      accountNumber: '8077291072',
      accountName: 'OBISESAN ESTHER',
    });
    expect(mockState.verifyMonnifyDestination).toHaveBeenCalledWith('8077291072', '999992');
    expect(mockState.executeRawImpl).toHaveBeenCalledTimes(1);
  });

  it('skips Monnify lookup when the registration bank is already active in WalletBankAccount', async () => {
    mockState.employee = {
      id: 'emp-1',
      role: 'STAFF',
      status: 'ACTIVE',
      isOfflineStaff: false,
      bankName: 'Access Bank',
      accountNumber: '1658472410',
      salaryBankName: 'Access Bank',
      salaryAccountNumber: '1658472410',
    };
    mockState.queryRawImpl.mockResolvedValueOnce([
      { id: 'wb-existing-1', bankCode: '044', accountNumber: '1658472410', accountName: 'OSUJI SAMUEL' },
    ]);

    const result = await ensureRegistrationBankVerified(staffActor);

    expect(result?.id).toBe('wb-existing-1');
    expect(mockState.verifyMonnifyDestination).not.toHaveBeenCalled();
    expect(mockState.executeRawImpl).not.toHaveBeenCalled();
  });

  it('returns null gracefully and caches failure cooldown if Monnify cannot resolve the profile bank', async () => {
    mockState.employee = {
      id: 'emp-1',
      role: 'STAFF',
      status: 'ACTIVE',
      isOfflineStaff: false,
      bankName: 'Ecobank Nigeria',
      accountNumber: '0481003544',
      salaryBankName: 'Ecobank Nigeria',
      salaryAccountNumber: '0481003544',
    };
    mockState.queryRawImpl.mockResolvedValue([]);
    mockState.verifyMonnifyDestination.mockRejectedValue(new Error('Account resolution failed'));

    const first = await ensureRegistrationBankVerified(staffActor);
    const second = await ensureRegistrationBankVerified(staffActor);

    expect(first).toBeNull();
    expect(second).toBeNull();
    // Second call uses failure cooldown without hammering Monnify
    expect(mockState.verifyMonnifyDestination).toHaveBeenCalledTimes(1);
  });

  it('rewrites stale cached reg-<id> bankAccountId in planWalletWithdrawal to the verified WalletBankAccount UUID', async () => {
    mockState.employee = {
      id: 'emp-1',
      role: 'STAFF',
      status: 'ACTIVE',
      isOfflineStaff: false,
      bankName: 'Ecobank Nigeria',
      accountNumber: '0481003544',
      salaryBankName: 'Ecobank Nigeria',
      salaryAccountNumber: '0481003544',
    };
    mockState.queryRawImpl.mockResolvedValue([]);
    mockState.verifyMonnifyDestination.mockRejectedValue(new Error('Old profile bank invalid'));

    // Staff already has another manually verified bank account (like Emelike's Access Bank!)
    mockState.tx = {
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join('?');
        if (sql.includes('FROM "WalletBankAccount"')) {
          return [{ id: 'b9566aaa-8f0d-4f7a-9ebe-8cee0dd8354e' }];
        }
        if (sql.includes('FROM "WalletCreditLot"')) {
          return [{ id: 'lot-sal-1', availableMinor: BigInt(18_000_000), category: 'SALARY' }];
        }
        return [];
      }),
    };

    const plan = await planWalletWithdrawal(staffActor, {
      amountMinor: '10000000',
      bankAccountId: 'reg-emp-1',
      idempotencyKey: 'mobile-12345678-SALARY_ALL',
      channel: 'SALARY',
    });

    expect(plan.intent.bankAccountId).toBe('b9566aaa-8f0d-4f7a-9ebe-8cee0dd8354e');
  });
});
