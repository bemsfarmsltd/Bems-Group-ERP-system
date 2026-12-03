import { describe, expect, it } from 'vitest';
import {
  buildRequisitionHistoryEvents,
  shouldQueryOwnRequisitionHistory,
} from '@/lib/requests/history';

describe('Staff Requisition History Scope & Lifecycle Events', () => {
  it('always uses own-history mode for non-executive staff so cross-subsidiary requisitions are never hidden', () => {
    expect(shouldQueryOwnRequisitionHistory({ isExecutive: false })).toBe(true);
    expect(shouldQueryOwnRequisitionHistory({ isExecutive: false, mineParam: null })).toBe(true);
    expect(shouldQueryOwnRequisitionHistory({ isExecutive: false, mineParam: '0' })).toBe(true);
  });

  it('honors explicit mine=1 for CUSTOM_ADMIN / executive accounts inside the Staff App while preserving executive scope otherwise', () => {
    expect(shouldQueryOwnRequisitionHistory({ isExecutive: true, mineParam: '1' })).toBe(true);
    expect(shouldQueryOwnRequisitionHistory({ isExecutive: true, mineParam: 'true' })).toBe(true);
    expect(shouldQueryOwnRequisitionHistory({ isExecutive: true, mineParam: null })).toBe(false);
    expect(shouldQueryOwnRequisitionHistory({ isExecutive: true, mineParam: '' })).toBe(false);
  });

  it('builds a real 3-role chronological timeline for an in-review requisition without legacy HOD/Finance Desk roles', () => {
    const events = buildRequisitionHistoryEvents({
      createdAt: '2026-12-02T10:00:00.000Z',
      approvalStatus: 'IN_REVIEW',
      paymentStatus: 'UNPAID',
      accountabilityStatus: 'PENDING',
      requester: { legalName: 'Oluwakayode Tobiloba Timothy' },
      subsidiary: { legalName: 'BEMS Group' },
      approvalSteps: [{ status: 'PENDING', assignedRole: 'GMD' }],
    });

    expect(events.map((e) => [e.key, e.status])).toEqual([
      ['SUBMITTED', 'DONE'],
      ['GMD_REVIEW', 'CURRENT'],
      ['DISBURSEMENT', 'PENDING'],
      ['ACCOUNTABILITY', 'PENDING'],
    ]);
    const serialized = JSON.stringify(events);
    expect(serialized).not.toMatch(/Head of Operations|Finance Desk|HOD|COO/i);
  });

  it('stops cleanly at the GMD decline step and surfaces the exact rejection reason', () => {
    const events = buildRequisitionHistoryEvents({
      createdAt: '2026-12-01T09:00:00.000Z',
      approvalStatus: 'REJECTED',
      paymentStatus: 'UNPAID',
      accountabilityStatus: 'NOT_REQUIRED',
      requester: { legalName: 'Oyeleye Tope Catherine' },
      subsidiary: { legalName: 'BemsSoft Hub Ltd' },
      approvalSteps: [
        {
          status: 'REJECTED',
          assignedRole: 'GMD',
          approverName: 'Dr. Pastra',
          decidedAt: '2026-12-01T14:30:00.000Z',
          decisionReason: 'Duplicate vendor invoice submitted',
        },
      ],
    });

    expect(events).toHaveLength(2);
    expect(events[1].status).toBe('REJECTED');
    expect(events[1].subtitle).toContain('Duplicate vendor invoice submitted');
    expect(events[1].timestamp).toBe('2026-12-01T14:30:00.000Z');
  });

  it('marks WALLET_CREDITED awaiting withdrawal as ready in BEMS Staff Wallet before starting 72h retirement', () => {
    const events = buildRequisitionHistoryEvents({
      createdAt: '2026-12-02T08:00:00.000Z',
      approvalStatus: 'APPROVED',
      paymentStatus: 'WALLET_CREDITED',
      accountabilityStatus: 'AWAITING_WITHDRAWAL',
      requester: { legalName: 'Emelike John Nwangoro' },
      subsidiary: { legalName: 'SmartAirs Gov Technologies Ltd (Edo State)' },
      approvalSteps: [
        {
          status: 'APPROVED',
          assignedRole: 'GMD',
          approverName: 'Dr. Pastra',
          decidedAt: '2026-12-02T11:00:00.000Z',
        },
      ],
    });

    expect(events.map((e) => [e.key, e.status])).toEqual([
      ['SUBMITTED', 'DONE'],
      ['GMD_REVIEW', 'DONE'],
      ['DISBURSEMENT', 'CURRENT'],
      ['ACCOUNTABILITY', 'PENDING'],
    ]);
    expect(events[2].title).toContain('BEMS Staff Wallet');
  });

  it('records bank settlement reference and closed accountability timestamps for settled requisitions', () => {
    const events = buildRequisitionHistoryEvents({
      createdAt: '2026-11-28T08:00:00.000Z',
      approvalStatus: 'APPROVED',
      paymentStatus: 'PAID',
      accountabilityStatus: 'CLOSED',
      requester: { legalName: 'Woyike Destiny' },
      subsidiary: { legalName: 'BemsSoft Hub Ltd' },
      approvalSteps: [
        { status: 'APPROVED', approverName: 'Dr. Pastra', decidedAt: '2026-11-28T10:00:00.000Z' },
      ],
      disbursements: [
        {
          paidAt: '2026-11-28T12:15:00.000Z',
          bankName: 'Monnify Instant Settlement',
          externalReference: 'MNFY-REF-8842',
        },
      ],
      accountabilityCase: {
        status: 'CLOSED',
        verifiedAt: '2026-11-29T16:00:00.000Z',
        closureNotes: 'Receipts matched invoice 100%',
      },
    });

    expect(events.every((e) => e.status === 'DONE')).toBe(true);
    expect(events[2].subtitle).toContain('MNFY-REF-8842');
    expect(events[3].subtitle).toContain('Receipts matched invoice 100%');
    expect(events[3].timestamp).toBe('2026-11-29T16:00:00.000Z');
  });
});
