'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, Printer, RefreshCw, Search, ShieldCheck, Wallet, Clock, CheckCircle2, X, ExternalLink, Eye, Layers, ArrowRight, Bell, Send, AlertTriangle, UserPlus, Lock, Unlock } from 'lucide-react';
import { resolveApiUrl } from '@/lib/api-client';
import { walletMoney } from '@/components/wallet/WalletView';
import type { SalaryReportRow, SalaryReportSummary, SalaryWithdrawalStatus } from '@/lib/finance/salary-report';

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

type ReportRow = {
  organizationId: string;
  name: string;
  code: string;
  subtitle?: string;
  type?: string;
  settledTxCount: number;
  totalTxCount: number;
  approvedGrossMinor: string;
  chargesMinor: string;
  netDisbursableMinor: string;
  settledMinor: string;
  pendingMinor: string;
  walletCreditedMinor?: string;
  awaitingReleaseMinor?: string;
  totalRequestedMinor: string;
  settlementPct: number;
  transactions?: DrillTransactionItem[];
};

type PayrollPeriodOption = {
  id: string;
  year: number;
  month: number;
  label: string;
  batchStatus: string;
};

type ReportStudioPayload = {
  view?: string;
  statementRef: string;
  period: { key: string; label: string; from: string; to: string };
  selectedPayrollPeriodId?: string;
  availablePayrollPeriods?: PayrollPeriodOption[];
  canManageWithdrawalHolds?: boolean;
  salarySummary?: SalaryReportSummary;
  salaryRows?: SalaryReportRow[];
  kpis: {
    approvedGrossMinor: string;
    chargesMinor: string;
    netSettledMinor: string;
    pendingMinor: string;
    walletCreditedMinor?: string;
    awaitingReleaseMinor?: string;
    totalRequestedMinor: string;
    settledTxCount: number;
    totalTxCount: number;
    settlementPct: number;
    accountabilityClosedCount: number;
    accountabilityTotalCount: number;
    accountabilityRatePct: number;
  };
  rows: ReportRow[];
  totals: {
    settledTxCount: number;
    totalTxCount: number;
    approvedGrossMinor: string;
    chargesMinor: string;
    netDisbursableMinor: string;
    settledMinor: string;
    pendingMinor: string;
    walletCreditedMinor?: string;
    awaitingReleaseMinor?: string;
    totalRequestedMinor: string;
    settlementPct: number;
  };
};

const VIEW_OPTIONS = [
  { key: 'ENTITIES', label: 'By Entity', title: 'Subsidiary & Holding Company Settlement Statement', colLabel: 'ENTITY NAME', codeLabel: 'CODE' },
  { key: 'STAFF', label: 'By Staff', title: 'Staff Expenditure, Wallet & Settlement Statement', colLabel: 'STAFF MEMBER', codeLabel: 'STAFF ID' },
  { key: 'ACCOUNTS', label: 'By Account', title: 'Treasury, Monnify & Bank Account Settlement Statement', colLabel: 'ACCOUNT / BANK', codeLabel: 'ACCOUNT' },
  { key: 'PAYMENT_TYPES', label: 'By Payment Type', title: 'Payment Type & Channel Settlement Statement', colLabel: 'PAYMENT TYPE', codeLabel: 'TYPE' },
  { key: 'CATEGORIES', label: 'By Category', title: 'Expenditure Category Settlement Statement', colLabel: 'REQUEST CATEGORY', codeLabel: 'CATEGORY' },
  { key: 'RECURRING', label: 'By Recurring', title: 'Recurring Commitments vs. One-Off Settlement Statement', colLabel: 'CADENCE / TYPE', codeLabel: 'MODE' },
  { key: 'SALARY', label: 'By Salary', title: 'Staff Salary Crediting & Bank Withdrawal Statement', colLabel: 'STAFF MEMBER', codeLabel: 'STAFF ID' },
] as const;

const SALARY_STATUS_BADGE: Record<SalaryWithdrawalStatus, { label: string; bg: string; color: string; border: string }> = {
  WITHDRAWN: { label: '✓ Withdrawn', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  PARTIALLY_WITHDRAWN: { label: '◐ Partial', bg: '#e0f2fe', color: '#0369a1', border: '#bae6fd' },
  IN_TRANSIT: { label: '⏳ In Transit', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  NOT_WITHDRAWN: { label: '● Not Withdrawn', bg: '#fef3c7', color: '#b45309', border: '#fde68a' },
  DIRECT_SETTLED: { label: '✓ Direct Bank', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  DIRECT_PENDING: { label: '⏳ Direct Pending', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  DIRECT_FAILED: { label: '⚠ Transfer Failed', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  PAID_LEGACY: { label: '✓ Paid (Legacy)', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  AWAITING_RELEASE: { label: 'Awaiting Release', bg: '#f1f5f9', color: '#475569', border: '#e2e8f0' },
};

function fmtDateTimeShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

const PERIOD_OPTIONS = [
  { key: 'THIS_MONTH', label: 'This Month' },
  { key: 'LAST_MONTH', label: 'Last Month' },
  { key: 'YTD', label: 'Year to Date' },
  { key: 'ALL_TIME', label: 'All-Time' },
  { key: 'CUSTOM', label: 'Custom Range' },
] as const;

const fmtNaira = (minor: string | bigint | number) => walletMoney(String(minor ?? '0'));

export function ReportStudioView({
  scope,
  onSelectBusiness,
}: {
  scope: string;
  onSelectBusiness?: (id: string) => void;
}) {
  const [viewKey, setViewKey] = useState<string>('ENTITIES');
  const [periodKey, setPeriodKey] = useState<string>('THIS_MONTH');
  const [fromDate, setFromDate] = useState<string>(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10));
  const [toDate, setToDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [search, setSearch] = useState('');
  const [data, setData] = useState<ReportStudioPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDrillRow, setSelectedDrillRow] = useState<ReportRow | null>(null);
  const [drillFilter, setDrillFilter] = useState<'ALL' | 'SETTLED' | 'PENDING' | 'RECURRING'>('ALL');
  const [drillSearch, setDrillSearch] = useState('');

  // Salary tab specific state
  const [payrollPeriodId, setPayrollPeriodId] = useState<string>('');
  const [salaryStatusFilter, setSalaryStatusFilter] = useState<'ALL' | 'NOT_WITHDRAWN' | 'PARTIAL_TRANSIT' | 'WITHDRAWN' | 'OFFLINE'>('ALL');
  const [selectedSalaryRow, setSelectedSalaryRow] = useState<SalaryReportRow | null>(null);
  const [notifyingIds, setNotifyingIds] = useState<Record<string, boolean>>({});
  const [bulkNotifying, setBulkNotifying] = useState(false);
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [notifyBanner, setNotifyBanner] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [holdTargetRow, setHoldTargetRow] = useState<SalaryReportRow | null>(null);
  const [holdScope, setHoldScope] = useState<'MONTH_ONLY' | 'SALARY' | 'ALL'>('MONTH_ONLY');
  const [holdReason, setHoldReason] = useState('');
  const [holdSubmitting, setHoldSubmitting] = useState(false);

  const handleToggleSalaryHold = async () => {
    if (!holdTargetRow) return;
    const isReleasing = Boolean(holdTargetRow.isWithdrawalFrozen);
    setHoldSubmitting(true);
    setNotifyBanner(null);
    try {
      const payload = isReleasing
        ? {
            hold: false,
            scope: 'ALL' as const,
            payrollItemId: undefined,
            reason: holdReason.trim() || undefined,
          }
        : holdScope === 'MONTH_ONLY'
          ? {
              hold: true,
              scope: 'SALARY' as const,
              payrollItemId: holdTargetRow.payrollItemId,
              reason: holdReason.trim() || undefined,
            }
          : {
              hold: true,
              scope: holdScope,
              reason: holdReason.trim() || undefined,
            };

      const res = await fetch(
        resolveApiUrl(`/api/wallet/staff/${encodeURIComponent(holdTargetRow.employeeId)}/withdrawal-hold`),
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Could not update withdrawal hold.');
      setNotifyBanner({
        tone: 'success',
        text: json?.message || (isReleasing ? 'Withdrawal hold released.' : 'Withdrawal hold applied.'),
      });
      setHoldTargetRow(null);
      setHoldReason('');
      await load();
    } catch (err) {
      setNotifyBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not update withdrawal hold.',
      });
    } finally {
      setHoldSubmitting(false);
    }
  };

  const activeViewMeta = VIEW_OPTIONS.find((v) => v.key === viewKey) || VIEW_OPTIONS[0];
  const isSalaryView = viewKey === 'SALARY';

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ scope, period: periodKey, view: viewKey });
    if (periodKey === 'CUSTOM') {
      params.set('from', fromDate);
      params.set('to', toDate);
    }
    if (viewKey === 'SALARY' && payrollPeriodId) {
      params.set('payrollPeriodId', payrollPeriodId);
    }
    try {
      const res = await fetch(resolveApiUrl(`/api/finance/report-studio?${params.toString()}`), {
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Could not load Report Studio.');
      if (!signal?.aborted) setData(json);
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : 'Could not load Report Studio.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [scope, periodKey, viewKey, fromDate, toDate, payrollPeriodId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const filteredRows = useMemo(() => {
    if (!data?.rows) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.rows;
    return data.rows.filter((r) => r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q));
  }, [data, search]);

  const allSalaryRows = useMemo(() => data?.salaryRows || [], [data?.salaryRows]);

  const filteredSalaryRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSalaryRows.filter((r) => {
      if (salaryStatusFilter === 'NOT_WITHDRAWN' && r.withdrawalStatus !== 'NOT_WITHDRAWN') return false;
      if (
        salaryStatusFilter === 'PARTIAL_TRANSIT' &&
        !['PARTIALLY_WITHDRAWN', 'IN_TRANSIT', 'DIRECT_PENDING'].includes(r.withdrawalStatus)
      ) {
        return false;
      }
      if (
        salaryStatusFilter === 'WITHDRAWN' &&
        !['WITHDRAWN', 'DIRECT_SETTLED', 'PAID_LEGACY'].includes(r.withdrawalStatus)
      ) {
        return false;
      }
      if (salaryStatusFilter === 'OFFLINE' && !r.isOfflineStaff) return false;
      if (!q) return true;
      return (
        r.employeeName.toLowerCase().includes(q) ||
        r.employeeNumber.toLowerCase().includes(q) ||
        r.subsidiaryName.toLowerCase().includes(q) ||
        r.subsidiaryCode.toLowerCase().includes(q) ||
        r.periodLabel.toLowerCase().includes(q)
      );
    });
  }, [allSalaryRows, salaryStatusFilter, search]);

  const notifiableNowRows = useMemo(
    () => allSalaryRows.filter((r) => r.canNotify && !r.notifyCooldownActive),
    [allSalaryRows]
  );

  async function sendSalaryReminders(payrollItemIds: string[], isBulk: boolean) {
    if (!payrollItemIds.length) return;
    setNotifyBanner(null);
    if (isBulk) {
      setBulkNotifying(true);
    } else {
      setNotifyingIds((prev) => ({ ...prev, [payrollItemIds[0]]: true }));
    }
    try {
      const res = await fetch(resolveApiUrl('/api/finance/report-studio/salary-notify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ payrollItemIds, scope }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.message || json?.error || 'Could not send salary withdrawal reminder.');
      }
      const parts: string[] = [];
      if (json.notifiedCount > 0) {
        parts.push(`Sent email & in-app reminder to ${json.notifiedCount} staff member${json.notifiedCount === 1 ? '' : 's'}`);
      }
      if (json.skippedAlreadyWithdrawn > 0) {
        parts.push(`${json.skippedAlreadyWithdrawn} already withdrew`);
      }
      if (json.skippedCooldown > 0) {
        parts.push(`${json.skippedCooldown} on ${json.cooldownMinutes || 30}m cooldown`);
      }
      if (json.failedCount > 0) {
        parts.push(`${json.failedCount} failed`);
      }
      setNotifyBanner({
        tone: json.notifiedCount > 0 ? 'success' : json.failedCount > 0 ? 'error' : 'info',
        text: parts.length ? `${parts.join(' · ')}.` : 'No eligible unwithdrawn staff needed a reminder.',
      });
      setConfirmBulkOpen(false);
      await load();
    } catch (err) {
      setNotifyBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not send salary withdrawal reminder.',
      });
    } finally {
      if (isBulk) {
        setBulkNotifying(false);
      } else {
        setNotifyingIds((prev) => {
          const next = { ...prev };
          delete next[payrollItemIds[0]];
          return next;
        });
      }
    }
  }

  function exportCsv() {
    if (!data) return;
    let header: string[];
    let lines: string[][];
    if (isSalaryView) {
      header = [
        'Staff Name',
        'Staff ID',
        'Email',
        'Subsidiary',
        'Code',
        'Payroll Period',
        'Payout Channel',
        'Net Salary (NGN)',
        'Withdrawn to Bank (NGN)',
        'In Transit (NGN)',
        'Remaining in Wallet (NGN)',
        'Charges (NGN)',
        'Withdrawal Status',
        'Withdrawn At',
        'Last Notified At',
      ];
      lines = filteredSalaryRows.map((r) => [
        r.employeeName,
        r.employeeNumber,
        r.workEmail || '',
        r.subsidiaryName,
        r.subsidiaryCode,
        r.periodLabel,
        r.isOfflineStaff ? 'Offline Direct Bank' : 'BEMS Staff Wallet',
        (Number(r.netMinor) / 100).toFixed(2),
        (Number(r.withdrawnMinor) / 100).toFixed(2),
        (Number(r.inTransitMinor) / 100).toFixed(2),
        (Number(r.unwithdrawnMinor) / 100).toFixed(2),
        (Number(r.chargesMinor) / 100).toFixed(2),
        SALARY_STATUS_BADGE[r.withdrawalStatus]?.label.replace(/^[^A-Za-z]+/, '') || r.withdrawalStatus,
        r.withdrawnAt ? new Date(r.withdrawnAt).toISOString() : '',
        r.lastNotifiedAt ? new Date(r.lastNotifiedAt).toISOString() : '',
      ]);
    } else {
      header = [
        'Entity Name',
        'Code',
        'Paid TXs',
        'Total TXs',
        'Approved Gross (NGN)',
        'Charges (NGN)',
        'Net Disbursable (NGN)',
        'Settled (NGN)',
        'Pending Unpaid (NGN)',
        'In Staff Wallet (NGN)',
        'Awaiting Release (NGN)',
        'Total Requested (NGN)',
        'Settlement %',
      ];
      lines = filteredRows.map((r) => [
        r.name,
        r.code,
        String(r.settledTxCount),
        String(r.totalTxCount),
        (Number(r.approvedGrossMinor) / 100).toFixed(2),
        (Number(r.chargesMinor) / 100).toFixed(2),
        (Number(r.netDisbursableMinor) / 100).toFixed(2),
        (Number(r.settledMinor) / 100).toFixed(2),
        (Number(r.pendingMinor) / 100).toFixed(2),
        (Number(r.walletCreditedMinor || '0') / 100).toFixed(2),
        (Number(r.awaitingReleaseMinor || '0') / 100).toFixed(2),
        (Number(r.totalRequestedMinor) / 100).toFixed(2),
        `${r.settlementPct}%`,
      ]);
    }
    const csv = [header, ...lines]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.statementRef}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* HEADER + CONTROLS */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.14em', color: '#ea580c', textTransform: 'uppercase' }}>
            EXECUTIVE INTELLIGENCE & REPORTING · REPORT STUDIO
          </div>
          <h1 style={{ margin: '4px 0 2px', fontSize: 24, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em' }}>
            Entity Expenditure & Settlement Statement
          </h1>
          <p style={{ margin: 0, fontSize: 12.5, color: '#64748b' }}>
            Live multi-subsidiary disbursement, transfer fee, settlement, and pending exposure ledger.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          {isSalaryView && (data?.availablePayrollPeriods?.length ?? 0) > 0 && (
            <select
              aria-label="Payroll month"
              value={payrollPeriodId || data?.selectedPayrollPeriodId || 'ALL'}
              onChange={(e) => setPayrollPeriodId(e.target.value)}
              style={{
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <option value="ALL">All Salary Runs in Range</option>
              {data!.availablePayrollPeriods!.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Reporting period"
            value={periodKey}
            onChange={(e) => {
              setPeriodKey(e.target.value);
              if (isSalaryView) setPayrollPeriodId('');
            }}
            style={{
              padding: '7px 10px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            {PERIOD_OPTIONS.map((p) => (
              <option key={p.key} value={p.key}>{p.label}</option>
            ))}
          </select>

          {periodKey === 'CUSTOM' && (
            <>
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12 }}
              />
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12 }}
              />
            </>
          )}

          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            style={{
              padding: '7px 11px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#334155',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={exportCsv}
            disabled={!data || (isSalaryView ? !filteredSalaryRows.length : !filteredRows.length)}
            style={{
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid #ea580c',
              background: '#fff7ed',
              color: '#c2410c',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            style={{
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid #ea580c',
              background: 'linear-gradient(135deg, #ea580c, #f97316)',
              color: '#ffffff',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Printer size={13} />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {/* DIMENSION SWITCHER */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {VIEW_OPTIONS.map((opt) => {
          const active = opt.key === viewKey;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setViewKey(opt.key)}
              style={{
                padding: '7px 13px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                border: active ? '1px solid #ea580c' : '1px solid #cbd5e1',
                background: active ? 'linear-gradient(135deg, #ea580c, #f97316)' : '#ffffff',
                color: active ? '#ffffff' : '#334155',
                boxShadow: active ? '0 2px 8px rgba(234, 88, 12, 0.2)' : 'none',
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* 4 KPI CARDS */}
      {isSalaryView ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          <div
            style={{
              background: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
              borderRadius: 12,
              padding: '14px 16px',
              color: '#ffffff',
              boxShadow: '0 4px 14px rgba(234, 88, 12, 0.22)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', opacity: 0.9 }}>NET SALARY RELEASED</span>
              <Wallet size={14} />
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
              {data?.salarySummary ? fmtNaira(data.salarySummary.creditedMinor) : '—'}
            </div>
            <div style={{ fontSize: 11, opacity: 0.92, marginTop: 2 }}>
              {data?.salarySummary
                ? `${data.salarySummary.withdrawnStaffCount} / ${data.salarySummary.totalStaffCount} staff fully withdrawn`
                : 'Loading salary ledger…'}
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b' }}>WITHDRAWN TO BANK</span>
              <CheckCircle2 size={14} color="#059669" />
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#059669', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
              {data?.salarySummary ? fmtNaira(data.salarySummary.withdrawnMinor) : '—'}
            </div>
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
              {data?.salarySummary
                ? `${data.salarySummary.withdrawalPct}% withdrawn · Company fees: ${fmtNaira(data.salarySummary.chargesMinor)}`
                : '—'}
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b' }}>UNWITHDRAWN IN WALLETS</span>
              <Clock size={14} color="#d97706" />
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#d97706', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
              {data?.salarySummary ? fmtNaira(data.salarySummary.unwithdrawnMinor) : '—'}
            </div>
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
              {data?.salarySummary ? (
                <>
                  <strong style={{ color: '#b45309' }}>
                    {data.salarySummary.notWithdrawnStaffCount + data.salarySummary.partialStaffCount} staff pending
                  </strong>
                  {' · '}In Transit: <strong style={{ color: '#0284c7' }}>{fmtNaira(data.salarySummary.inTransitMinor)}</strong>
                </>
              ) : '—'}
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b' }}>REMINDER &amp; OFFLINE COVERAGE</span>
              <Bell size={14} color="#ea580c" />
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
              {data?.salarySummary ? `${notifiableNowRows.length} Ready to Notify` : '—'}
            </div>
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
              {data?.salarySummary
                ? `${data.salarySummary.notifiedCount} reminded · ${data.salarySummary.offlineDirectCount} offline direct${data.salarySummary.offlineFailedCount > 0 ? ` (${data.salarySummary.offlineFailedCount} failed)` : ''}`
                : '—'}
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          <div
            style={{
              background: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
              borderRadius: 12,
              padding: '14px 16px',
              color: '#ffffff',
              boxShadow: '0 4px 14px rgba(234, 88, 12, 0.22)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', opacity: 0.9 }}>APPROVED OUTFLOW (GROSS)</span>
              <Wallet size={14} />
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
              {data ? fmtNaira(data.kpis.approvedGrossMinor) : '—'}
            </div>
            <div style={{ fontSize: 11, opacity: 0.9, marginTop: 2 }}>
              {data ? `${data.kpis.settledTxCount} / ${data.kpis.totalTxCount} transactions settled` : 'Loading statement…'}
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b' }}>NET SETTLED TO RECIPIENTS</span>
              <CheckCircle2 size={14} color="#059669" />
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#059669', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
              {data ? fmtNaira(data.kpis.netSettledMinor) : '—'}
            </div>
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
              {data ? `${data.kpis.settlementPct}% settlement completion` : '—'}
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b' }}>PENDING (UNPAID EXPOSURE)</span>
              <Clock size={14} color="#d97706" />
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#d97706', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
              {data ? fmtNaira(data.kpis.pendingMinor) : '—'}
            </div>
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
              {data ? (
                <>
                  <span style={{ color: '#0284c7', fontWeight: 700 }}>In Wallet: {fmtNaira(data.kpis.walletCreditedMinor || '0')}</span>
                  {' · '}
                  <span style={{ color: '#b45309', fontWeight: 700 }}>Awaiting Release: {fmtNaira(data.kpis.awaitingReleaseMinor || '0')}</span>
                  {' · '}Charges: {fmtNaira(data.kpis.chargesMinor)}
                </>
              ) : '—'}
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b' }}>ACCOUNTABILITY CLOSURE</span>
              <ShieldCheck size={14} color="#0f172a" />
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
              {data ? `${data.kpis.accountabilityRatePct}%` : '—'}
            </div>
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
              {data ? `${data.kpis.accountabilityClosedCount} / ${data.kpis.accountabilityTotalCount} approved cases closed` : '—'}
            </div>
          </div>
        </div>
      )}

      {notifyBanner && (
        <div
          style={{
            background: notifyBanner.tone === 'success' ? '#ecfdf5' : notifyBanner.tone === 'error' ? '#fef2f2' : '#eff6ff',
            border: `1px solid ${notifyBanner.tone === 'success' ? '#a7f3d0' : notifyBanner.tone === 'error' ? '#fecaca' : '#bfdbfe'}`,
            color: notifyBanner.tone === 'success' ? '#047857' : notifyBanner.tone === 'error' ? '#b91c1c' : '#1d4ed8',
            borderRadius: 10,
            padding: '10px 14px',
            fontSize: 12.5,
            fontWeight: 700,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span>{notifyBanner.text}</span>
          <button
            type="button"
            onClick={() => setNotifyBanner(null)}
            style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'inherit', padding: 2 }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: 10, padding: '12px 14px', fontSize: 13 }}>
          {error}
        </div>
      )}

      {/* STATEMENT TABLE CARD */}
      <section style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            background: '#ffffff',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0f172a' }}>
              {activeViewMeta.title}
            </h2>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 3, fontFamily: 'var(--font-mono-tech, monospace)' }}>
              Reference: {data?.statementRef || 'BEMS-REP-PENDING'} &bull; Period: {data ? `${data.period.from} – ${data.period.to}` : '—'}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {isSalaryView && (
              <>
                {(() => {
                  const activePeriodMeta = (data?.availablePayrollPeriods || []).find(
                    (p) => p.id === (data?.selectedPayrollPeriodId || payrollPeriodId)
                  ) || data?.availablePayrollPeriods?.[0];
                  const supplementalHref = activePeriodMeta
                    ? `/payroll?year=${activePeriodMeta.year}&month=${activePeriodMeta.month}&openSupplemental=1`
                    : '/payroll?openSupplemental=1';
                  return (
                    <Link
                      href={supplementalHref}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 7,
                        border: '1px solid #0d9488',
                        background: '#f0fdfa',
                        color: '#0f766e',
                        fontSize: 11.5,
                        fontWeight: 700,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <UserPlus size={12} />
                      <span>Add Missed Staff (Payroll)</span>
                    </Link>
                  );
                })()}
                <button
                  type="button"
                  disabled={bulkNotifying || notifiableNowRows.length === 0}
                  onClick={() => setConfirmBulkOpen(true)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 7,
                    border: '1px solid #ea580c',
                    background: notifiableNowRows.length > 0 ? '#ea580c' : '#f1f5f9',
                    color: notifiableNowRows.length > 0 ? '#ffffff' : '#94a3b8',
                    borderColor: notifiableNowRows.length > 0 ? '#ea580c' : '#cbd5e1',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: bulkNotifying || notifiableNowRows.length === 0 ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Send size={12} />
                  <span>
                    {bulkNotifying
                      ? 'Sending Reminders…'
                      : `Notify All Unwithdrawn (${notifiableNowRows.length})`}
                  </span>
                </button>
              </>
            )}
            <div style={{ position: 'relative' }}>
              <Search size={13} color="#94a3b8" style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="search"
                placeholder={isSalaryView ? 'Filter staff, ID, or entity...' : 'Filter entity or code...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  padding: '6px 10px 6px 28px',
                  borderRadius: 7,
                  border: '1px solid #cbd5e1',
                  fontSize: 12,
                  color: '#0f172a',
                  background: '#f8fafc',
                  width: 200,
                }}
              />
            </div>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                background: '#f1f5f9',
                border: '1px solid #e2e8f0',
                fontSize: 11,
                fontWeight: 700,
                color: '#334155',
                whiteSpace: 'nowrap',
              }}
            >
              {isSalaryView ? filteredSalaryRows.length : filteredRows.length} Records
            </span>
          </div>
        </div>

        {isSalaryView && (
          <div
            style={{
              padding: '10px 18px',
              borderBottom: '1px solid #e2e8f0',
              background: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {([
                { key: 'ALL', label: `All Staff (${allSalaryRows.length})` },
                {
                  key: 'NOT_WITHDRAWN',
                  label: `Not Withdrawn (${allSalaryRows.filter((r) => r.withdrawalStatus === 'NOT_WITHDRAWN').length})`,
                },
                {
                  key: 'PARTIAL_TRANSIT',
                  label: `Partial / In Transit (${allSalaryRows.filter((r) => ['PARTIALLY_WITHDRAWN', 'IN_TRANSIT', 'DIRECT_PENDING'].includes(r.withdrawalStatus)).length})`,
                },
                {
                  key: 'WITHDRAWN',
                  label: `Withdrawn (${allSalaryRows.filter((r) => ['WITHDRAWN', 'DIRECT_SETTLED', 'PAID_LEGACY'].includes(r.withdrawalStatus)).length})`,
                },
                {
                  key: 'OFFLINE',
                  label: `Offline Direct (${allSalaryRows.filter((r) => r.isOfflineStaff).length})`,
                },
              ] as const).map((pill) => {
                const active = salaryStatusFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setSalaryStatusFilter(pill.key)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 7,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: active ? '1px solid #ea580c' : '1px solid #cbd5e1',
                      background: active ? '#fff7ed' : '#ffffff',
                      color: active ? '#c2410c' : '#475569',
                    }}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
            <div style={{ fontSize: 11, color: '#64748b' }}>
              Click any row to inspect Monnify bank withdrawal proof &amp; timestamps
            </div>
          </div>
        )}

        <div style={{ overflowX: 'auto' }}>
          {isSalaryView ? (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '10px 14px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>STAFF MEMBER</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>SUBSIDIARY</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>PERIOD</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>NET SALARY</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>WITHDRAWN TO BANK</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>IN WALLET (REMAINING)</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>CHARGES</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>STATUS</th>
                  <th style={{ padding: '10px 14px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {loading && !data?.salaryRows ? (
                  <tr>
                    <td colSpan={9} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>
                      Loading staff salary withdrawal ledger…
                    </td>
                  </tr>
                ) : filteredSalaryRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>
                      No staff salary records match this period or filter.
                    </td>
                  </tr>
                ) : (
                  filteredSalaryRows.map((row) => {
                    const badge = SALARY_STATUS_BADGE[row.withdrawalStatus];
                    const isSending = Boolean(notifyingIds[row.payrollItemId]);
                    const hasRemaining = BigInt(row.unwithdrawnMinor || '0') > BigInt(0);
                    const hasInTransit = BigInt(row.inTransitMinor || '0') > BigInt(0);
                    return (
                      <tr
                        key={row.payrollItemId}
                        onClick={() => setSelectedSalaryRow(row)}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          cursor: 'pointer',
                          transition: 'background 0.12s',
                        }}
                        className="hover:bg-orange-50/40"
                        title={`Inspect withdrawal details for ${row.employeeName}`}
                      >
                        <td style={{ padding: '11px 14px' }}>
                          <div style={{ fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span>{row.employeeName}</span>
                            {row.isOfflineStaff && (
                              <span style={{ fontSize: 9.5, fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }}>
                                Offline
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 10.5, color: '#64748b', fontFamily: 'var(--font-mono-tech, monospace)' }}>
                            {row.employeeNumber}
                          </div>
                        </td>
                        <td style={{ padding: '11px 12px' }}>
                          <div style={{ fontWeight: 600, color: '#0f172a', fontSize: 12 }}>{row.subsidiaryName}</div>
                          <div style={{ fontSize: 10.5, color: '#64748b', fontFamily: 'var(--font-mono-tech, monospace)' }}>{row.subsidiaryCode}</div>
                        </td>
                        <td style={{ padding: '11px 12px', color: '#334155', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {row.periodLabel}
                        </td>
                        <td style={{ padding: '11px 12px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#0f172a', whiteSpace: 'nowrap' }}>
                          {fmtNaira(row.netMinor)}
                        </td>
                        <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 700, color: BigInt(row.withdrawnMinor || '0') > BigInt(0) ? '#059669' : '#94a3b8' }}>
                            {fmtNaira(row.withdrawnMinor)}
                          </div>
                          {row.withdrawnAt && (
                            <div style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>
                              {fmtDateTimeShort(row.withdrawnAt)}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 700, color: hasRemaining ? '#d97706' : '#64748b' }}>
                            {fmtNaira(row.unwithdrawnMinor)}
                          </div>
                          {hasInTransit && (
                            <div style={{ fontSize: 10, color: '#0284c7', fontWeight: 700, marginTop: 2 }}>
                              In Transit: {fmtNaira(row.inTransitMinor)}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#64748b', whiteSpace: 'nowrap' }}>
                          {fmtNaira(row.chargesMinor)}
                        </td>
                        <td style={{ padding: '11px 12px', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              padding: '3px 8px',
                              borderRadius: 6,
                              fontSize: 10.5,
                              fontWeight: 800,
                              background: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`,
                              display: 'inline-block',
                            }}
                          >
                            {row.withdrawalStatus === 'PARTIALLY_WITHDRAWN'
                              ? `◐ Partial (${row.settlementPct}%)`
                              : badge.label}
                          </span>
                          {row.isWithdrawalFrozen && (
                            <div
                              title={row.withdrawalHoldReason || 'Withdrawal is currently on hold'}
                              style={{
                                marginTop: 4,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                padding: '2px 7px',
                                borderRadius: 5,
                                fontSize: 9.5,
                                fontWeight: 800,
                                background: '#fef2f2',
                                color: '#b91c1c',
                                border: '1px solid #fecaca',
                              }}
                            >
                              <Lock size={10} />
                              <span>Withdrawal Held</span>
                            </div>
                          )}
                          {row.lastNotifiedAt && row.canNotify && (
                            <div style={{ fontSize: 9.5, color: '#64748b', marginTop: 3 }}>
                              Notified {fmtDateTimeShort(row.lastNotifiedAt)}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '11px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {row.canNotify && (
                              row.notifyCooldownActive ? (
                                <span
                                  title={`Reminder sent ${fmtDateTimeShort(row.lastNotifiedAt)} (30m cooldown active)`}
                                  style={{
                                    padding: '4px 9px',
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1',
                                    background: '#f8fafc',
                                    color: '#64748b',
                                    fontSize: 10.5,
                                    fontWeight: 700,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                  }}
                                >
                                  <CheckCircle2 size={11} color="#059669" />
                                  <span>Notified</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isSending || bulkNotifying}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void sendSalaryReminders([row.payrollItemId], false);
                                  }}
                                  style={{
                                    padding: '4px 10px',
                                    borderRadius: 6,
                                    border: '1px solid #ea580c',
                                    background: '#ea580c',
                                    color: '#ffffff',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    cursor: isSending || bulkNotifying ? 'wait' : 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    opacity: isSending || bulkNotifying ? 0.65 : 1,
                                  }}
                                >
                                  <Bell size={11} />
                                  <span>{isSending ? 'Notifying…' : 'Notify'}</span>
                                </button>
                              )
                            )}
                            {data?.canManageWithdrawalHolds &&
                              !row.isOfflineStaff &&
                              (row.isWithdrawalFrozen || BigInt(row.unwithdrawnMinor || '0') > BigInt(0)) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setHoldTargetRow(row);
                                    setHoldScope('MONTH_ONLY');
                                    setHoldReason(row.withdrawalHoldReason || '');
                                  }}
                                  style={{
                                    padding: '4px 9px',
                                    borderRadius: 6,
                                    border: row.isWithdrawalFrozen ? '1px solid #a7f3d0' : '1px solid #fecaca',
                                    background: row.isWithdrawalFrozen ? '#ecfdf5' : '#fef2f2',
                                    color: row.isWithdrawalFrozen ? '#047857' : '#b91c1c',
                                    fontSize: 10.5,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                  }}
                                  title={
                                    row.isWithdrawalFrozen
                                      ? `Release withdrawal hold for ${row.employeeName}`
                                      : `Stop ${row.employeeName} from withdrawing this salary`
                                  }
                                >
                                  {row.isWithdrawalFrozen ? <Unlock size={11} /> : <Lock size={11} />}
                                  <span>{row.isWithdrawalFrozen ? 'Release Hold' : 'Hold'}</span>
                                </button>
                              )}
                            {row.withdrawalStatus === 'DIRECT_FAILED' && (
                              <Link
                                href={`/payroll?year=${row.paydayYear}&month=${row.paydayMonth}&batchId=${encodeURIComponent(row.batchId)}`}
                                onClick={(e) => e.stopPropagation()}
                                style={{
                                  padding: '4px 9px',
                                  borderRadius: 6,
                                  border: '1px solid #fecaca',
                                  background: '#fef2f2',
                                  color: '#b91c1c',
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  textDecoration: 'none',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <AlertTriangle size={11} />
                                <span>Retry on Payroll</span>
                              </Link>
                            )}
                            {row.withdrawalStatus === 'AWAITING_RELEASE' && (
                              <Link
                                href={`/payroll?year=${row.paydayYear}&month=${row.paydayMonth}&batchId=${encodeURIComponent(row.batchId)}`}
                                onClick={(e) => e.stopPropagation()}
                                style={{
                                  padding: '4px 9px',
                                  borderRadius: 6,
                                  border: '1px solid #99f6e4',
                                  background: '#f0fdfa',
                                  color: '#0f766e',
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  textDecoration: 'none',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <ArrowRight size={11} />
                                <span>Release on Payroll</span>
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedSalaryRow(row);
                              }}
                              style={{
                                padding: '4px 8px',
                                borderRadius: 6,
                                border: '1px solid #fed7aa',
                                background: '#fff7ed',
                                color: '#ea580c',
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                              title="Inspect withdrawal transactions"
                            >
                              <Eye size={12} />
                              <span>Inspect</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {data?.salarySummary && filteredSalaryRows.length > 0 && (
                <tfoot>
                  <tr style={{ background: '#f8fafc', borderTop: '2px solid #cbd5e1', fontWeight: 800, color: '#0f172a' }}>
                    <td style={{ padding: '11px 14px' }}>CONSOLIDATED SALARY TOTAL</td>
                    <td style={{ padding: '11px 12px', fontSize: 11, color: '#64748b' }}>
                      {filteredSalaryRows.length} Staff
                    </td>
                    <td style={{ padding: '11px 12px' }} />
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {fmtNaira(filteredSalaryRows.reduce((s, r) => s + BigInt(r.netMinor || '0'), BigInt(0)))}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#059669' }}>
                      {fmtNaira(filteredSalaryRows.reduce((s, r) => s + BigInt(r.withdrawnMinor || '0'), BigInt(0)))}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#d97706' }}>
                      {fmtNaira(filteredSalaryRows.reduce((s, r) => s + BigInt(r.unwithdrawnMinor || '0'), BigInt(0)))}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#64748b' }}>
                      {fmtNaira(filteredSalaryRows.reduce((s, r) => s + BigInt(r.chargesMinor || '0'), BigInt(0)))}
                    </td>
                    <td style={{ padding: '11px 12px', fontSize: 11, color: '#047857' }}>
                      {data.salarySummary.withdrawalPct}% Withdrawn
                    </td>
                    <td style={{ padding: '11px 14px' }} />
                  </tr>
                </tfoot>
              )}
            </table>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '10px 14px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>{activeViewMeta.colLabel}</th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>{activeViewMeta.codeLabel}</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>PAID / TOTAL TXS</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>APPROVED (GROSS)</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>CHARGES</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>NET DISBURSABLE</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>SETTLED TO BANK</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>PENDING (UNPAID)</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>TOTAL REQUESTED</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>SETTL. %</th>
                <th style={{ padding: '10px 14px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b', textTransform: 'uppercase' }}>DEEP DIVE</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr>
                  <td colSpan={11} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>
                    Loading multi-subsidiary settlement statement…
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>
                    No subsidiary records match this filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.organizationId}
                    onClick={() => {
                      setDrillFilter('ALL');
                      setDrillSearch('');
                      setSelectedDrillRow(row);
                    }}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      cursor: 'pointer',
                      transition: 'background 0.12s',
                    }}
                    className="hover:bg-orange-50/40"
                    title={`Click to inspect deeper breakdown for ${row.name}`}
                  >
                    <td style={{ padding: '11px 14px', fontWeight: 600, color: '#0f172a' }}>
                      <div>{row.name}</div>
                      {row.subtitle && (
                        <div style={{ fontSize: 10.5, color: '#64748b', fontWeight: 500 }}>{row.subtitle}</div>
                      )}
                    </td>
                    <td style={{ padding: '11px 12px', fontFamily: 'var(--font-mono-tech, monospace)', fontSize: 11.5, color: '#475569' }}>{row.code}</td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#334155' }}>
                      {row.settledTxCount} / {row.totalTxCount}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#0f172a' }}>
                      {fmtNaira(row.approvedGrossMinor)}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#64748b' }}>
                      {fmtNaira(row.chargesMinor)}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: '#0f172a' }}>
                      {fmtNaira(row.netDisbursableMinor)}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#059669' }}>
                      {fmtNaira(row.settledMinor)}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: BigInt(row.pendingMinor) > BigInt(0) ? '#d97706' : '#64748b' }}>
                      <div>{fmtNaira(row.pendingMinor)}</div>
                      {BigInt(row.pendingMinor) > BigInt(0) && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4, flexWrap: 'wrap', marginTop: 3 }}>
                          {BigInt(row.walletCreditedMinor || '0') > BigInt(0) && (
                            <span style={{ fontSize: 9.5, fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd' }}>
                              In Staff Wallet
                            </span>
                          )}
                          {BigInt(row.awaitingReleaseMinor || '0') > BigInt(0) && (
                            <span style={{ fontSize: 9.5, fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }}>
                              Awaiting Release
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: '#0f172a' }}>
                      {fmtNaira(row.totalRequestedMinor)}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 5,
                          fontSize: 11,
                          background: row.settlementPct >= 95 ? '#ecfdf5' : row.settlementPct >= 50 ? '#fffbeb' : '#f8fafc',
                          color: row.settlementPct >= 95 ? '#047857' : row.settlementPct >= 50 ? '#b45309' : '#475569',
                          border: `1px solid ${row.settlementPct >= 95 ? '#a7f3d0' : row.settlementPct >= 50 ? '#fde68a' : '#e2e8f0'}`,
                        }}
                      >
                        {row.settlementPct}%
                      </span>
                    </td>
                    <td style={{ padding: '11px 14px', textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDrillFilter('ALL');
                          setDrillSearch('');
                          setSelectedDrillRow(row);
                        }}
                        style={{
                          padding: '4px 9px',
                          borderRadius: 6,
                          border: '1px solid #fed7aa',
                          background: '#fff7ed',
                          color: '#ea580c',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <Eye size={12} />
                        <span>Inspect ({row.transactions?.length ?? row.totalTxCount})</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {data && filteredRows.length > 0 && (
              <tfoot>
                <tr style={{ background: '#f8fafc', borderTop: '2px solid #cbd5e1', fontWeight: 800, color: '#0f172a' }}>
                  <td style={{ padding: '11px 14px' }}>CONSOLIDATED TOTAL</td>
                  <td style={{ padding: '11px 12px', fontFamily: 'var(--font-mono-tech, monospace)', fontSize: 11, color: '#64748b' }}>ALL</td>
                  <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {data.totals.settledTxCount} / {data.totals.totalTxCount}
                  </td>
                  <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {fmtNaira(data.totals.approvedGrossMinor)}
                  </td>
                  <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#64748b' }}>
                    {fmtNaira(data.totals.chargesMinor)}
                  </td>
                  <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {fmtNaira(data.totals.netDisbursableMinor)}
                  </td>
                  <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#059669' }}>
                    {fmtNaira(data.totals.settledMinor)}
                  </td>
                  <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#d97706' }}>
                    {fmtNaira(data.totals.pendingMinor)}
                  </td>
                  <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {fmtNaira(data.totals.totalRequestedMinor)}
                  </td>
                  <td style={{ padding: '11px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {data.totals.settlementPct}%
                  </td>
                  <td style={{ padding: '11px 14px' }} />
                </tr>
              </tfoot>
            )}
          </table>
          )}
        </div>
      </section>

      {/* BULK NOTIFY CONFIRMATION MODAL (Strictly Light Theme) */}
      {confirmBulkOpen && (
        <div
          onClick={() => !bulkNotifying && setConfirmBulkOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10001,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'grid',
            placeItems: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 460,
              background: '#ffffff',
              borderRadius: 16,
              border: '1px solid #e2e8f0',
              padding: 22,
              boxShadow: '0 24px 60px rgba(15, 23, 42, 0.2)',
              display: 'grid',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 34, height: 34, borderRadius: 10, background: '#fff7ed', border: '1px solid #fed7aa', display: 'grid', placeItems: 'center', color: '#ea580c' }}>
                  <Bell size={16} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                    Notify Unwithdrawn Staff
                  </h3>
                  <div style={{ fontSize: 11.5, color: '#64748b' }}>
                    Branded email + in-app wallet reminder
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={bulkNotifying}
                onClick={() => setConfirmBulkOpen(false)}
                style={{ border: 0, background: 'transparent', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px', fontSize: 12.5, color: '#334155', lineHeight: 1.5 }}>
              Send a withdrawal reminder to <strong style={{ color: '#0f172a' }}>{notifiableNowRows.length} staff member{notifiableNowRows.length === 1 ? '' : 's'}</strong> who still have unwithdrawn salary sitting in their BEMS Wallets?
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 6 }}>
                Live balances are re-checked before dispatch — anyone who just withdrew or was reminded within the last 30 minutes is automatically skipped.
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                disabled={bulkNotifying}
                onClick={() => setConfirmBulkOpen(false)}
                style={{ padding: '8px 13px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkNotifying}
                onClick={() => void sendSalaryReminders(notifiableNowRows.map((r) => r.payrollItemId), true)}
                style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #ea580c', background: '#ea580c', color: '#ffffff', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Send size={13} />
                <span>{bulkNotifying ? 'Sending…' : `Send ${notifiableNowRows.length} Reminder${notifiableNowRows.length === 1 ? '' : 's'}`}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SALARY WITHDRAWAL DETAIL MODAL (Strictly Light Theme) */}
      {selectedSalaryRow && (() => {
        const badge = SALARY_STATUS_BADGE[selectedSalaryRow.withdrawalStatus];
        const isSending = Boolean(notifyingIds[selectedSalaryRow.payrollItemId]);
        return (
          <div
            onClick={() => setSelectedSalaryRow(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10000,
              background: 'rgba(15, 23, 42, 0.55)',
              backdropFilter: 'blur(6px)',
              display: 'grid',
              placeItems: 'center',
              padding: 20,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: '#ffffff',
                borderRadius: 18,
                border: '1px solid #e2e8f0',
                width: 'min(760px, 96vw)',
                maxHeight: '88vh',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                boxShadow: '0 28px 65px rgba(15, 23, 42, 0.25)',
              }}
            >
              <div style={{ padding: '16px 22px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 8px', borderRadius: 6, background: badge.bg, color: badge.color, border: `1px solid ${badge.border}` }}>
                      {badge.label}
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#475569', fontFamily: 'var(--font-mono-tech, monospace)' }}>
                      {selectedSalaryRow.employeeNumber}
                    </span>
                    <span style={{ fontSize: 11, color: '#64748b' }}>· {selectedSalaryRow.periodLabel}</span>
                  </div>
                  <h3 style={{ margin: '5px 0 2px', fontSize: 18, fontWeight: 800, color: '#0f172a' }}>
                    {selectedSalaryRow.employeeName}
                  </h3>
                  <div style={{ fontSize: 11.5, color: '#64748b' }}>
                    {selectedSalaryRow.subsidiaryName} {selectedSalaryRow.workEmail && !selectedSalaryRow.isOfflineStaff ? `· ${selectedSalaryRow.workEmail}` : '· Offline Direct-to-Bank'}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {selectedSalaryRow.canNotify && !selectedSalaryRow.notifyCooldownActive && (
                    <button
                      type="button"
                      disabled={isSending}
                      onClick={() => void sendSalaryReminders([selectedSalaryRow.payrollItemId], false)}
                      style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #ea580c', background: '#ea580c', color: '#ffffff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      <Bell size={12} />
                      <span>{isSending ? 'Sending…' : 'Send Withdrawal Reminder'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedSalaryRow(null)}
                    style={{ width: 34, height: 34, borderRadius: 9, border: '1px solid #e2e8f0', background: '#f8fafc', color: '#475569', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'grid', gap: 16 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: '#64748b' }}>NET SALARY</div>
                    <div style={{ fontSize: 17, fontWeight: 900, color: '#0f172a', marginTop: 4 }}>{fmtNaira(selectedSalaryRow.netMinor)}</div>
                    <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>
                      {selectedSalaryRow.creditedAt ? `Credited ${fmtDateTimeShort(selectedSalaryRow.creditedAt)}` : 'Pending credit'}
                    </div>
                  </div>
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: '#047857' }}>WITHDRAWN</div>
                    <div style={{ fontSize: 17, fontWeight: 900, color: '#059669', marginTop: 4 }}>{fmtNaira(selectedSalaryRow.withdrawnMinor)}</div>
                    <div style={{ fontSize: 10.5, color: '#065f46', marginTop: 2 }}>
                      {selectedSalaryRow.withdrawnAt ? fmtDateTimeShort(selectedSalaryRow.withdrawnAt) : 'Not yet withdrawn'}
                    </div>
                  </div>
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: '#fffbeb', border: '1px solid #fde68a' }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: '#b45309' }}>IN WALLET</div>
                    <div style={{ fontSize: 17, fontWeight: 900, color: '#d97706', marginTop: 4 }}>{fmtNaira(selectedSalaryRow.unwithdrawnMinor)}</div>
                    <div style={{ fontSize: 10.5, color: '#92400e', marginTop: 2 }}>
                      In Transit: {fmtNaira(selectedSalaryRow.inTransitMinor)}
                    </div>
                  </div>
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: '#64748b' }}>COMPANY FEES</div>
                    <div style={{ fontSize: 17, fontWeight: 900, color: '#334155', marginTop: 4 }}>{fmtNaira(selectedSalaryRow.chargesMinor)}</div>
                    <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>
                      {selectedSalaryRow.lastNotifiedAt ? `Last reminded ${fmtDateTimeShort(selectedSalaryRow.lastNotifiedAt)}` : 'No reminder sent yet'}
                    </div>
                  </div>
                </div>

                {selectedSalaryRow.approvedByName && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                      padding: '9px 12px',
                      borderRadius: 9,
                      background: '#fff7ed',
                      border: '1px solid #fed7aa',
                      fontSize: 11.5,
                      color: '#9a3412',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ShieldCheck size={14} color="#ea580c" />
                      <span>
                        Authorized &amp; Released by:{' '}
                        <strong style={{ color: '#0f172a' }}>{selectedSalaryRow.approvedByName}</strong>
                        {selectedSalaryRow.approvedByRole ? ` (${selectedSalaryRow.approvedByRole})` : ''}
                      </span>
                    </div>
                    {selectedSalaryRow.approvedAt && (
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: '#c2410c' }}>
                        {fmtDateTimeShort(selectedSalaryRow.approvedAt)}
                      </span>
                    )}
                  </div>
                )}

                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#475569', letterSpacing: '0.06em', marginBottom: 8 }}>
                    BANK WITHDRAWAL &amp; MONNIFY SETTLEMENT TRAIL ({selectedSalaryRow.transfers.length})
                  </div>
                  {selectedSalaryRow.transfers.length === 0 ? (
                    <div style={{ padding: '18px 16px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 12, color: '#64748b', textAlign: 'center' }}>
                      {selectedSalaryRow.withdrawalStatus === 'PAID_LEGACY'
                        ? 'Settled under legacy payroll disbursement before internal wallet rollout.'
                        : 'No bank withdrawal has been initiated for this salary yet.'}
                    </div>
                  ) : (
                    <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                            <th style={{ padding: '8px 10px', textAlign: 'left', fontSize: 10, fontWeight: 800, color: '#64748b' }}>REFERENCE</th>
                            <th style={{ padding: '8px 10px', textAlign: 'left', fontSize: 10, fontWeight: 800, color: '#64748b' }}>DESTINATION BANK</th>
                            <th style={{ padding: '8px 10px', textAlign: 'left', fontSize: 10, fontWeight: 800, color: '#64748b' }}>STATUS</th>
                            <th style={{ padding: '8px 10px', textAlign: 'right', fontSize: 10, fontWeight: 800, color: '#64748b' }}>AMOUNT</th>
                            <th style={{ padding: '8px 10px', textAlign: 'right', fontSize: 10, fontWeight: 800, color: '#64748b' }}>FEE</th>
                            <th style={{ padding: '8px 10px', textAlign: 'right', fontSize: 10, fontWeight: 800, color: '#64748b' }}>TIMESTAMP</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedSalaryRow.transfers.map((t) => (
                            <tr key={t.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '9px 10px', fontFamily: 'var(--font-mono-tech, monospace)', fontSize: 11, fontWeight: 700, color: '#1d4ed8' }}>
                                {t.reference}
                                {t.lastError && <div style={{ color: '#b91c1c', fontSize: 10, fontFamily: 'inherit', marginTop: 2 }}>{t.lastError}</div>}
                              </td>
                              <td style={{ padding: '9px 10px', color: '#0f172a' }}>
                                <div style={{ fontWeight: 700, fontSize: 11.5 }}>{t.accountName}</div>
                                <div style={{ fontSize: 10.5, color: '#64748b' }}>Bank {t.bankCode} · ••••{t.accountNumber.slice(-4)}</div>
                              </td>
                              <td style={{ padding: '9px 10px' }}>
                                <span style={{
                                  padding: '2px 7px',
                                  borderRadius: 5,
                                  fontSize: 10,
                                  fontWeight: 800,
                                  background: t.status === 'SUCCEEDED' ? '#ecfdf5' : t.status === 'FAILED' ? '#fef2f2' : '#fffbeb',
                                  color: t.status === 'SUCCEEDED' ? '#047857' : t.status === 'FAILED' ? '#b91c1c' : '#b45309',
                                  border: `1px solid ${t.status === 'SUCCEEDED' ? '#a7f3d0' : t.status === 'FAILED' ? '#fecaca' : '#fde68a'}`,
                                }}>
                                  {t.status}
                                </span>
                              </td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 800, color: '#0f172a' }}>{fmtNaira(t.amountMinor)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', color: '#64748b' }}>{fmtNaira(t.feeMinor)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontSize: 11, color: '#64748b', whiteSpace: 'nowrap' }}>{fmtDateTimeShort(t.updatedAt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* DEEP-DIVE DRILL-DOWN DOSSIER MODAL (Works across all 6 Report Studio Tabs) */}
      {selectedDrillRow && (() => {
        const allTxs = selectedDrillRow.transactions || [];
        const settledTxs = allTxs.filter((t) => t.isSettled);
        const pendingTxs = allTxs.filter((t) => !t.isSettled);
        const recurringTxs = allTxs.filter((t) => t.isRecurring);
        const q = drillSearch.trim().toLowerCase();

        const displayedTxs = allTxs.filter((t) => {
          if (drillFilter === 'SETTLED' && !t.isSettled) return false;
          if (drillFilter === 'PENDING' && t.isSettled) return false;
          if (drillFilter === 'RECURRING' && !t.isRecurring) return false;
          if (!q) return true;
          return (
            t.reference.toLowerCase().includes(q) ||
            t.title.toLowerCase().includes(q) ||
            t.requesterName.toLowerCase().includes(q) ||
            t.subsidiaryName.toLowerCase().includes(q) ||
            t.category.toLowerCase().includes(q) ||
            t.channel.toLowerCase().includes(q)
          );
        });

        // Compute category distribution inside this row
        const catTotals = new Map<string, { count: number; amountMinor: bigint }>();
        for (const t of allTxs) {
          const catKey = t.category.replace(/_/g, ' ');
          const cur = catTotals.get(catKey) || { count: 0, amountMinor: BigInt(0) };
          cur.count += 1;
          cur.amountMinor += BigInt(t.amountMinor || '0');
          catTotals.set(catKey, cur);
        }
        const categorySummary = Array.from(catTotals.entries())
          .sort((a, b) => Number(b[1].amountMinor - a[1].amountMinor))
          .slice(0, 6);

        return (
          <div
            onClick={() => setSelectedDrillRow(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10000,
              background: 'rgba(15, 23, 42, 0.65)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              display: 'grid',
              placeItems: 'center',
              padding: '20px',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: '#ffffff',
                borderRadius: '20px',
                border: '1px solid #e2e8f0',
                width: 'min(1180px, 96vw)',
                maxHeight: '90vh',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                boxShadow: '0 30px 70px -15px rgba(15, 23, 42, 0.35)',
              }}
            >
              {/* Modal Sticky Header */}
              <div
                style={{
                  padding: '18px 24px',
                  borderBottom: '1px solid #e2e8f0',
                  background: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 800,
                        letterSpacing: '0.1em',
                        textTransform: 'uppercase',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: '#fff7ed',
                        color: '#ea580c',
                        border: '1px solid #fed7aa',
                      }}
                    >
                      DEEP-DIVE LEDGER BREAKDOWN · {activeViewMeta.label.toUpperCase()}
                    </span>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 800,
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: '#f1f5f9',
                        color: '#334155',
                      }}
                    >
                      {selectedDrillRow.code}
                    </span>
                    {selectedDrillRow.subtitle && (
                      <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>
                        · {selectedDrillRow.subtitle}
                      </span>
                    )}
                  </div>
                  <h2 style={{ margin: '6px 0 2px', fontSize: '20px', fontWeight: 900, color: '#0f172a' }}>
                    {selectedDrillRow.name}
                  </h2>
                  <div style={{ fontSize: '12px', color: '#64748b' }}>
                    Reporting Window: <strong>{data?.period.from} – {data?.period.to}</strong> ({data?.period.label}) · {allTxs.length} Underlying Ledger Transactions
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {viewKey === 'ENTITIES' && onSelectBusiness && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectBusiness(selectedDrillRow.organizationId);
                        setSelectedDrillRow(null);
                      }}
                      style={{
                        padding: '8px 13px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        color: '#0f172a',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <span>Switch Workspace to {selectedDrillRow.code}</span>
                      <ArrowRight size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedDrillRow(null)}
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      background: '#f8fafc',
                      color: '#475569',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: 'pointer',
                    }}
                    title="Close Deep-Dive Dossier"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Scrollable Body */}
              <div style={{ padding: '20px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                {/* 5 Summary Stat Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '12px' }}>
                  <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                      TOTAL REQUESTED
                    </div>
                    <div style={{ fontSize: '19px', fontWeight: 900, color: '#0f172a', marginTop: '4px' }}>
                      {fmtNaira(selectedDrillRow.totalRequestedMinor)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                      {selectedDrillRow.totalTxCount} total transactions
                    </div>
                  </div>

                  <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#fff7ed', border: '1px solid #fed7aa' }}>
                    <div style={{ fontSize: '10px', fontWeight: 800, color: '#c2410c', textTransform: 'uppercase' }}>
                      APPROVED (GROSS)
                    </div>
                    <div style={{ fontSize: '19px', fontWeight: 900, color: '#ea580c', marginTop: '4px' }}>
                      {fmtNaira(selectedDrillRow.approvedGrossMinor)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#9a3412', marginTop: '2px' }}>
                      Net Disbursable: {fmtNaira(selectedDrillRow.netDisbursableMinor)}
                    </div>
                  </div>

                  <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
                    <div style={{ fontSize: '10px', fontWeight: 800, color: '#047857', textTransform: 'uppercase' }}>
                      SETTLED TO BANK / PAID
                    </div>
                    <div style={{ fontSize: '19px', fontWeight: 900, color: '#059669', marginTop: '4px' }}>
                      {fmtNaira(selectedDrillRow.settledMinor)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#065f46', marginTop: '2px' }}>
                      {selectedDrillRow.settledTxCount} paid · Charges: {fmtNaira(selectedDrillRow.chargesMinor)}
                    </div>
                  </div>

                  <div style={{ padding: '14px 16px', borderRadius: '12px', background: BigInt(selectedDrillRow.pendingMinor) > BigInt(0) ? '#fffbeb' : '#f8fafc', border: `1px solid ${BigInt(selectedDrillRow.pendingMinor) > BigInt(0) ? '#fde68a' : '#e2e8f0'}` }}>
                    <div style={{ fontSize: '10px', fontWeight: 800, color: BigInt(selectedDrillRow.pendingMinor) > BigInt(0) ? '#b45309' : '#64748b', textTransform: 'uppercase' }}>
                      PENDING (UNPAID EXPOSURE)
                    </div>
                    <div style={{ fontSize: '19px', fontWeight: 900, color: BigInt(selectedDrillRow.pendingMinor) > BigInt(0) ? '#d97706' : '#64748b', marginTop: '4px' }}>
                      {fmtNaira(selectedDrillRow.pendingMinor)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                      In Wallet: <strong style={{ color: '#0369a1' }}>{fmtNaira(selectedDrillRow.walletCreditedMinor || '0')}</strong> · Awaiting Release: <strong style={{ color: '#b45309' }}>{fmtNaira(selectedDrillRow.awaitingReleaseMinor || '0')}</strong>
                    </div>
                  </div>

                  <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#ffffff', border: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                        SETTLEMENT RATE
                      </span>
                      <strong style={{ fontSize: '14px', fontWeight: 900, color: selectedDrillRow.settlementPct >= 95 ? '#059669' : '#d97706' }}>
                        {selectedDrillRow.settlementPct}%
                      </strong>
                    </div>
                    <div style={{ width: '100%', height: '8px', borderRadius: '999px', background: '#f1f5f9', overflow: 'hidden', marginTop: '10px' }}>
                      <div
                        style={{
                          width: `${Math.min(100, selectedDrillRow.settlementPct)}%`,
                          height: '100%',
                          background: selectedDrillRow.settlementPct >= 95 ? '#10b981' : '#f59e0b',
                          borderRadius: '999px',
                        }}
                      />
                    </div>
                    <div style={{ fontSize: '10.5px', color: '#64748b', marginTop: '6px' }}>
                      {selectedDrillRow.settledTxCount} of {selectedDrillRow.totalTxCount} items settled
                    </div>
                  </div>
                </div>

                {/* Category Composition Chips inside this Row */}
                {categorySummary.length > 0 && (
                  <div
                    style={{
                      padding: '12px 16px',
                      borderRadius: '12px',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#475569', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <Layers size={13} color="#ea580c" />
                      <span>CATEGORY COMPOSITION:</span>
                    </span>
                    {categorySummary.map(([catName, info]) => (
                      <span
                        key={catName}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          fontSize: '11px',
                          fontWeight: 700,
                          color: '#0f172a',
                        }}
                      >
                        {catName}: <strong style={{ color: '#ea580c' }}>{fmtNaira(info.amountMinor)}</strong> ({info.count})
                      </span>
                    ))}
                  </div>
                )}

                {/* Filter Tabs & Search Bar */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    {([
                      { key: 'ALL', label: `All Transactions (${allTxs.length})` },
                      { key: 'SETTLED', label: `Paid / Settled (${settledTxs.length})` },
                      { key: 'PENDING', label: `Pending / Unpaid (${pendingTxs.length})` },
                      { key: 'RECURRING', label: `Recurring (${recurringTxs.length})` },
                    ] as const).map((tab) => {
                      const active = drillFilter === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setDrillFilter(tab.key)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            border: active ? '1px solid #ea580c' : '1px solid #cbd5e1',
                            background: active ? '#ea580c' : '#ffffff',
                            color: active ? '#ffffff' : '#334155',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ position: 'relative' }}>
                    <Search size={13} color="#94a3b8" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
                    <input
                      type="search"
                      placeholder="Search request #, title, staff, bank..."
                      value={drillSearch}
                      onChange={(e) => setDrillSearch(e.target.value)}
                      style={{
                        padding: '7px 12px 7px 30px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '12px',
                        color: '#0f172a',
                        background: '#f8fafc',
                        width: '250px',
                      }}
                    />
                  </div>
                </div>

                {/* Line-by-Line Transactions Table */}
                <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden' }}>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: '10px', fontWeight: 800, color: '#64748b' }}>REF &amp; DATE</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: '10px', fontWeight: 800, color: '#64748b' }}>REQUISITION TITLE &amp; CATEGORY</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: '10px', fontWeight: 800, color: '#64748b' }}>ENTITY</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: '10px', fontWeight: 800, color: '#64748b' }}>STAFF / BENEFICIARY</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: '10px', fontWeight: 800, color: '#64748b' }}>SETTLEMENT CHANNEL</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: '10px', fontWeight: 800, color: '#64748b' }}>APPROVAL</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: '10px', fontWeight: 800, color: '#64748b' }}>PAYMENT STATUS</th>
                          <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: '10px', fontWeight: 800, color: '#64748b' }}>AMOUNT</th>
                          <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: '10px', fontWeight: 800, color: '#64748b' }}>DOSSIER</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayedTxs.length === 0 ? (
                          <tr>
                            <td colSpan={9} style={{ padding: '28px', textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
                              No individual transactions recorded for {selectedDrillRow.name} in this filter.
                            </td>
                          </tr>
                        ) : (
                          displayedTxs.map((tx) => (
                            <tr key={tx.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                                <div style={{ fontWeight: 800, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#1d4ed8', fontSize: '11.5px' }}>
                                  {tx.reference}
                                </div>
                                <div style={{ fontSize: '10.5px', color: '#64748b' }}>
                                  {tx.date.slice(0, 10)}
                                </div>
                              </td>
                              <td style={{ padding: '10px 12px' }}>
                                <div style={{ fontWeight: 700, color: '#0f172a' }}>{tx.title}</div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '2px', flexWrap: 'wrap' }}>
                                  <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 600 }}>
                                    {tx.category.replace(/_/g, ' ')} · {tx.requestType.replace(/_/g, ' ')}
                                  </span>
                                  {tx.isRecurring && (
                                    <span style={{ fontSize: '9.5px', fontWeight: 800, padding: '1px 6px', borderRadius: '4px', background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }}>
                                      🔁 {tx.recurringInterval || 'MONTHLY'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td style={{ padding: '10px 12px' }}>
                                <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '11.5px' }}>{tx.subsidiaryName}</div>
                                <div style={{ fontSize: '10px', color: '#64748b', fontFamily: 'monospace' }}>{tx.subsidiaryCode}</div>
                              </td>
                              <td style={{ padding: '10px 12px' }}>
                                <div style={{ fontWeight: 600, color: '#0f172a' }}>{tx.requesterName}</div>
                                <div style={{ fontSize: '10px', color: '#64748b' }}>{tx.requesterCode}</div>
                              </td>
                              <td style={{ padding: '10px 12px', color: '#334155', fontWeight: 600, fontSize: '11.5px' }}>
                                {tx.channel}
                              </td>
                              <td style={{ padding: '10px 12px' }}>
                                <span
                                  style={{
                                    padding: '2px 7px',
                                    borderRadius: '5px',
                                    fontSize: '10px',
                                    fontWeight: 800,
                                    background: tx.approvalStatus === 'APPROVED' ? '#ecfdf5' : '#fffbeb',
                                    color: tx.approvalStatus === 'APPROVED' ? '#047857' : '#b45309',
                                    border: `1px solid ${tx.approvalStatus === 'APPROVED' ? '#a7f3d0' : '#fde68a'}`,
                                  }}
                                >
                                  {tx.approvalStatus.replace(/_/g, ' ')}
                                </span>
                              </td>
                              <td style={{ padding: '10px 12px' }}>
                                <span
                                  style={{
                                    padding: '2px 7px',
                                    borderRadius: '5px',
                                    fontSize: '10px',
                                    fontWeight: 800,
                                    background: tx.isSettled ? '#ecfdf5' : tx.paymentStatus === 'WALLET_CREDITED' ? '#e0f2fe' : '#fef3c7',
                                    color: tx.isSettled ? '#047857' : tx.paymentStatus === 'WALLET_CREDITED' ? '#0369a1' : '#b45309',
                                    border: `1px solid ${tx.isSettled ? '#a7f3d0' : tx.paymentStatus === 'WALLET_CREDITED' ? '#bae6fd' : '#fde68a'}`,
                                  }}
                                >
                                  {tx.paymentStatus === 'WALLET_CREDITED'
                                    ? 'IN STAFF WALLET'
                                    : tx.paymentStatus === 'UNPAID'
                                    ? 'AWAITING RELEASE'
                                    : tx.paymentStatus.replace(/_/g, ' ')}
                                </span>
                              </td>
                              <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: tx.isSettled ? '#059669' : '#0f172a', whiteSpace: 'nowrap' }}>
                                {fmtNaira(tx.amountMinor)}
                              </td>
                              <td style={{ padding: '10px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                {tx.requestNumber ? (
                                  <Link
                                    href={`/requests/${encodeURIComponent(tx.requestNumber)}`}
                                    target="_blank"
                                    style={{
                                      padding: '4px 8px',
                                      borderRadius: '6px',
                                      border: '1px solid #cbd5e1',
                                      background: '#ffffff',
                                      color: '#0f172a',
                                      fontSize: '11px',
                                      fontWeight: 700,
                                      textDecoration: 'none',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                    }}
                                  >
                                    <span>Dossier</span>
                                    <ExternalLink size={11} />
                                  </Link>
                                ) : (
                                  <span style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {holdTargetRow && (
        <div
          onClick={() => !holdSubmitting && setHoldTargetRow(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10020,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 460,
              background: '#ffffff',
              borderRadius: 14,
              border: '1px solid #e2e8f0',
              boxShadow: '0 24px 56px rgba(15, 23, 42, 0.22)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid #e2e8f0',
                background: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div>
                <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: holdTargetRow.isWithdrawalFrozen ? '#047857' : '#b91c1c' }}>
                  {holdTargetRow.isWithdrawalFrozen ? 'RELEASE WITHDRAWAL HOLD' : 'STOP STAFF WITHDRAWAL'}
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                  {holdTargetRow.employeeName}
                </h3>
              </div>
              <button
                type="button"
                disabled={holdSubmitting}
                onClick={() => setHoldTargetRow(null)}
                style={{ border: 0, background: 'transparent', color: '#64748b', cursor: 'pointer', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '16px 18px', display: 'grid', gap: 12 }}>
              <div style={{ padding: '10px 12px', borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 12, color: '#334155', display: 'grid', gap: 4 }}>
                <div>
                  <strong>{holdTargetRow.periodLabel}</strong> · {holdTargetRow.subsidiaryName}
                </div>
                <div>
                  Unwithdrawn in wallet: <strong style={{ color: '#0f172a' }}>{fmtNaira(holdTargetRow.unwithdrawnMinor)}</strong>
                </div>
              </div>

              {!holdTargetRow.isWithdrawalFrozen && (
                <div style={{ display: 'grid', gap: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#334155' }}>Hold Scope</span>
                  {([
                    {
                      key: 'MONTH_ONLY',
                      title: `Hold ${holdTargetRow.periodLabel} salary only`,
                      desc: 'Stops her from withdrawing this month’s credited salary while leaving other wallet credits untouched.',
                    },
                    {
                      key: 'SALARY',
                      title: 'Hold all salary withdrawals (including future months)',
                      desc: 'Freezes all unwithdrawn salary and keeps future salary withdrawals blocked until released.',
                    },
                    {
                      key: 'ALL',
                      title: 'Hold entire wallet (Salary + Request funds)',
                      desc: 'Stops all bank withdrawals from her BEMS Wallet until you release the hold.',
                    },
                  ] as const).map((opt) => (
                    <label
                      key={opt.key}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: holdScope === opt.key ? '1.5px solid #ea580c' : '1px solid #e2e8f0',
                        background: holdScope === opt.key ? '#fff7ed' : '#ffffff',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="radio"
                        name="salaryHoldScope"
                        checked={holdScope === opt.key}
                        onChange={() => setHoldScope(opt.key)}
                        style={{ marginTop: 2 }}
                      />
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a' }}>{opt.title}</div>
                        <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 1 }}>{opt.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              )}

              <label style={{ display: 'grid', gap: 4, fontSize: 11, fontWeight: 700, color: '#334155' }}>
                <span>Reason (Logged to Audit Trail &amp; Shown to Staff)</span>
                <input
                  type="text"
                  placeholder={
                    holdTargetRow.isWithdrawalFrozen
                      ? 'e.g. Clearance completed — hold lifted'
                      : 'e.g. Pending disciplinary review / asset handover'
                  }
                  value={holdReason}
                  onChange={(e) => setHoldReason(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    fontSize: 12,
                    color: '#0f172a',
                    background: '#ffffff',
                    boxSizing: 'border-box',
                  }}
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  disabled={holdSubmitting}
                  onClick={() => setHoldTargetRow(null)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={holdSubmitting}
                  onClick={() => void handleToggleSalaryHold()}
                  style={{
                    padding: '7px 16px',
                    borderRadius: 8,
                    border: 'none',
                    background: holdTargetRow.isWithdrawalFrozen ? '#059669' : '#dc2626',
                    color: '#ffffff',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: holdSubmitting ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {holdTargetRow.isWithdrawalFrozen ? <Unlock size={13} /> : <Lock size={13} />}
                  <span>
                    {holdSubmitting
                      ? 'Saving…'
                      : holdTargetRow.isWithdrawalFrozen
                        ? 'Confirm Release Hold'
                        : 'Confirm Stop Withdrawal'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
