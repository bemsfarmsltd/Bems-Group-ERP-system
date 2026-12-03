export interface RequisitionHistoryEvent {
  key: string;
  title: string;
  subtitle: string;
  status: 'DONE' | 'CURRENT' | 'REJECTED' | 'PENDING';
  timestamp: string | null;
}

export interface MinimalRequestForHistory {
  createdAt?: Date | string | null;
  approvalStatus?: string | null;
  paymentStatus?: string | null;
  accountabilityStatus?: string | null;
  requestType?: string | null;
  subsidiary?: { legalName?: string | null } | null;
  requester?: { legalName?: string | null } | null;
  approvalSteps?: Array<{
    status?: string | null;
    approverName?: string | null;
    assignedRole?: string | null;
    decidedAt?: Date | string | null;
    decisionReason?: string | null;
  }> | null;
  disbursements?: Array<{
    paidAt?: Date | string | null;
    bankName?: string | null;
    externalReference?: string | null;
    status?: string | null;
  }> | null;
  accountabilityCase?: {
    status?: string | null;
    dueAt?: Date | string | null;
    verifiedAt?: Date | string | null;
    closureNotes?: string | null;
  } | null;
}

function toIsoOrNull(v?: Date | string | null): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Determines whether GET /api/requests is querying the caller's own personal
 * requisition history (which must never be clipped by current EmployeeAssignment
 * subsidiary) vs an executive cross-staff view (which remains strictly org-scoped).
 */
export function shouldQueryOwnRequisitionHistory(params: {
  isExecutive: boolean;
  mineParam?: string | null;
}): boolean {
  const mine = String(params.mineParam || '').trim().toLowerCase();
  if (mine === '1' || mine === 'true' || mine === 'yes') {
    return true;
  }
  return !params.isExecutive;
}

/**
 * Builds an accurate, 3-role-compliant chronological lifecycle history for a
 * staff requisition directly from persisted approval, disbursement, and
 * accountability records.
 */
export function buildRequisitionHistoryEvents(req: MinimalRequestForHistory): RequisitionHistoryEvent[] {
  const events: RequisitionHistoryEvent[] = [];
  const approvalStatus = String(req.approvalStatus || 'SUBMITTED').toUpperCase();
  const paymentStatus = String(req.paymentStatus || 'UNPAID').toUpperCase();
  const accountabilityStatus = String(req.accountabilityStatus || 'PENDING').toUpperCase();
  const steps = Array.isArray(req.approvalSteps) ? req.approvalSteps : [];
  const disbursements = Array.isArray(req.disbursements) ? req.disbursements : [];

  const requesterName = req.requester?.legalName || 'Staff Member';
  const subsidiaryName = req.subsidiary?.legalName || 'BEMS Group';

  events.push({
    key: 'SUBMITTED',
    title: 'Requisition Submitted',
    subtitle: `${requesterName} · ${subsidiaryName}`,
    status: 'DONE',
    timestamp: toIsoOrNull(req.createdAt),
  });

  const rejectedStep = steps.find((s) => String(s.status || '').toUpperCase() === 'REJECTED');
  const approvedStep = [...steps]
    .reverse()
    .find((s) => String(s.status || '').toUpperCase() === 'APPROVED');

  if (approvalStatus === 'REJECTED') {
    const reason = rejectedStep?.decisionReason?.trim();
    events.push({
      key: 'GMD_REVIEW',
      title: 'Declined by The Group Managing Director',
      subtitle: reason ? `Reason: ${reason}` : 'Requisition was declined during executive review.',
      status: 'REJECTED',
      timestamp: toIsoOrNull(rejectedStep?.decidedAt),
    });
    return events;
  }

  if (approvalStatus === 'CLARIFICATION_REQUESTED') {
    events.push({
      key: 'GMD_REVIEW',
      title: 'Clarification Requested',
      subtitle: 'The Group Managing Director requested more details — respond in Request Chat.',
      status: 'CURRENT',
      timestamp: toIsoOrNull(steps[steps.length - 1]?.decidedAt),
    });
  } else if (approvalStatus === 'APPROVED') {
    const approverLabel = approvedStep?.approverName
      ? `Approved by ${approvedStep.approverName}`
      : 'Approved by The Group Managing Director';
    events.push({
      key: 'GMD_REVIEW',
      title: 'GMD Executive Sign-Off',
      subtitle: approverLabel,
      status: 'DONE',
      timestamp: toIsoOrNull(approvedStep?.decidedAt),
    });
  } else {
    events.push({
      key: 'GMD_REVIEW',
      title: 'GMD Executive Review',
      subtitle: 'Awaiting approval from The Group Managing Director',
      status: 'CURRENT',
      timestamp: null,
    });
  }

  const latestDisb = disbursements[0];
  const isWalletAwaitingWithdrawal =
    paymentStatus === 'WALLET_CREDITED' && accountabilityStatus === 'AWAITING_WITHDRAWAL';
  const isPaidOut =
    paymentStatus === 'PAID' ||
    paymentStatus === 'RECIPIENT_CONFIRMED' ||
    (paymentStatus === 'WALLET_CREDITED' && !isWalletAwaitingWithdrawal);

  if (isWalletAwaitingWithdrawal) {
    events.push({
      key: 'DISBURSEMENT',
      title: 'Credited to BEMS Staff Wallet',
      subtitle: 'Available now in your Wallet tab for instant bank withdrawal.',
      status: 'CURRENT',
      timestamp: toIsoOrNull(latestDisb?.paidAt || approvedStep?.decidedAt),
    });
  } else if (isPaidOut) {
    const refParts = [
      latestDisb?.bankName || 'Monnify Bank Settlement',
      latestDisb?.externalReference ? `Ref: ${latestDisb.externalReference}` : '',
    ].filter(Boolean);
    events.push({
      key: 'DISBURSEMENT',
      title: 'Disbursed to Bank Account',
      subtitle: refParts.join(' · '),
      status: 'DONE',
      timestamp: toIsoOrNull(latestDisb?.paidAt),
    });
  } else {
    events.push({
      key: 'DISBURSEMENT',
      title: 'Wallet Credit & Bank Payout',
      subtitle:
        approvalStatus === 'APPROVED'
          ? 'Approved — queued for funded wallet release'
          : 'Unlocks after GMD executive sign-off',
      status: approvalStatus === 'APPROVED' ? 'CURRENT' : 'PENDING',
      timestamp: null,
    });
  }

  if (accountabilityStatus !== 'NOT_REQUIRED') {
    if (accountabilityStatus === 'CLOSED' || accountabilityStatus === 'VERIFIED') {
      events.push({
        key: 'ACCOUNTABILITY',
        title: 'Accountability Reconciled & Closed',
        subtitle: req.accountabilityCase?.closureNotes?.trim() || 'Proof of utilization verified and closed.',
        status: 'DONE',
        timestamp: toIsoOrNull(req.accountabilityCase?.verifiedAt),
      });
    } else if (accountabilityStatus === 'EVIDENCE_SUBMITTED') {
      events.push({
        key: 'ACCOUNTABILITY',
        title: 'Retirement Evidence Submitted',
        subtitle: 'Receipts & proof uploaded — awaiting verification.',
        status: 'CURRENT',
        timestamp: null,
      });
    } else if (isPaidOut) {
      events.push({
        key: 'ACCOUNTABILITY',
        title: '72h Proof of Utilization Due',
        subtitle: 'Upload receipts and deliverable evidence under the 72h SLA tab.',
        status: 'CURRENT',
        timestamp: toIsoOrNull(req.accountabilityCase?.dueAt),
      });
    } else {
      events.push({
        key: 'ACCOUNTABILITY',
        title: '72h Proof of Utilization',
        subtitle: 'Starts once funds are withdrawn to your bank account.',
        status: 'PENDING',
        timestamp: null,
      });
    }
  }

  return events;
}
