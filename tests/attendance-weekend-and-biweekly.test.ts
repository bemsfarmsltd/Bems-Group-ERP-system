import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  sendStaffAttendanceDeductionEmail: vi.fn(),
  queryDailyAttendanceRoster: vi.fn(),
  workspaceSettingFindUnique: vi.fn(),
  workspaceSettingUpsert: vi.fn(),
  systemNotificationFindFirst: vi.fn(),
  systemNotificationCreate: vi.fn(),
  attendanceRecordCreate: vi.fn(),
  attendanceRecordFindMany: vi.fn(),
  leaveRequestFindMany: vi.fn(),
  attendancePolicyFindMany: vi.fn(),
  employeeFindFirst: vi.fn(),
  employeeFindMany: vi.fn(),
  organizationFindFirst: vi.fn(),
}));

vi.mock('@/lib/email', () => ({
  sendEmail: mockState.sendEmail,
}));

vi.mock('@/lib/notifications/attendance-deduction-email', () => ({
  sendStaffAttendanceDeductionEmail: mockState.sendStaffAttendanceDeductionEmail,
}));

vi.mock('@/lib/services/attendance-roster', () => ({
  queryDailyAttendanceRoster: mockState.queryDailyAttendanceRoster,
}));

vi.mock('@/lib/notifications/policy-matrix', () => ({
  getNotificationPolicyMatrix: vi.fn(async () => ({})),
  getChannelConfigFromMatrix: vi.fn(() => ({ inApp: true, email: true, bridge: false })),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    organization: {
      findFirst: mockState.organizationFindFirst,
    },
    workspaceSetting: {
      findUnique: mockState.workspaceSettingFindUnique,
      upsert: mockState.workspaceSettingUpsert,
    },
    systemNotification: {
      findFirst: mockState.systemNotificationFindFirst,
      create: mockState.systemNotificationCreate,
    },
    employee: {
      findFirst: mockState.employeeFindFirst,
      findMany: mockState.employeeFindMany,
    },
    attendanceRecord: {
      findMany: mockState.attendanceRecordFindMany,
      create: mockState.attendanceRecordCreate,
    },
    leaveRequest: {
      findMany: mockState.leaveRequestFindMany,
    },
    attendancePolicy: {
      findMany: mockState.attendancePolicyFindMany,
    },
  },
}));

import { getWorkDateWeekday, isWeeklyOffDay } from '@/lib/attendance/token';
import { sendDailyAttendanceDigestEmail } from '@/lib/notifications/attendance-digest';
import {
  BIWEEKLY_INTERVAL_DAYS,
  BIWEEKLY_SUMMARY_SETTING_KEY,
  sendWeeklyStaffDeductionSummaries,
} from '@/lib/notifications/weekly-deduction-summary';
import { markDailyAbsences } from '@/lib/services/attendance-absence-sweeper';
import { POST as postDailyDigest } from '../backend/api/attendance/admin/daily-digest/route';
import { POST as postBiweeklySummary } from '../backend/api/attendance/admin/weekly-deduction-summary/route';

describe('Saturday/Sunday attendance skipping and bi-weekly staff summaries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.sendEmail.mockResolvedValue({ success: true, messageId: 'msg-1' });
    mockState.sendStaffAttendanceDeductionEmail.mockResolvedValue({ success: true });
    mockState.organizationFindFirst.mockResolvedValue({ id: 'org-root' });
    mockState.workspaceSettingFindUnique.mockResolvedValue(null);
    mockState.workspaceSettingUpsert.mockResolvedValue({ id: 'ws-1' });
    mockState.systemNotificationFindFirst.mockResolvedValue(null);
    mockState.systemNotificationCreate.mockResolvedValue({ id: 'notif-1' });
    mockState.attendanceRecordFindMany.mockResolvedValue([]);
    mockState.attendanceRecordCreate.mockResolvedValue({ id: 'att-1' });
    mockState.leaveRequestFindMany.mockResolvedValue([]);
    mockState.attendancePolicyFindMany.mockResolvedValue([
      { organizationId: 'sub-1', absenceDeductionPercent: 5.0 },
    ]);
    mockState.employeeFindFirst.mockResolvedValue({
      id: 'gmd-1',
      role: 'GMD',
      legalName: 'Dr. Pastra',
      workEmail: 'gmd@bems.ng',
    });
    mockState.queryDailyAttendanceRoster.mockResolvedValue({
      targetDate: '2026-12-07',
      roster: [],
      summary: {
        totalStaff: 5,
        onTimeMorning: 5,
        lateMorning: 0,
        absent: 0,
        checkedOutEvening: 0,
        offDays: 0,
        attendanceRate: 100,
      },
    });
  });

  it('treats Saturday and Sunday as company-wide off-days regardless of custom schedule', () => {
    expect(getWorkDateWeekday('2026-12-05')).toEqual({
      dayIndex: 6,
      dayName: 'Saturday',
      isWeekend: true,
    });
    expect(getWorkDateWeekday('2026-12-06')).toEqual({
      dayIndex: 0,
      dayName: 'Sunday',
      isWeekend: true,
    });
    expect(getWorkDateWeekday('2026-12-07')).toEqual({
      dayIndex: 1,
      dayName: 'Monday',
      isWeekend: false,
    });

    // Even if a staff member's schedule only had '0' (Sunday), Saturday is still skipped
    expect(isWeeklyOffDay('0', new Date('2026-12-05T12:00:00Z')).isOffDay).toBe(true);
    expect(isWeeklyOffDay('0', new Date('2026-12-06T12:00:00Z')).isOffDay).toBe(true);
    expect(isWeeklyOffDay('0', new Date('2026-12-07T12:00:00Z')).isOffDay).toBe(false);
  });

  it('skips daily attendance digest email on Saturday and Sunday and sends on Monday', async () => {
    const satResult = await sendDailyAttendanceDigestEmail({
      date: '2026-12-05',
      recipients: ['gmd@bems.ng'],
    });
    expect(satResult).toMatchObject({
      success: true,
      skipped: true,
      date: '2026-12-05',
      sentCount: 0,
    });
    expect(mockState.queryDailyAttendanceRoster).not.toHaveBeenCalled();
    expect(mockState.sendEmail).not.toHaveBeenCalled();

    const sunResult = await sendDailyAttendanceDigestEmail({
      date: '2026-12-06',
      recipients: ['gmd@bems.ng'],
    });
    expect(sunResult).toMatchObject({
      success: true,
      skipped: true,
      date: '2026-12-06',
      sentCount: 0,
    });
    expect(mockState.sendEmail).not.toHaveBeenCalled();

    const monResult = await sendDailyAttendanceDigestEmail({
      date: '2026-12-07',
      recipients: ['gmd@bems.ng'],
    });
    expect(monResult).toMatchObject({
      success: true,
      date: '2026-12-07',
      sentCount: 1,
    });
    expect(mockState.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('globally skips absence marking and deduction emails on Saturday and Sunday', async () => {
    mockState.employeeFindMany.mockResolvedValue([
      {
        id: 'emp-1',
        legalName: 'Adaeze Okoro',
        employeeNumber: 'BEMS-001',
        workEmail: 'adaeze@bems.ng',
        createdAt: new Date('2026-01-01T00:00:00Z'),
        attendanceTrackingStartDate: null,
        workSchedule: { weeklyOffDays: '0' }, // Only Sunday in DB; Saturday must still be skipped
        assignments: [{ subsidiaryId: 'sub-1' }],
        employmentAgreements: [{ compensations: [{ grossMinor: BigInt(10_000_000) }] }],
      },
    ]);

    const satSweep = await markDailyAbsences({ date: '2026-12-05' });
    expect(satSweep).toMatchObject({
      success: true,
      date: '2026-12-05',
      markedCount: 0,
      skippedWeekend: true,
      skippedSaturday: true,
      skippedSunday: false,
    });
    expect(mockState.attendanceRecordCreate).not.toHaveBeenCalled();
    expect(mockState.sendStaffAttendanceDeductionEmail).not.toHaveBeenCalled();

    const sunSweep = await markDailyAbsences({ date: '2026-12-06' });
    expect(sunSweep).toMatchObject({
      success: true,
      date: '2026-12-06',
      markedCount: 0,
      skippedWeekend: true,
      skippedSaturday: false,
      skippedSunday: true,
    });
    expect(mockState.attendanceRecordCreate).not.toHaveBeenCalled();

    const monSweep = await markDailyAbsences({ date: '2026-12-07' });
    expect(monSweep).toMatchObject({
      success: true,
      date: '2026-12-07',
      markedCount: 1,
    });
    expect(mockState.attendanceRecordCreate).toHaveBeenCalledTimes(1);
    expect(mockState.sendStaffAttendanceDeductionEmail).toHaveBeenCalledTimes(1);
  });

  it('sends staff deduction summary every 2 weeks (14 days), skipping alternate weeks and excluding Saturday deductions', async () => {
    mockState.employeeFindMany.mockResolvedValue([
      {
        id: 'emp-1',
        legalName: 'Chidi Eze',
        employeeNumber: 'BEMS-002',
        workEmail: 'chidi@bems.ng',
        workSchedule: { weeklyOffDays: '0' },
        assignments: [{ subsidiaryId: 'sub-1' }],
        employmentAgreements: [{ compensations: [{ grossMinor: BigInt(10_000_000) }] }],
        attendanceRecords: [
          // Saturday record should be ignored in deduction totals
          { workDate: '2026-12-05', status: 'ABSENT', deductionPercent: 5, excuseStatus: 'NONE' },
          // Weekday late record should be counted
          { workDate: '2026-12-04', status: 'LATE', deductionPercent: 2, excuseStatus: 'NONE' },
        ],
      },
    ]);

    // 1. Initial dispatch on Sunday Dec 6
    const first = await sendWeeklyStaffDeductionSummaries({ date: '2026-12-06' });
    expect(first).toMatchObject({
      success: true,
      skipped: false,
      cadenceDays: BIWEEKLY_INTERVAL_DAYS,
      asOfDate: '2026-12-06',
      nextEligibleDate: '2026-12-20',
      emailsSent: 1,
      notificationsCreated: 1,
    });
    expect(mockState.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'chidi@bems.ng',
        subject: expect.stringContaining('Bi-Weekly Deduction Summary — 2026-12 (2% Deduction)'),
      })
    );
    expect(mockState.workspaceSettingUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId_key: {
            organizationId: 'org-root',
            key: BIWEEKLY_SUMMARY_SETTING_KEY,
          },
        },
        update: { value: '2026-12-06', updatedById: 'SYSTEM' },
      })
    );

    // 2. One week later (Sunday Dec 13) -> skipped automatically
    vi.clearAllMocks();
    mockState.organizationFindFirst.mockResolvedValue({ id: 'org-root' });
    mockState.workspaceSettingFindUnique.mockResolvedValue({ value: '2026-12-06' });
    const weekOne = await sendWeeklyStaffDeductionSummaries({ date: '2026-12-13' });
    expect(weekOne).toMatchObject({
      success: true,
      skipped: true,
      cadenceDays: 14,
      lastSentDate: '2026-12-06',
      nextEligibleDate: '2026-12-20',
      daysRemaining: 7,
      emailsSent: 0,
      notificationsCreated: 0,
    });
    expect(mockState.sendEmail).not.toHaveBeenCalled();
    expect(mockState.systemNotificationCreate).not.toHaveBeenCalled();

    // 3. Fallback when WorkspaceSetting is absent but historical SystemNotification was sent 7 days ago
    vi.clearAllMocks();
    mockState.organizationFindFirst.mockResolvedValue({ id: 'org-root' });
    mockState.workspaceSettingFindUnique.mockResolvedValue(null);
    mockState.systemNotificationFindFirst.mockResolvedValue({
      createdAt: new Date('2026-11-29T11:00:00Z'),
      metadata: { asOfDate: '2026-11-29' },
    });
    const transitionSkip = await sendWeeklyStaffDeductionSummaries({ date: '2026-12-06' });
    expect(transitionSkip).toMatchObject({
      success: true,
      skipped: true,
      lastSentDate: '2026-11-29',
      nextEligibleDate: '2026-12-13',
      daysRemaining: 7,
    });
    expect(mockState.sendEmail).not.toHaveBeenCalled();

    // 4. Two weeks later (Sunday Dec 20) -> sends again
    vi.clearAllMocks();
    mockState.organizationFindFirst.mockResolvedValue({ id: 'org-root' });
    mockState.workspaceSettingFindUnique.mockResolvedValue({ value: '2026-12-06' });
    mockState.sendEmail.mockResolvedValue({ success: true, messageId: 'msg-2' });
    mockState.systemNotificationCreate.mockResolvedValue({ id: 'notif-2' });
    mockState.workspaceSettingUpsert.mockResolvedValue({ id: 'ws-2' });
    mockState.employeeFindMany.mockResolvedValue([
      {
        id: 'emp-1',
        legalName: 'Chidi Eze',
        employeeNumber: 'BEMS-002',
        workEmail: 'chidi@bems.ng',
        workSchedule: { weeklyOffDays: '0,6' },
        assignments: [{ subsidiaryId: 'sub-1' }],
        employmentAgreements: [{ compensations: [{ grossMinor: BigInt(10_000_000) }] }],
        attendanceRecords: [],
      },
    ]);
    const weekTwo = await sendWeeklyStaffDeductionSummaries({ date: '2026-12-20' });
    expect(weekTwo).toMatchObject({
      success: true,
      skipped: false,
      asOfDate: '2026-12-20',
      nextEligibleDate: '2027-01-03',
      emailsSent: 1,
      notificationsCreated: 1,
    });
    expect(mockState.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('prevents automated cron calls from overriding weekend digest skip or 14-day bi-weekly cadence', async () => {
    const prevSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'test-cron-secret-123';
    try {
      const digestReq = new Request('https://api.bemserp.work/api/attendance/admin/daily-digest', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-cron-secret': 'test-cron-secret-123',
        },
        body: JSON.stringify({ date: '2026-12-05', force: true }),
      });
      const digestRes = await postDailyDigest(digestReq);
      expect(digestRes.status).toBe(200);
      const digestJson = await digestRes.json();
      expect(digestJson).toMatchObject({ success: true, skipped: true, sentCount: 0 });
      expect(mockState.sendEmail).not.toHaveBeenCalled();

      mockState.workspaceSettingFindUnique.mockResolvedValue({ value: '2026-12-06' });
      const summaryReq = new Request('https://api.bemserp.work/api/attendance/admin/weekly-deduction-summary', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-cron-secret': 'test-cron-secret-123',
        },
        body: JSON.stringify({ date: '2026-12-13', force: true }),
      });
      const summaryRes = await postBiweeklySummary(summaryReq);
      expect(summaryRes.status).toBe(200);
      const summaryJson = await summaryRes.json();
      expect(summaryJson).toMatchObject({
        success: true,
        skipped: true,
        lastSentDate: '2026-12-06',
        nextEligibleDate: '2026-12-20',
        emailsSent: 0,
      });
      expect(mockState.sendEmail).not.toHaveBeenCalled();
    } finally {
      if (prevSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevSecret;
    }
  });
});
