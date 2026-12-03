import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockState = vi.hoisted(() => ({
  workDate: '2026-12-03',
  batch: null as any,
  executedProposal: null as any,
  sendEmail: vi.fn(),
  systemNotificationCreate: vi.fn(),
  workspaceSettingFindUnique: vi.fn(),
  workspaceSettingUpsert: vi.fn(),
}));

vi.mock('@/lib/attendance/token', () => ({
  getLagosTime: vi.fn(() => ({ workDate: mockState.workDate })),
  isWeeklyOffDay: vi.fn(() => ({ isOffDay: false })),
}));

vi.mock('@/lib/email', () => ({
  sendEmail: mockState.sendEmail,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    organization: {
      findFirst: vi.fn(async () => ({ id: 'org-root' })),
    },
    workspaceSetting: {
      findUnique: mockState.workspaceSettingFindUnique,
      upsert: mockState.workspaceSettingUpsert,
    },
    payrollPeriod: {
      findFirst: vi.fn(async () => (mockState.batch ? { batches: [mockState.batch] } : null)),
    },
    walletReleaseProposal: {
      findFirst: vi.fn(async () => mockState.executedProposal),
    },
    attendanceRecord: {
      findMany: vi.fn(async () => []),
    },
    employee: {
      findMany: vi.fn(async () => [
        { id: 'gmd-1', legalName: 'Dr. Pastra', role: 'GMD', workEmail: 'gmd@bems.ng' },
      ]),
    },
    systemNotification: {
      create: mockState.systemNotificationCreate,
    },
  },
}));

import { resolvePaydayWindow, sendPaydayReminder } from '@/lib/notifications/payday-reminder';

describe('Payday Reminder Suppression & Arrears Labeling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.workDate = '2026-12-03';
    mockState.batch = null;
    mockState.executedProposal = null;
    mockState.workspaceSettingFindUnique.mockResolvedValue(null);
    mockState.sendEmail.mockResolvedValue({ success: true, messageId: 'msg-1' });
  });

  it('labels December 3 payday as November 2026 (earned arrears month) and January 3 as December 2026', () => {
    const dec3 = resolvePaydayWindow('2026-12-03');
    expect(dec3.payYear).toBe(2026);
    expect(dec3.payMonth).toBe(12);
    expect(dec3.daysRemaining).toBe(0);
    expect(dec3.inWindow).toBe(true);
    expect(dec3.periodName).toBe('November 2026');

    const dec29 = resolvePaydayWindow('2026-12-29');
    expect(dec29.payYear).toBe(2027);
    expect(dec29.payMonth).toBe(1);
    expect(dec29.daysRemaining).toBe(5);
    expect(dec29.inWindow).toBe(true);
    expect(dec29.periodName).toBe('December 2026');
  });

  it('skips sending email and in-app notification when batch status is WALLET_CREDITED, PAID, or DISBURSED', async () => {
    for (const status of ['WALLET_CREDITED', 'PAID', 'DISBURSED']) {
      vi.clearAllMocks();
      mockState.batch = { id: 'batch-1', status, items: [{ employeeId: 'e1', grossMinor: BigInt(10_000_000) }] };
      const res = await sendPaydayReminder({ force: true });
      expect(res.skipped).toBe(true);
      expect(res.reason).toContain('November 2026');
      expect(res.reason).toContain(status);
      expect(mockState.sendEmail).not.toHaveBeenCalled();
      expect(mockState.systemNotificationCreate).not.toHaveBeenCalled();
    }
  });

  it('skips sending reminder when an EXECUTED PAYROLL_BATCH WalletReleaseProposal already exists', async () => {
    mockState.batch = { id: 'batch-1', status: 'APPROVED', items: [{ employeeId: 'e1', grossMinor: BigInt(10_000_000) }] };
    mockState.executedProposal = { id: 'prop-1' };

    const res = await sendPaydayReminder({ force: true });
    expect(res.skipped).toBe(true);
    expect(mockState.sendEmail).not.toHaveBeenCalled();
    expect(mockState.systemNotificationCreate).not.toHaveBeenCalled();
  });

  it('still sends reminder labeled November 2026 when batch is SUBMITTED and unpaid', async () => {
    mockState.batch = { id: 'batch-1', status: 'SUBMITTED', items: [{ employeeId: 'e1', grossMinor: BigInt(10_000_000) }] };
    mockState.executedProposal = null;

    const res = await sendPaydayReminder({ force: true });
    expect(res.skipped).toBe(false);
    expect(mockState.sendEmail).toHaveBeenCalledTimes(1);
    expect(mockState.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: expect.stringContaining('November 2026'),
      })
    );
    expect(mockState.sendEmail.mock.calls[0][0].subject).not.toContain('December 2026');
  });
});
