'use client';

import { FormEvent, ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { RequestDossierModal, type RequestDossier } from '@/components/requests/RequestDossierModal';
import { EmployeeDossierView } from '@/components/control-center/EmployeeDossierView';
import {
  AI_ACCESS_SCOPES,
  buildDefaultAiAccessMatrix,
  normalizeAiAccessMatrix,
} from '@/lib/ai-access-scopes';
import {
  Users,
  UserCheck,
  ShieldCheck,
  Building2,
  Search,
  RefreshCw,
  X,
  Wallet,
  Check,
  Pause,
  Play,
  Trash2,
  Mail,
  Phone,
  Briefcase,
  ChevronRight,
  ShieldAlert,
  CreditCard,
  Camera,
  Upload,
  FileText,
  CheckCircle2,
  Clock,
  ExternalLink,
  Receipt,
  ChevronDown,
  ListChecks,
  Edit2,
} from 'lucide-react';

async function api<T>(path: string, init?: RequestInit, retries = 1): Promise<T> {
  let lastError: unknown;
  const isGet = !init?.method || init.method.toUpperCase() === 'GET';
  const maxAttempts = isGet ? retries : 0;
  for (let attempt = 0; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(path, { credentials: 'include', ...init });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Could not complete ${init?.method || 'request'} (${response.status}).`);
      return data as T;
    } catch (err: unknown) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Request failed');
}

const card: CSSProperties = { background: '#fff', border: '1px solid #dce5f1', borderRadius: 14, padding: 18 };
const input: CSSProperties = { width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', color: '#14213d' };
const primary: CSSProperties = { padding: '9px 15px', border: '1px solid var(--brand-primary, #0d8a70)', borderRadius: 8, background: 'var(--brand-gradient, var(--brand-primary, #0d8a70))', color: '#fff', fontWeight: 700, cursor: 'pointer', boxShadow: '0 2px 8px var(--brand-shadow-color, rgba(0, 0, 0, 0.15))' };
const secondary: CSSProperties = { padding: '8px 13px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', color: '#334155', fontWeight: 650, cursor: 'pointer' };
export const financeWorkspaceStyles = { card, input, primary, secondary };
const fmt = (minor: number | bigint | null | undefined) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(Number(minor || 0) / 100);
const date = (value?: string | Date | null) => value ? new Date(value).toLocaleDateString('en-NG', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';

export function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}><div><div style={{ color: '#8292aa', fontSize: 11, fontWeight: 800, letterSpacing: '.16em', textTransform: 'uppercase' }}>{eyebrow}</div><h1 style={{ margin: '7px 0', color: '#101e3b', fontSize: 28, letterSpacing: '-.04em' }}>{title}</h1><p style={{ margin: 0, color: '#73839d', fontSize: 14 }}>{description}</p></div>{action}</header>;
}

export function StateMessage({ value, retry }: { value: string; retry?: () => void }) {
  return <div style={{ ...card, margin: '14px 0', color: '#a33b31', background: '#fff8f6' }}>{value}{retry && <button style={{ ...secondary, marginLeft: 12 }} onClick={retry}>Try again</button>}</div>;
}

type AccountabilityCase = {
  id: string; status: string; dueAt: string; requiredDeliverables: string; closureNotes?: string | null;
  owner: { id: string; legalName: string; workEmail: string };
  request: { id: string; requestNumber: string; title: string; amountMinor: number; currency: string; subsidiary: { legalName: string }; requester: { legalName: string; workEmail: string }; disbursements: { id: string; amountMinor: number; paidAt: string; externalReference: string; receipt?: { id: string; fileName: string } | null }[] };
  attachments: { id: string; fileName: string; contentType: string; uploadedAt: string; url: string }[];
};

export function AccountabilityModule({ setNotice }: { setNotice: (message: string) => void }) {
  const [cases, setCases] = useState<AccountabilityCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'EVIDENCE_SUBMITTED' | 'VERIFIED' | 'CLOSED'>('ALL');
  const [selected, setSelected] = useState<AccountabilityCase | null>(null);
  const [notes, setNotes] = useState('');
  const [working, setWorking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      await api('/api/accountability', { method: 'POST' });
      const data = await api<{ cases: AccountabilityCase[] }>('/api/accountability');
      setCases(data.cases || []);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = cases.filter(c =>
    (statusFilter === 'ALL' || c.status === statusFilter) &&
    `${c.request.requestNumber} ${c.request.title} ${c.owner.legalName} ${c.request.subsidiary.legalName} ${c.status}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );

  const closeCase = async () => {
    if (!selected) return;
    setWorking(true);
    try {
      await api('/api/accountability/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseId: selected.id, decision: 'CLOSE', closureNotes: notes }),
      });
      setNotice(`${selected.request.requestNumber} accountability case closed.`);
      setSelected(null);
      setNotes('');
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setWorking(false);
    }
  };

  const openCount = cases.filter(c => c.status === 'OPEN').length;
  const submittedCount = cases.filter(c => c.status === 'EVIDENCE_SUBMITTED').length;
  const verifiedCount = cases.filter(c => c.status === 'VERIFIED').length;
  const closedCount = cases.filter(c => c.status === 'CLOSED').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <PageHeading
        eyebrow="72-HOUR RETIRAL GOVERNANCE"
        title="Accountability closure"
        description="Track post-disbursement proof of spend, review staff receipts within 72 hours, and close verified cases."
        action={<button style={secondary} onClick={() => void load()}>↻ Refresh</button>}
      />

      {/* 3-STEP WORKFLOW GUIDE */}
      <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 12, padding: '12px 16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 800, color: '#c2410c', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Step 1 · Disbursement Confirmed</div>
          <div style={{ fontSize: 12, color: '#431407', marginTop: 2 }}>Once funds are released or confirmed received, a 72-hour retiral case opens automatically.</div>
        </div>
        <div>
          <div style={{ fontSize: 10, fontWeight: 800, color: '#c2410c', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Step 2 · Staff Uploads Proof</div>
          <div style={{ fontSize: 12, color: '#431407', marginTop: 2 }}>Staff attaches vendor receipts, invoices, or delivery evidence in the Staff Portal / App.</div>
        </div>
        <div>
          <div style={{ fontSize: 10, fontWeight: 800, color: '#c2410c', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Step 3 · Verify & Close Case</div>
          <div style={{ fontSize: 12, color: '#431407', marginTop: 2 }}>Executive reviews submitted attachments, logs variance notes, and closes the accountability loop.</div>
        </div>
      </div>

      {/* 4 KPI CARDS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <div style={{ background: 'linear-gradient(135deg, #ea580c, #f97316)', borderRadius: 12, padding: '14px 16px', color: '#fff', boxShadow: '0 4px 14px rgba(234, 88, 12, 0.22)' }}>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', opacity: 0.9 }}>OPEN (PENDING PROOF)</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{openCount}</div>
          <div style={{ fontSize: 11, opacity: 0.9 }}>Awaiting 72h staff upload</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b' }}>EVIDENCE SUBMITTED</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#d97706', marginTop: 4 }}>{submittedCount}</div>
          <div style={{ fontSize: 11, color: '#64748b' }}>Ready for executive review</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b' }}>VERIFIED</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>{verifiedCount}</div>
          <div style={{ fontSize: 11, color: '#64748b' }}>Checks completed</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b' }}>CLOSED</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#059669', marginTop: 4 }}>{closedCount}</div>
          <div style={{ fontSize: 11, color: '#64748b' }}>Retiral fully settled</div>
        </div>
      </div>

      {/* FILTER CHIPS + SEARCH */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(['ALL', 'OPEN', 'EVIDENCE_SUBMITTED', 'VERIFIED', 'CLOSED'] as const).map((s) => {
            const active = statusFilter === s;
  return (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: active ? '1px solid #ea580c' : '1px solid #cbd5e1',
                  background: active ? 'linear-gradient(135deg, #ea580c, #f97316)' : '#ffffff',
                  color: active ? '#ffffff' : '#334155',
                }}
              >
                {s === 'ALL' ? 'All Cases' : s.replaceAll('_', ' ')}
              </button>
            );
          })}
        </div>
        <input
          style={{ ...input, maxWidth: 340 }}
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search request #, staff, company, or status…"
        />
      </div>

      {error && <StateMessage value={error} retry={() => void load()} />}

      {/* DENSE LEDGER TABLE */}
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 13.5, color: '#0f172a' }}>Accountability Cases Register</strong>
          <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: '#f1f5f9', color: '#334155', border: '1px solid #e2e8f0' }}>
            {filtered.length} Cases
          </span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '10px 14px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b' }}>REQUEST # & TITLE</th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b' }}>STAFF & ENTITY</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b' }}>AMOUNT</th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b' }}>72H DEADLINE</th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b' }}>STATUS</th>
                <th style={{ padding: '10px 14px', textAlign: 'right', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b' }}>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Loading accountability cases…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No accountability cases match this view yet. Cases appear here automatically after disbursements are confirmed.</td></tr>
              ) : (
                filtered.map(c => (
                  <tr key={c.id} onClick={() => { setSelected(c); setNotes(''); }} style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }} className="hover:bg-orange-50/30">
                    <td style={{ padding: '10px 14px' }}>
                      <strong style={{ color: '#0f172a' }}>{c.request.requestNumber}</strong>
                      <div style={{ fontSize: 11.5, color: '#475569' }}>{c.request.title}</div>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{c.owner.legalName}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>{c.request.subsidiary.legalName}</div>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#0f172a' }}>{fmt(c.request.amountMinor)}</td>
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', color: '#334155' }}>Due {date(c.dueAt)}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <span style={{ padding: '2px 7px', borderRadius: 5, fontSize: 10.5, fontWeight: 700, background: c.status === 'CLOSED' ? '#ecfdf5' : c.status === 'EVIDENCE_SUBMITTED' ? '#fffbeb' : '#f1f5f9', color: c.status === 'CLOSED' ? '#047857' : c.status === 'EVIDENCE_SUBMITTED' ? '#b45309' : '#334155', border: '1px solid #e2e8f0' }}>
                        {c.status.replaceAll('_', ' ')}
                      </span>
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                      <button type="button" onClick={(e) => { e.stopPropagation(); setSelected(c); setNotes(''); }} style={{ padding: '4px 9px', borderRadius: 6, border: '1px solid #fed7aa', background: '#fff7ed', color: '#c2410c', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                        Review →
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selected && (
        <div role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setSelected(null); }} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(5,18,45,.55)', display: 'grid', placeItems: 'center', padding: 18 }}>
          <section role="dialog" aria-modal="true" style={{ ...card, width: 'min(760px,100%)', maxHeight: '88vh', overflow: 'auto' }}>
            <header style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
              <div>
                <small style={{ color: '#ea580c', fontWeight: 800 }}>{selected.request.requestNumber} · {selected.status}</small>
                <h2 style={{ margin: '6px 0 12px', fontSize: 22 }}>{selected.request.title}</h2>
              </div>
              <button style={secondary} onClick={() => setSelected(null)}>Close</button>
            </header>
            <p><b>Requester:</b> {selected.request.requester.legalName} · <b>Owner:</b> {selected.owner.legalName}</p>
            <p><b>Company:</b> {selected.request.subsidiary.legalName} · <b>Approved:</b> {fmt(selected.request.amountMinor)} · <b>Due:</b> {date(selected.dueAt)}</p>
            <h3>Payment record</h3>
            {selected.request.disbursements.map(d => (
              <div key={d.id} style={{ ...card, background: '#f7f9fc', marginBottom: 8 }}>
                {fmt(d.amountMinor)} · {d.externalReference} · {date(d.paidAt)} {d.receipt && <>· <a href={`/api/receipts/${d.receipt.id}`} target="_blank">{d.receipt.fileName}</a></>}
              </div>
            ))}
            <h3>Required evidence</h3>
            <p>{selected.requiredDeliverables}</p>
            <h3>Staff uploads</h3>
            {selected.attachments.length ? selected.attachments.map(a => <p key={a.id}><a href={a.url} target="_blank">{a.fileName}</a> · {date(a.uploadedAt)}</p>) : <p style={{ color: '#7889a3' }}>No evidence has been submitted yet.</p>}
            {selected.status !== 'CLOSED' && (
              <>
                <label style={{ display: 'block', fontWeight: 700, marginTop: 16 }}>
                  Closure notes
                  <textarea style={{ ...input, display: 'block', marginTop: 6, minHeight: 80 }} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Record what was checked and any variance." />
                </label>
                <button style={{ ...primary, marginTop: 12 }} onClick={() => void closeCase()} disabled={working || selected.attachments.length === 0}>
                  {working ? 'Closing…' : 'Verify evidence & close case'}
                </button>
                {selected.attachments.length === 0 && <small style={{ display: 'block', marginTop: 8, color: '#9a5b08' }}>The case can be closed after staff submit evidence.</small>}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

type ReceiptRow = {
  id: string;
  fileName: string;
  fileUrl: string;
  fileAvailable: boolean;
  sha256: string;
  mimeType: string;
  uploadedAt: string;
  disbursement: {
    amountMinor: number;
    currency: string;
    externalReference: string;
    bankName: string;
    paidAt: string;
    request?: {
      id?: string;
      requestNumber: string;
      title: string;
      subsidiary: { legalName: string };
      requester: { legalName: string };
    } | null;
    payrollItem?: {
      employee: { legalName: string };
      batch: { period: { year: number; month: number } };
    } | null;
    recordedBy: { legalName: string };
  };
};

export function ReceiptArchiveModule({ setNotice, scope }: { setNotice: (message: string) => void; scope?: string }) {
  const [rows, setRows] = useState<ReceiptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'REQUESTS' | 'PAYROLL'>('ALL');
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptRow | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const param = scope && scope !== 'ALL' ? `?subsidiary=${encodeURIComponent(scope)}` : '';
      const data = await api<{ receipts: ReceiptRow[] }>(`/api/receipts${param}`);
      setRows(data.receipts || []);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalValueMinor = useMemo(() => {
    return rows.reduce((acc, r) => acc + (r.disbursement?.amountMinor || 0), 0);
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      const isPayroll = Boolean(r.disbursement?.payrollItem);
      const isRequest = Boolean(r.disbursement?.request);
      if (categoryFilter === 'PAYROLL' && !isPayroll) return false;
      if (categoryFilter === 'REQUESTS' && !isRequest) return false;

      const q = query.trim().toLowerCase();
      if (!q) return true;
      const haystack = [
        r.fileName,
        r.disbursement?.externalReference,
        r.disbursement?.bankName,
        r.disbursement?.request?.requestNumber,
        r.disbursement?.request?.title,
        r.disbursement?.request?.requester?.legalName,
        r.disbursement?.request?.subsidiary?.legalName,
        r.disbursement?.payrollItem?.employee?.legalName,
        r.disbursement?.recordedBy?.legalName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, categoryFilter, query]);

  const copyHash = (hash: string) => {
    navigator.clipboard?.writeText(hash);
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 2000);
  };

  return (
    <div data-ai-domain="finance">
      <PageHeading
        eyebrow="AUDIT & PAYMENT EVIDENCE"
        title="Receipt Archive"
        description="Search, inspect, and verify cryptographically sealed bank payment slips and disbursement receipts."
        action={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button style={secondary} onClick={() => void load()}>
              <RefreshCw size={13} style={{ display: 'inline', marginRight: 6 }} />
              Refresh
            </button>
          </div>
        }
      />

      {/* Top Financial & Evidence Metrics */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 12,
          marginBottom: 18,
        }}
      >
        <article style={{ ...card, padding: '16px 18px', background: '#ffffff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: 11, fontWeight: 800 }}>
            <span>TOTAL ARCHIVED SLIPS</span>
            <Receipt size={16} color="var(--brand-primary, #0d8a70)" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: '#0f172a', marginTop: 6 }}>
            {rows.length}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>Official payment attachments</div>
        </article>

        <article style={{ ...card, padding: '16px 18px', background: '#ffffff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: 11, fontWeight: 800 }}>
            <span>TOTAL VALUE COVERED</span>
            <Wallet size={16} color="#059669" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: '#059669', marginTop: 6 }}>
            {fmt(totalValueMinor)}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>Disbursed bank transfers</div>
        </article>

        <article style={{ ...card, padding: '16px 18px', background: '#ffffff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: 11, fontWeight: 800 }}>
            <span>INTEGRITY SEAL</span>
            <ShieldCheck size={16} color="#2563eb" />
          </div>
          <div style={{ fontSize: 24, fontWeight: 900, color: '#2563eb', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
            100% SHA-256
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>Tamper-evident hash logged</div>
        </article>

        <article style={{ ...card, padding: '16px 18px', background: '#ffffff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: 11, fontWeight: 800 }}>
            <span>STATUTORY RETENTION</span>
            <Clock size={16} color="#7c3aed" />
          </div>
          <div style={{ fontSize: 24, fontWeight: 900, color: '#7c3aed', marginTop: 6 }}>
            7 Years
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>Corporate audit compliance</div>
        </article>
      </div>

      {/* Main Archive Workspace */}
      <section style={{ ...card, padding: 20 }}>
        {/* Filter and Search Bar */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 16,
            paddingBottom: 14,
            borderBottom: '1px solid #f1f5f9',
          }}
        >
          {/* Category Tabs */}
          <div style={{ display: 'flex', gap: 6 }}>
            {[
              { id: 'ALL', label: 'All Receipts' },
              { id: 'REQUESTS', label: 'Requisitions' },
              { id: 'PAYROLL', label: 'Payroll Payments' },
            ].map((tab) => {
              const active = categoryFilter === tab.id;
  return (
                <button
                  key={tab.id}
                  onClick={() => setCategoryFilter(tab.id as any)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: 8,
                    border: active ? '1.5px solid #ea580c' : '1px solid #e2e8f0',
                    background: active ? '#fff7ed' : '#ffffff',
                    color: active ? '#ea580c' : '#64748b',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search Box */}
          <div style={{ position: 'relative', width: '100%', maxWidth: 360 }}>
            <Search
              size={14}
              color="#94a3b8"
              style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              style={{
                ...input,
                paddingLeft: 34,
                fontSize: 12,
                borderRadius: 8,
              }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search file, request #, bank ref, or employee..."
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                style={{
                  position: 'absolute',
                  right: 8,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 0,
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Content Body */}
        {loading ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: '#64748b' }}>
            <RefreshCw size={24} color="var(--brand-primary, #0d8a70)" className="animate-spin" style={{ margin: '0 auto 12px', display: 'block' }} />
            <strong style={{ fontSize: 14, color: '#0f172a' }}>Loading payment evidence...</strong>
            <p style={{ fontSize: 12, color: '#94a3b8', margin: '4px 0 0' }}>Decrypting and indexing stored transaction receipts</p>
          </div>
        ) : error ? (
          <StateMessage value={error} retry={() => void load()} />
        ) : filtered.length === 0 ? (
          /* Premium Rich Empty State */
          <div
            style={{
              padding: '48px 24px',
              textAlign: 'center',
              background: '#f8fafc',
              borderRadius: 12,
              border: '1.5px dashed #cbd5e1',
              margin: '10px 0',
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                background: '#ffedd5',
                color: '#ea580c',
                display: 'grid',
                placeItems: 'center',
                margin: '0 auto 14px',
              }}
            >
              <Receipt size={28} />
            </div>
            <h3 style={{ fontSize: 16, fontWeight: 800, color: '#0f172a', margin: '0 0 6px' }}>
              {query || categoryFilter !== 'ALL' ? 'No Matching Receipts Found' : 'No Payment Receipts Recorded Yet'}
            </h3>
            <p style={{ fontSize: 13, color: '#64748b', maxWidth: 480, margin: '0 auto 16px', lineHeight: 1.5 }}>
              {query || categoryFilter !== 'ALL'
                ? 'Try broadening your search term or selecting another filter category.'
                : 'Payment receipts and bank transfer confirmations are automatically archived here when disbursements are executed in the Disbursements Desk or Payroll Sign-Off.'}
            </p>
            {query && (
              <button
                style={secondary}
                onClick={() => {
                  setQuery('');
                  setCategoryFilter('ALL');
                }}
              >
                Clear Search & Filters
              </button>
            )}
          </div>
        ) : (
          /* High-End Evidence Table */
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 840, fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', textAlign: 'left' }}>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>RECEIPT DOCUMENT</th>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>REQUISITION / BENEFICIARY</th>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>SUBSIDIARY</th>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>AMOUNT DISBURSED</th>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>UPLOADED</th>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>INTEGRITY SEAL</th>
                  <th style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 700 }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const req = r.disbursement?.request;
                  const payroll = r.disbursement?.payrollItem;
  return (
                    <tr
                      key={r.id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      {/* Document File Name */}
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 8,
                              background: '#eff6ff',
                              color: '#2563eb',
                              display: 'grid',
                              placeItems: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <FileText size={16} />
                          </div>
                          <div>
                            <strong style={{ display: 'block', color: '#0f172a', fontWeight: 700 }}>
                              {r.fileName}
                            </strong>
                            <span style={{ fontSize: 11, color: '#94a3b8' }}>
                              {r.mimeType || 'application/pdf'}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Request or Recipient */}
                      <td style={{ padding: '12px 14px' }}>
                        {req ? (
                          <div>
                            <strong style={{ display: 'block', color: '#0f172a' }}>{req.requestNumber}</strong>
                            <span style={{ fontSize: 11, color: '#64748b' }}>{req.title}</span>
                          </div>
                        ) : payroll ? (
                          <div>
                            <strong style={{ display: 'block', color: '#0f172a' }}>
                              {payroll.employee.legalName}
                            </strong>
                            <span style={{ fontSize: 11, color: '#64748b' }}>
                              Payroll · {payroll.batch?.period?.year}/{payroll.batch?.period?.month}
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: '#64748b' }}>Disbursement transfer</span>
                        )}
                      </td>

                      {/* Subsidiary */}
                      <td style={{ padding: '12px 14px', color: '#334155' }}>
                        {req?.subsidiary?.legalName || 'Group Treasury'}
                      </td>

                      {/* Amount */}
                      <td style={{ padding: '12px 14px' }}>
                        <strong style={{ color: '#0f172a', fontSize: 13 }}>
                          {fmt(r.disbursement?.amountMinor)}
                        </strong>
                        <span style={{ display: 'block', fontSize: 10, color: '#94a3b8' }}>
                          via {r.disbursement?.bankName || 'Bank Transfer'}
                        </span>
                      </td>

                      {/* Upload Date */}
                      <td style={{ padding: '12px 14px', color: '#64748b', whiteSpace: 'nowrap' }}>
                        {date(r.uploadedAt)}
                      </td>

                      {/* Hash Seal */}
                      <td style={{ padding: '12px 14px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '3px 8px',
                            borderRadius: 6,
                            background: '#ecfdf5',
                            color: '#059669',
                            fontSize: 11,
                            fontWeight: 700,
                            fontFamily: 'monospace',
                          }}
                          title={`SHA-256: ${r.sha256}`}
                        >
                          <ShieldCheck size={12} />
                          {r.sha256?.slice(0, 8)}…
                        </span>
                      </td>

                      {/* Action */}
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        <button
                          onClick={() => setSelectedReceipt(r)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 7,
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#0f172a',
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          Inspect <ExternalLink size={12} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modern Receipt Inspection Modal */}
      {selectedReceipt && (
        <div
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedReceipt(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            display: 'grid',
            placeItems: 'center',
            padding: 20,
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-modal-title"
            style={{
              width: 'min(640px, 100%)',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: '#ffffff',
              borderRadius: 16,
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            }}
          >
            {/* Modal Header */}
            <header
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 16,
                padding: '20px 24px',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: '#ffedd5',
                    color: '#ea580c',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Receipt size={20} />
                </div>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#ea580c', textTransform: 'uppercase' }}>
                    PAYMENT EVIDENCE DOSSIER
                  </span>
                  <h2 id="receipt-modal-title" style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 800, color: '#0f172a' }}>
                    {selectedReceipt.fileName}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  color: '#64748b',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </header>

            {/* Modal Body */}
            <div style={{ padding: 24, display: 'grid', gap: 18 }}>
              {/* Status Banner */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '12px 16px',
                  borderRadius: 10,
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  color: '#065f46',
                }}
              >
                <CheckCircle2 size={18} color="#059669" />
                <div style={{ fontSize: 12, lineHeight: 1.4 }}>
                  <strong>Verified Transaction Proof</strong>
                  <div style={{ fontSize: 11, color: '#047857' }}>
                    This receipt is immutably anchored to bank disbursement reference {selectedReceipt.disbursement?.externalReference}.
                  </div>
                </div>
              </div>

              {/* Transaction Key Details Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Disbursed Amount
                  </span>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#059669', marginTop: 4 }}>
                    {fmt(selectedReceipt.disbursement?.amountMinor)}
                  </div>
                </div>

                <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Bank & Channel
                  </span>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', marginTop: 6 }}>
                    {selectedReceipt.disbursement?.bankName || 'Direct Transfer'}
                  </div>
                </div>

                <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    External Reference
                  </span>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', marginTop: 6, fontFamily: 'monospace' }}>
                    {selectedReceipt.disbursement?.externalReference || '—'}
                  </div>
                </div>

                <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Payment Timestamp
                  </span>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginTop: 6 }}>
                    {date(selectedReceipt.disbursement?.paidAt)}
                  </div>
                </div>
              </div>

              {/* Linked Context Details */}
              <div style={{ padding: 14, borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: 10, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                  Linked Requisition / Beneficiary
                </span>
                <div style={{ marginTop: 6, fontSize: 13, color: '#0f172a' }}>
                  {selectedReceipt.disbursement?.request ? (
                    <>
                      <strong>{selectedReceipt.disbursement.request.requestNumber}</strong> — {selectedReceipt.disbursement.request.title}
                      <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                        Requested by {selectedReceipt.disbursement.request.requester.legalName} ({selectedReceipt.disbursement.request.subsidiary.legalName})
                      </div>
                    </>
                  ) : selectedReceipt.disbursement?.payrollItem ? (
                    <>
                      <strong>{selectedReceipt.disbursement.payrollItem.employee.legalName}</strong>
                      <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                        Executive/Staff Payroll Disbursement
                      </div>
                    </>
                  ) : (
                    'Direct Treasury Outflow'
                  )}
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8, borderTop: '1px solid #e2e8f0', paddingTop: 6 }}>
                  Disbursement recorded by: <strong>{selectedReceipt.disbursement?.recordedBy?.legalName || 'Treasury Admin'}</strong>
                </div>
              </div>

              {/* SHA-256 Fingerprint */}
              <div style={{ padding: 12, borderRadius: 8, background: '#f1f5f9', border: '1px solid #cbd5e1' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>
                    SHA-256 Cryptographic Fingerprint
                  </span>
                  <button
                    onClick={() => copyHash(selectedReceipt.sha256)}
                    style={{
                      border: 0,
                      background: 'transparent',
                      color: copiedHash ? '#059669' : '#2563eb',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {copiedHash ? '✓ Copied' : 'Copy Hash'}
                  </button>
                </div>
                <div
                  style={{
                    fontSize: 11,
                    fontFamily: 'monospace',
                    color: '#0f172a',
                    marginTop: 4,
                    wordBreak: 'break-all',
                    lineHeight: 1.4,
                  }}
                >
                  {selectedReceipt.sha256}
                </div>
              </div>

              {/* Actions Footer */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
                <button type="button" style={secondary} onClick={() => setSelectedReceipt(null)}>
                  Close
                </button>
                {selectedReceipt.fileAvailable ? (
                  <a
                    href={`/api/receipts/${selectedReceipt.id}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      ...primary,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      textDecoration: 'none',
                    }}
                    onClick={() => setNotice(`Opening ${selectedReceipt.fileName}...`)}
                  >
                    <ExternalLink size={14} /> Open Original Secure File
                  </a>
                ) : (
                  <button disabled style={{ ...secondary, opacity: 0.6 }}>
                    File Archive Offline
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

type EvidenceCase = Pick<AccountabilityCase,'id'|'status'|'dueAt'|'requiredDeliverables'|'request'> & { owner: AccountabilityCase['owner'] };

export function ProofDeliverablesModule({ setNotice }: { setNotice: (message: string) => void }) {
  const [cases,setCases]=useState<EvidenceCase[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [caseId,setCaseId]=useState('');const [file,setFile]=useState<File|null>(null);const [notes,setNotes]=useState('');const [saving,setSaving]=useState(false);
  const load=useCallback(async()=>{setLoading(true);setError('');try{await api('/api/accountability',{method:'POST'}).catch(()=>undefined);const data=await api<{cases:EvidenceCase[]}>('/api/accountability');setCases(data.cases.filter(c=>c.status!=='CLOSED'))}catch(e){setError(errorText(e))}finally{setLoading(false)}},[]);useEffect(()=>{void load()},[load]);
  const submit=async(e:FormEvent)=>{e.preventDefault();if(!caseId||!file)return;setSaving(true);const form=new FormData();form.set('caseId',caseId);form.set('notes',notes);form.set('file',file);try{await api('/api/accountability/evidence',{method:'POST',body:form});setNotice('Evidence submitted and the verifier has been notified.');setCaseId('');setFile(null);setNotes('');await load()}catch(e){setError(errorText(e))}finally{setSaving(false)}};
  return <><PageHeading eyebrow="STAFF SUBMISSIONS" title="Proof & deliverables" description="As the requester, attach invoices, waybills, completion evidence, or other deliverables after payment."/><section style={{...card,marginBottom:16}}><h2 style={{marginTop:0,fontSize:18}}>Submit evidence for your paid request</h2>{loading?<p>Loading your open requests…</p>:error?<StateMessage value={error} retry={()=>void load()}/>:cases.length===0?<p style={{color:'#7889a3'}}>You have no paid requests waiting for evidence.</p>:<form onSubmit={submit} style={{display:'grid',gap:12,maxWidth:760}}><label style={{fontWeight:700}}>Your request<select style={{...input,display:'block',marginTop:5}} required value={caseId} onChange={e=>setCaseId(e.target.value)}><option value="">Choose one of your paid requests…</option>{cases.map(c=><option key={c.id} value={c.id}>{c.request.requestNumber} · {c.request.title} · due {date(c.dueAt)}</option>)}</select></label>{caseId&&<p style={{margin:0,color:'#70819b'}}>Required: {cases.find(c=>c.id===caseId)?.requiredDeliverables}</p>}<label style={{fontWeight:700}}>Evidence file<input style={{...input,display:'block',marginTop:5}} required type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={e=>setFile(e.target.files?.[0]||null)}/><small style={{fontWeight:400,color:'#7d8ba1'}}>PDF or image, up to 10 MB.</small></label><label style={{fontWeight:700}}>Notes<textarea style={{...input,display:'block',marginTop:5,minHeight:78}} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Briefly explain what this file proves." maxLength={1000}/></label><div><button style={primary} disabled={saving||!file}>{saving?'Uploading…':'Submit evidence'}</button></div></form>}</section><section style={card}><h2 style={{marginTop:0,fontSize:18}}>Your requests awaiting close-out</h2>{cases.map(c=><div key={c.id} style={{padding:'12px 0',borderTop:'1px solid #e8edf4'}}><b>{c.request.requestNumber} · {c.request.title}</b><span style={{marginLeft:10,color:'#71819a'}}>{c.status.replaceAll('_',' ')} · {c.request.subsidiary.legalName}</span></div>)}</section></>;
}

type Task = { id: string; description: string; dueAt: string; status: string; responseNotes?: string | null; assignee: { id: string; legalName: string; role: string }; accountabilityCase?: { request: { requestNumber: string; title: string } } | null; channel?: { request: { requestNumber: string; title: string } } | null };
type StaffOption = { id: string; legalName: string; role: string };

export function FollowUpTasksModule({ setNotice }: { setNotice: (message: string) => void }) {
  const [tasks,setTasks]=useState<Task[]>([]);const [staff,setStaff]=useState<StaffOption[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [creating,setCreating]=useState(false);const [description,setDescription]=useState('');const [dueAt,setDueAt]=useState('');const [assigneeId,setAssigneeId]=useState('');const [saving,setSaving]=useState(false);const [filter,setFilter]=useState('OPEN');
  const load=useCallback(async()=>{setLoading(true);setError('');try{const [taskData,staffData]=await Promise.all([api<{tasks:Task[]}>('/api/tasks'),api<{employees:StaffOption[]}>('/api/staff')]);setTasks(taskData.tasks);setStaff(staffData.employees);if(!assigneeId)setAssigneeId(staffData.employees[0]?.id||'')}catch(e){setError(errorText(e))}finally{setLoading(false)}},[assigneeId]);useEffect(()=>{void load()},[load]);
  const save=async(e:FormEvent)=>{e.preventDefault();setSaving(true);try{await api('/api/tasks',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({description,dueAt:new Date(dueAt).toISOString(),assigneeId})});setCreating(false);setDescription('');setDueAt('');setNotice('Follow-up task assigned.');await load()}catch(e){setError(errorText(e))}finally{setSaving(false)}};
  const complete=async(task:Task)=>{try{await api(`/api/tasks/${task.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'COMPLETED'})});setNotice('Follow-up task completed.');await load()}catch(e){setError(errorText(e))}};
  const visible=tasks.filter(t=>filter==='ALL'||(filter==='OPEN'?t.status!=='COMPLETED':t.status===filter));
  return <><PageHeading eyebrow="ACCOUNTABILITY WORK QUEUE" title="Follow-up tasks" description="Assign and track evidence, clarification, and payment-confirmation follow-ups." action={<button style={primary} onClick={()=>setCreating(v=>!v)}>＋ New task</button>}/><div style={{display:'flex',gap:8,marginBottom:14}}>{['OPEN','OVERDUE','COMPLETED','ALL'].map(x=><button key={x} style={filter===x?primary:secondary} onClick={()=>setFilter(x)}>{x==='OPEN'?'Open':x==='ALL'?'All tasks':x.charAt(0)+x.slice(1).toLowerCase()}</button>)}<button style={{...secondary,marginLeft:'auto'}} onClick={()=>void load()}>↻ Refresh</button></div>{creating&&<form onSubmit={save} style={{...card,marginBottom:14,display:'grid',gridTemplateColumns:'2fr 1fr 1fr auto',gap:10,alignItems:'end'}}><label style={{fontWeight:700}}>Task<input style={{...input,display:'block',marginTop:5}} required value={description} onChange={e=>setDescription(e.target.value)} placeholder="e.g. Confirm delivery note"/></label><label style={{fontWeight:700}}>Due date<input style={{...input,display:'block',marginTop:5}} required type="date" value={dueAt} onChange={e=>setDueAt(e.target.value)}/></label><label style={{fontWeight:700}}>Assign to<select style={{...input,display:'block',marginTop:5}} value={assigneeId} onChange={e=>setAssigneeId(e.target.value)}>{staff.map(s=><option key={s.id} value={s.id}>{s.legalName} · {s.role}</option>)}</select></label><button style={primary} disabled={saving}>{saving?'Saving…':'Assign'}</button></form>}{loading?<p>Loading tasks…</p>:error?<StateMessage value={error} retry={()=>void load()}/>:<section style={card}>{visible.length===0?<p style={{color:'#7889a3'}}>No tasks in this queue.</p>:visible.map(t=>{const req=t.accountabilityCase?.request||t.channel?.request;const overdue=t.status!=='COMPLETED'&&new Date(t.dueAt)<new Date();return <div key={t.id} style={{display:'grid',gridTemplateColumns:'minmax(240px,2fr) 1fr 1fr 1fr auto',gap:12,alignItems:'center',padding:'13px 2px',borderBottom:'1px solid #e8edf4'}}><span><b>{t.description}</b><small style={{display:'block',marginTop:4,color:'#7d8ba1'}}>{req?`${req.requestNumber} · ${req.title}`:'General follow-up'}{t.responseNotes?` · ${t.responseNotes}`:''}</small></span><span>{t.assignee.legalName}<small style={{display:'block',color:'#8794a8'}}>{t.assignee.role}</small></span><span>{date(t.dueAt)}</span><b style={{color:overdue?'#b42318':t.status==='COMPLETED'?'#008567':'#9a6200'}}>{overdue?'OVERDUE':t.status}</b>{t.status!=='COMPLETED'&&<button style={secondary} onClick={()=>void complete(t)}>Mark complete</button>}</div>})}</section>}</>;
}

type Staff = {
  id: string;
  legalName: string;
  workEmail: string;
  role: string;
  status: string;
  employeeNumber: string;
  avatarUrl?: string | null;
  phone?: string | null;
  isOfflineStaff?: boolean;
  isAttendanceExempt?: boolean;
  kioskPin?: string | null;
  assignments: { subsidiary: { id?: string; legalName: string; code?: string }; department?: { name: string } | null; positionName: string }[];
  employmentAgreements: { compensations: { grossMinor: number; currency: string; recurrence: string; version: number; changeType?: string | null; changeReason?: string | null; effectiveFrom: string }[] }[];
  salaryChangeProposals?: {
    id: string;
    previousGrossMinor: number;
    proposedGrossMinor: number;
    changeType: string;
    reason: string;
    proposedByName: string;
    status: string;
    createdAt: string;
  }[];
};
type StaffDetail = {
  employee: {
    id: string;
    legalName: string;
    employeeNumber: string;
    role: string;
    status: string;
    avatarUrl?: string | null;
    workEmail: string;
    phone: string | null;
    isOfflineStaff?: boolean;
    isAttendanceExempt?: boolean;
    kioskPin?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    maritalStatus?: string | null;
    stateOfOrigin?: string | null;
    lga?: string | null;
    residentialAddress?: string | null;
    cityState?: string | null;
    highestEducation?: string | null;
    jobTitle?: string | null;
    employmentType?: string | null;
    resumptionDate?: string | null;
    workLocation?: string | null;
    staffGrade?: string | null;
    bankName?: string | null;
    accountNumber?: string | null;
    accountName?: string | null;
    salaryBankName?: string | null;
    salaryAccountNumber?: string | null;
    salaryAccountName?: string | null;
    nin?: string | null;
    bvn?: string | null;
    nextOfKinName?: string | null;
    nextOfKinPhone?: string | null;
    nextOfKinRelationship?: string | null;
    nextOfKinAddress?: string | null;
    assignment: { positionName: string; subsidiaryName: string; departmentName: string | null; startsOn: string } | null;
    employment: { agreementType: string; paymentModel: string; startDate: string; endDate: string | null } | null;
    salary: { grossMinor: number; grossFormatted: string; recurrence: string; version: number; changeReason: string | null } | null;
    pendingSalaryProposal?: {
      id: string;
      previousGrossFormatted: string;
      proposedGrossFormatted: string;
      proposedGrossMinor: number;
      changeType: string;
      reason: string;
      proposedByName: string;
      createdAt: string;
    } | null;
  };
  payrollHistory: {
    id: string;
    periodName: string;
    grossFormatted: string;
    deductionsFormatted: string;
    netFormatted: string;
    paymentStatus: string;
    paidAt: string | null;
    bankName: string | null;
    reference: string | null;
    receipt: { fileName: string; fileUrl: string } | null;
    confirmation: { decision: string; note: string | null; confirmedAt: string } | null;
  }[];
  requestHistory?: {
    id: string;
    requestNumber: string;
    title: string;
    amountFormatted: string;
    amountMinor: number;
    currency: string;
    status: string;
    subsidiaryName: string;
    createdAt: string;
    isPaid: boolean;
  }[];
  permissions: { canEditSalary: boolean; canApproveSalary?: boolean };
};

const getStaffRoleDisplay = (r: string) => {
  if (r === 'SYSTEM_ADMIN' || r === 'SUPER_ADMIN') return 'Super admin';
  if (r === 'GMD') return 'The Group Managing Director';
  if (r === 'STAFF') return 'Staff';
  return r;
};

export const ALL_INDIVIDUAL_FIELDS = [
  // 1. Identity & Official Documents
  { key: 'avatarUrl', label: '📷 Passport Photograph', desc: 'Upload clear, recent passport photograph', group: 'Identity & Legal' },
  { key: 'nin', label: '🪪 National Identity Number (NIN)', desc: '11-digit verified identity number', group: 'Identity & Legal' },
  { key: 'bvn', label: '🛡️ Bank Verification Number (BVN)', desc: '11-digit BVN identity number', group: 'Identity & Legal' },
  { key: 'dateOfBirth', label: '🎂 Date of Birth', desc: 'Formal statutory date of birth record', group: 'Identity & Legal' },
  { key: 'gender', label: '👤 Gender', desc: 'Biological sex / gender designation', group: 'Identity & Legal' },
  { key: 'maritalStatus', label: '💍 Marital Status', desc: 'Single, Married, Divorced, or Widowed', group: 'Identity & Legal' },
  { key: 'stateOfOrigin', label: '🗺️ State of Origin', desc: 'Nigerian state of origin', group: 'Identity & Legal' },
  { key: 'lga', label: '📍 LGA of Origin', desc: 'Local Government Area of origin', group: 'Identity & Legal' },
  { key: 'highestEducation', label: '🎓 Highest Education Level', desc: 'Highest educational qualification', group: 'Identity & Legal' },

  // 2. Contact & Address
  { key: 'phone', label: '📞 Personal Phone Number', desc: 'Primary active mobile phone number', group: 'Contact & Residence' },
  { key: 'residentialAddress', label: '🏠 Residential Street Address', desc: 'Physical home residential address', group: 'Contact & Residence' },
  { key: 'cityState', label: '🏙️ City & State of Residence', desc: 'City and state of residence', group: 'Contact & Residence' },

  // 3. Disbursement Banking
  { key: 'bankName', label: '🏦 Disbursement Bank Name', desc: 'Bank for expense & advance disbursements', group: 'Disbursement Banking' },
  { key: 'accountNumber', label: '💳 Disbursement Account Number', desc: '10-digit NUBAN disbursement account', group: 'Disbursement Banking' },
  { key: 'accountName', label: '📝 Disbursement Account Holder Name', desc: 'Matching legal account name', group: 'Disbursement Banking' },

  // 4. Dedicated Salary Banking
  { key: 'salaryBankName', label: '💼 Dedicated Salary Bank Name', desc: 'Dedicated bank for payroll transfers', group: 'Salary Banking' },
  { key: 'salaryAccountNumber', label: '🔢 Dedicated Salary Account Number', desc: '10-digit payroll account number', group: 'Salary Banking' },
  { key: 'salaryAccountName', label: '🏷️ Dedicated Salary Account Name', desc: 'Legal name on payroll account', group: 'Salary Banking' },

  // 5. Next of Kin Records
  { key: 'nextOfKinName', label: '👥 Next of Kin Full Name', desc: 'Full legal name of next of kin', group: 'Next of Kin' },
  { key: 'nextOfKinPhone', label: '📱 Next of Kin Phone Number', desc: 'Emergency contact phone number', group: 'Next of Kin' },
  { key: 'nextOfKinRelationship', label: '🤝 Next of Kin Relationship', desc: 'Relationship (Spouse, Sibling, Child, etc.)', group: 'Next of Kin' },
  { key: 'nextOfKinAddress', label: '🏡 Next of Kin Residential Address', desc: 'Physical address of next of kin', group: 'Next of Kin' },

  // 6. Security
  { key: 'securityPin', label: '🔒 4-Digit Security PIN', desc: '4-digit quick unlock and approval PIN', group: 'Security' },
];

const RESCUE_CANDIDATE_FILES = new Set([
  'file-1793643941756-d1d53987.jpeg',
  'file-1793652449972-591775f2.jpeg',
  'file-1793694029227-9cfd3852.jpg',
  'file-1793711827603-8b8c7f74.jpg',
]);
const rescuedInSession = new Set<string>();

function StaffAvatarPhoto({ name, url }: { name: string; url?: string | null }) {
  const [retryCount, setRetryCount] = useState(0);
  const initials = name && name.trim().length > 0 ? name.trim().slice(0, 2).toUpperCase() : 'ST';

  useEffect(() => {
    setRetryCount(0);
  }, [url]);

  const cleanUrl = url && retryCount < 3
    ? (() => {
        const base = url.startsWith('/')
          ? url
          : url
              .replace('https://pink-horse-318730.hostingersite.com', '')
              .replace('https://bemserp.work', '');
        if (retryCount === 0) {
          return base;
        }
        const sep = base.includes('?') ? '&' : '?';
        return retryCount === 1 ? `${base}${sep}v=2` : `${base}${sep}v=3&r=${retryCount}`;
      })()
    : null;

  const handleImageLoad = (img: HTMLImageElement) => {
    if (!url) return;
    const filename = url.split('?')[0].split('/').pop() || '';
    if (!RESCUE_CANDIDATE_FILES.has(filename) || rescuedInSession.has(filename)) return;
    rescuedInSession.add(filename);
    try {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h) return;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: dataUrl, preserveFilename: filename }),
      }).catch(() => {});
    } catch {
      // Ignore canvas cross-origin or browser security errors
    }
  };

  if (cleanUrl) {
  return (
      <img
        key={cleanUrl}
        src={cleanUrl}
        alt={name || 'Staff avatar'}
        onLoad={(e) => handleImageLoad(e.currentTarget)}
        onError={() => setRetryCount((c) => c + 1)}
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
      />
    );
  }
  return <span>{initials}</span>;
}

export function StaffProfilesModule({ setNotice, onNavigate, scope }: { setNotice: (message: string) => void; onNavigate?: (tab: string) => void; scope?: string }) {
  const [rows, setRows] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [subsidiaryFilter, setSubsidiaryFilter] = useState('ALL');

  const [selected, setSelected] = useState<StaffDetail | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [dossierEmployeeId, setDossierEmployeeId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [salaryType, setSalaryType] = useState<'SET_EXACT' | 'ADDITION' | 'DEDUCTION' | 'REMOVE_FROM_PAYROLL'>('SET_EXACT');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [modalTab, setModalTab] = useState<'dossier' | 'payroll' | 'requests'>('dossier');

  // Admin-triggered update request state
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [reqFields, setReqFields] = useState<string[]>(['avatarUrl']);
  const [reqInstructions, setReqInstructions] = useState('');
  const [triggeringUpdate, setTriggeringUpdate] = useState(false);

  // Offline Staff Registration & Role state
  const [currentUserRole, setCurrentUserRole] = useState<string>('GMD');
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [orgsList, setOrgsList] = useState<{ id: string; legalName: string; name?: string; code: string }[]>([]);
  const [deptsList, setDeptsList] = useState<{ id: string; name: string; organizationId: string }[]>([]);
  const [offlineBanks, setOfflineBanks] = useState<{ code: string; name: string }[]>([]);
  const [offlineBanksLoading, setOfflineBanksLoading] = useState(false);
  const [offlineBankResolving, setOfflineBankResolving] = useState(false);
  const [offlineBankError, setOfflineBankError] = useState<string | null>(null);
  const [offlineBankVerified, setOfflineBankVerified] = useState<{
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
  } | null>(null);
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const [offlineSaving, setOfflineSaving] = useState(false);
  const [offlineForm, setOfflineForm] = useState({
    legalName: '',
    phone: '',
    gender: 'MALE',
    subsidiaryId: '',
    departmentId: '',
    jobTitle: '',
    employmentType: 'FULL_TIME',
    staffGrade: 'General Staff',
    residentialAddress: '',
    cityState: '',
    nextOfKinName: '',
    nextOfKinPhone: '',
    nextOfKinRelationship: 'Spouse',
    bankCode: '',
    bankName: '',
    accountNumber: '',
    accountName: '',
    proposedSalary: '',
    kioskPin: '',
    avatarUrl: '',
  });

  // Corporate Placement Editing State
  const [editingCorporate, setEditingCorporate] = useState(false);
  const [corporateSaving, setCorporateSaving] = useState(false);
  const [corpForm, setCorpForm] = useState({
    positionName: '',
    subsidiaryId: '',
    departmentId: '',
    employmentType: 'FULL_TIME',
    staffGrade: '',
    workLocation: '',
    resumptionDate: '',
  });

  const loadOrgAndDeptLookups = useCallback(() => {
    fetch('/api/organizations', { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => {
        const rawList = Array.isArray(d?.organizations) ? d.organizations : [];
        const list = rawList.map((o: any) => ({
          id: String(o.id),
          legalName: String(o.legalName || o.name || ''),
          name: String(o.name || o.legalName || ''),
          code: String(o.code || ''),
        }));
        setOrgsList(list);
        if (list.length > 0) {
          setOfflineForm((prev) => ({
            ...prev,
            subsidiaryId: prev.subsidiaryId && list.some((o: any) => o.id === prev.subsidiaryId) ? prev.subsidiaryId : list[0].id,
          }));
        }
      })
      .catch(() => {});
    fetch('/api/departments', { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.departments)) setDeptsList(d.departments);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch('/api/auth/session', { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => {
        if (d?.user?.role) setCurrentUserRole(d.user.role);
      })
      .catch(() => {});
    loadOrgAndDeptLookups();
  }, [loadOrgAndDeptLookups]);

  useEffect(() => {
    if (!offlineModalOpen) return;
    if (orgsList.length === 0 || deptsList.length === 0) {
      loadOrgAndDeptLookups();
    }
    if (offlineBanks.length > 0 || offlineBanksLoading) return;
    setOfflineBanksLoading(true);
    fetch('/api/wallet/banks', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('wallet-banks-unavailable'))))
      .then((d) => {
        if (Array.isArray(d?.banks) && d.banks.length > 0) {
          setOfflineBanks(d.banks);
          return;
        }
        return fetch('/api/banking/banks', { credentials: 'include' })
          .then((r) => r.json())
          .then((fallback) => {
            if (Array.isArray(fallback?.banks)) setOfflineBanks(fallback.banks);
          });
      })
      .catch(() =>
        fetch('/api/banking/banks', { credentials: 'include' })
          .then((r) => r.json())
          .then((fallback) => {
            if (Array.isArray(fallback?.banks)) setOfflineBanks(fallback.banks);
          })
          .catch(() => {})
      )
      .finally(() => setOfflineBanksLoading(false));
  }, [offlineModalOpen, orgsList.length, deptsList.length, offlineBanks.length, offlineBanksLoading, loadOrgAndDeptLookups]);

  const verifyOfflineBankAccount = useCallback(
    async (bankCode: string, accountNumber: string, bankName: string) => {
      if (!bankCode || !/^\d{10}$/.test(accountNumber)) {
        setOfflineBankVerified(null);
        setOfflineBankError(null);
        return;
      }
      setOfflineBankResolving(true);
      setOfflineBankError(null);
      setOfflineBankVerified(null);
      try {
        const res = await fetch(
          `/api/wallet/banks/resolve?accountNumber=${encodeURIComponent(accountNumber)}&bankCode=${encodeURIComponent(bankCode)}`,
          { credentials: 'include' }
        );
        const data = await res.json();
        if (!res.ok || !data?.accountName) {
          throw new Error(data?.error || data?.message || 'Could not verify this bank account with Monnify.');
        }
        const resolvedName = String(data.accountName).trim();
        setOfflineBankVerified({
          bankCode,
          bankName,
          accountNumber,
          accountName: resolvedName,
        });
        setOfflineForm((prev) => ({
          ...prev,
          accountName: resolvedName,
        }));
      } catch (err: any) {
        setOfflineBankVerified(null);
        setOfflineBankError(err?.message || 'Could not verify this bank account with Monnify.');
        setOfflineForm((prev) => ({
          ...prev,
          accountName: '',
        }));
      } finally {
        setOfflineBankResolving(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!offlineModalOpen) return;
    if (!offlineForm.bankCode || !/^\d{10}$/.test(offlineForm.accountNumber)) {
      setOfflineBankVerified(null);
      setOfflineBankError(null);
      return;
    }
    if (
      offlineBankVerified &&
      offlineBankVerified.bankCode === offlineForm.bankCode &&
      offlineBankVerified.accountNumber === offlineForm.accountNumber
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void verifyOfflineBankAccount(offlineForm.bankCode, offlineForm.accountNumber, offlineForm.bankName);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    offlineModalOpen,
    offlineForm.bankCode,
    offlineForm.bankName,
    offlineForm.accountNumber,
    offlineBankVerified,
    verifyOfflineBankAccount,
  ]);

  const submitOfflineStaff = async (e: FormEvent) => {
    e.preventDefault();
    setOfflineError(null);
    if (
      !offlineBankVerified ||
      offlineBankVerified.bankCode !== offlineForm.bankCode ||
      offlineBankVerified.accountNumber !== offlineForm.accountNumber
    ) {
      setOfflineError('Please select a bank and verify the 10-digit account number with Monnify before enrolling.');
      return;
    }
    setOfflineSaving(true);
    setError('');
    try {
      const res = await fetch('/api/staff/offline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...offlineForm,
          bankCode: offlineBankVerified.bankCode,
          bankName: offlineBankVerified.bankName || offlineForm.bankName,
          accountNumber: offlineBankVerified.accountNumber,
          accountName: offlineBankVerified.accountName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not register offline staff.');
      setNotice(data.message || 'Offline staff registered.');
      setOfflineModalOpen(false);
      setOfflineBankVerified(null);
      setOfflineBankError(null);
      setOfflineError(null);
      setOfflineForm((prev) => ({
        ...prev,
        legalName: '',
        phone: '',
        jobTitle: '',
        residentialAddress: '',
        cityState: '',
        nextOfKinName: '',
        nextOfKinPhone: '',
        bankCode: '',
        bankName: '',
        accountNumber: '',
        accountName: '',
        proposedSalary: '',
        kioskPin: '',
        avatarUrl: '',
      }));
      await load();
    } catch (err: any) {
      setOfflineError(err.message || 'Could not register offline staff.');
      setError(err.message || 'Could not register offline staff.');
    } finally {
      setOfflineSaving(false);
    }
  };


  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const param = scope && scope !== 'ALL' ? `?orgId=${encodeURIComponent(scope)}` : '';
      const data = await api<{ employees: Staff[] }>(`/api/staff${param}`);
      setRows(data.employees || []);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = async (id: string) => {
    setSelectedId(id);
    setDetailLoading(true);
    setSelected(null);
    setModalTab('dossier');
    setEditingCorporate(false);
    try {
      setSelected(await api<StaffDetail>(`/api/payroll/staff/${encodeURIComponent(id)}`));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setDetailLoading(false);
    }
  };

  const startEditCorporate = () => {
    if (!selected) return;
    const emp = selected.employee;
    const asg = emp.assignment as any;
    const matchedSub = orgsList.find((o) => o.legalName === asg?.subsidiaryName || o.id === asg?.subsidiaryId);
    const subId = asg?.subsidiaryId || matchedSub?.id || (orgsList[0]?.id || '');
    const matchedDept = deptsList.find((d) => d.name === asg?.departmentName || d.id === asg?.departmentId);
    const deptId = asg?.departmentId || matchedDept?.id || '';

    setCorpForm({
      positionName: asg?.positionName || emp.jobTitle || '',
      subsidiaryId: subId,
      departmentId: deptId,
      employmentType: emp.employmentType || emp.employment?.agreementType || 'FULL_TIME',
      staffGrade: emp.staffGrade || '',
      workLocation: emp.workLocation || '',
      resumptionDate: emp.resumptionDate ? new Date(emp.resumptionDate).toISOString().slice(0, 10) : '',
    });
    setEditingCorporate(true);
  };

  const saveCorporatePlacement = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setCorporateSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/employees/${selected.employee.id}/corporate`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(corpForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update company placement details.');
      setNotice(data.message || 'Staff corporate placement updated.');
      setEditingCorporate(false);
      await open(selected.employee.id);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to update corporate placement details.');
    } finally {
      setCorporateSaving(false);
    }
  };

  const changeSalary = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await api<{ message: string; newGrossFormatted?: string; proposedGrossFormatted?: string; pendingApproval?: boolean }>(`/api/staff/${selectedId}/salary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ changeType: salaryType, amount, reason: reason.trim() || 'Executive salary review and update' }),
      });
      setNotice(
        data.pendingApproval
          ? `${data.message} Proposed gross: ${data.proposedGrossFormatted}.`
          : `${data.message} New gross: ${data.newGrossFormatted}.`
      );
      setAmount('');
      setReason('');
      await Promise.all([load(), open(selectedId)]);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const toggleStaffStatus = async (employeeId: string, currentStatus: string, name: string) => {
    const nextStatus = currentStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    const confirmPrompt = nextStatus === 'SUSPENDED'
      ? `Are you sure you want to SUSPEND ${name}?\n\nThey will be blocked from logging into the staff app and cannot mark attendance.`
      : `Reactivate staff account for ${name}?`;
    if (!window.confirm(confirmPrompt)) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/employees/${encodeURIComponent(employeeId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update status.');
      setNotice(data.message);
      await Promise.all([load(), selectedId ? open(selectedId) : Promise.resolve()]);
    } catch (e: any) {
      setError(e.message || 'Error updating status.');
    } finally {
      setSaving(false);
    }
  };

  const toggleAttendanceExemption = async (employeeId: string, exempt: boolean, name: string) => {
    const confirmPrompt = exempt
      ? `Remove ${name} from attendance signing?\n\nThey will no longer appear in the daily attendance list and will NOT be flagged as absent.`
      : `Require ${name} to sign daily attendance?`;
    if (!window.confirm(confirmPrompt)) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/employees/${encodeURIComponent(employeeId)}/attendance-exemption`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ isAttendanceExempt: exempt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update attendance exemption.');
      setNotice(data.message || (exempt ? `${name} is now exempt from attendance.` : `${name} now requires attendance.`));
      await Promise.all([load(), open(employeeId)]);
    } catch (e: any) {
      setError(e.message || 'Error updating attendance exemption.');
    } finally {
      setSaving(false);
    }
  };

  const toggleSalaryExemption = async (employeeId: string, currentlyExempt: boolean, name: string) => {
    if (currentlyExempt) {
      setModalTab('payroll');
      setSalaryType('SET_EXACT');
      setTimeout(() => {
        document.getElementById('staff-salary-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      setNotice(`Enter the monthly gross salary below to re-enroll ${name} on salary payroll.`);
      return;
    }
    const confirmPrompt = `Exempt ${name} from monthly salary payroll?\n\nTheir recurring salary will be set to ₦0 and they will be removed from all unpaid payroll batches.`;
    if (!window.confirm(confirmPrompt)) return;
    setSaving(true);
    try {
      const data = await api<{ message: string }>(`/api/staff/${encodeURIComponent(employeeId)}/salary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          changeType: 'REMOVE_FROM_PAYROLL',
          amount: 0,
          reason: `Salary payroll exemption enabled for ${name}`,
        }),
      });
      setNotice(data.message || `${name} is now exempt from salary payroll.`);
      await Promise.all([load(), open(employeeId)]);
    } catch (e: any) {
      setError(errorText(e) || 'Error updating salary exemption.');
    } finally {
      setSaving(false);
    }
  };

  const deleteStaffAccount = async (employeeId: string, name: string) => {
    if (!window.confirm(`⚠️ PERMANENT ACTION:\nAre you sure you want to permanently delete the staff account for "${name}"?\n\nThis will remove their profile and credentials.`)) {
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/employees/${encodeURIComponent(employeeId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete account.');
      setNotice(data.message);
      setSelected(null);
      setSelectedId('');
      await load();
    } catch (e: any) {
      setError(e.message || 'Error deleting account.');
    } finally {
      setSaving(false);
    }
  };

  const submitUpdateRequest = async () => {
    if (!selected) return;
    if (reqFields.length === 0) {
      alert('Please select at least one field to request.');
      return;
    }
    setTriggeringUpdate(true);
    try {
      const res = await fetch(`/api/admin/employees/${selected.employee.id}/request-update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestedFields: reqFields,
          instructions: reqInstructions,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to trigger update request');
      setNotice(`✓ Update request triggered for ${selected.employee.legalName}. They will be prompted on next login.`);
      setUpdateModalOpen(false);
      setReqInstructions('');
    } catch (err: any) {
      alert(err.message || 'Error triggering update request');
    } finally {
      setTriggeringUpdate(false);
    }
  };

  // Derive unique subsidiaries for filtering
  const uniqueSubsidiaries = useMemo(() => {
    const subs = new Set<string>();
    rows.forEach((s) => {
      s.assignments?.forEach((a) => {
        if (a.subsidiary?.legalName) subs.add(a.subsidiary.legalName);
      });
    });
    return Array.from(subs);
  }, [rows]);

  // Filtered dataset
  const filtered = useMemo(() => {
    return rows.filter((s) => {
      const q = query.toLowerCase().trim();
      const matchQuery =
        !q ||
        s.legalName.toLowerCase().includes(q) ||
        s.workEmail.toLowerCase().includes(q) ||
        s.employeeNumber.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q) ||
        s.assignments?.some(
          (a) =>
            a.positionName?.toLowerCase().includes(q) ||
            a.subsidiary?.legalName?.toLowerCase().includes(q) ||
            a.department?.name?.toLowerCase().includes(q)
        );

      const matchRole = roleFilter === 'ALL' || s.role === roleFilter;
      const matchStatus = statusFilter === 'ALL' || s.status === statusFilter;
      const matchSubsidiary =
        subsidiaryFilter === 'ALL' ||
        s.assignments?.some((a) => a.subsidiary?.legalName === subsidiaryFilter);

      return matchQuery && matchRole && matchStatus && matchSubsidiary;
    });
  }, [rows, query, roleFilter, statusFilter, subsidiaryFilter]);

  const activeCount = rows.filter((s) => s.status === 'ACTIVE').length;
  const payrollCount = rows.filter((s) => s.employmentAgreements?.[0]?.compensations?.length).length;

  if (dossierEmployeeId) {
    return <EmployeeDossierView employeeId={dossierEmployeeId} onBack={() => setDossierEmployeeId(null)} />;
  }

  return (
    <div data-ai-domain="hr" style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0, paddingBottom: 24 }}>
      {/* 1. Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--brand-primary, #0d8a70)', fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 4 }}>
            <Users size={14} /> GROUP DIRECTORY &amp; HUMAN CAPITAL
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: '#0f172a', margin: '2px 0 6px 0', letterSpacing: '-0.02em' }}>
            Staff Profiles &amp; Governance Directory
          </h1>
          <p style={{ color: '#64748b', fontSize: 13, margin: 0, lineHeight: 1.5 }}>
            Review staff assignments, compensation packages, banking verification, and active payroll records across group subsidiaries.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '9px 14px',
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              background: '#ffffff',
              color: '#334155',
              fontSize: 12.5,
              fontWeight: 650,
              cursor: loading ? 'not-allowed' : 'pointer',
              boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
            }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setOfflineModalOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 16px',
              borderRadius: 8,
              border: '1px solid #0d9488',
              background: '#f0fdfa',
              color: '#0f766e',
              fontSize: 12.5,
              fontWeight: 750,
              cursor: 'pointer',
              boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
            }}
          >
            <Users size={15} color="#0f766e" />
            <span>＋ Register Offline / Field Staff</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onNavigate) onNavigate('Admin onboarding');
              else if (typeof window !== 'undefined') window.location.search = '?tab=Admin+onboarding';
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 18px',
              borderRadius: 8,
              border: 'none',
              background: 'var(--brand-gradient, var(--brand-primary, #0d8a70))',
              color: '#ffffff',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 3px 12px var(--brand-shadow-color, rgba(0, 0, 0, 0.28))',
            }}
          >
            <ShieldCheck size={15} color="#ffffff" />
            <span>Admin Onboarding &amp; Invites →</span>
          </button>
        </div>
      </div>


      {error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, color: '#991b1b', fontSize: 13 }}>
          <ShieldAlert size={18} />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', fontWeight: 700 }}
          >
            ×
          </button>
        </div>
      )}

      {/* 2. Top Executive KPI Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
        {/* Card 1: Total Group Workforce (Hero Gradient Card) */}
        <div
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
            borderRadius: 14,
            padding: '18px 20px',
            color: '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: '0 4px 14px rgba(15, 23, 42, 0.12)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: '#cbd5e1', textTransform: 'uppercase' }}>
              Total Group Workforce
            </span>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(255,255,255,0.1)', display: 'grid', placeItems: 'center', color: '#fed7aa' }}>
              <Users size={16} />
            </div>
          </div>
          <div style={{ margin: '14px 0 6px 0' }}>
            <strong style={{ fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1 }}>
              {rows.length}
            </strong>
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>
            Enrolled staff across all subsidiaries
          </div>
        </div>

        {/* Card 2: Active Verified Accounts */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: 14,
            padding: '18px 20px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: '#64748b', textTransform: 'uppercase' }}>
              Active Login Accounts
            </span>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#f0fdf4', display: 'grid', placeItems: 'center', color: '#16a34a' }}>
              <UserCheck size={16} />
            </div>
          </div>
          <div style={{ margin: '14px 0 6px 0' }}>
            <strong style={{ fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', color: '#0f172a', lineHeight: 1 }}>
              {activeCount}
            </strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#15803d', background: '#dcfce7', padding: '2px 8px', borderRadius: 4 }}>
              Active &amp; Cleared
            </span>
            <span style={{ fontSize: 11, color: '#64748b' }}>attendance &amp; portal</span>
          </div>
        </div>

        {/* Card 3: Payroll Structures */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: 14,
            padding: '18px 20px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: '#64748b', textTransform: 'uppercase' }}>
              Salary Agreements
            </span>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--brand-tint, rgba(13, 138, 112, 0.1))', display: 'grid', placeItems: 'center', color: 'var(--brand-primary, #0d8a70)' }}>
              <Wallet size={16} />
            </div>
          </div>
          <div style={{ margin: '14px 0 6px 0' }}>
            <strong style={{ fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', color: '#0f172a', lineHeight: 1 }}>
              {payrollCount}
            </strong>
          </div>
          <div style={{ fontSize: 11, color: '#64748b' }}>
            Configured compensation packages
          </div>
        </div>

        {/* Card 4: Operating Subsidiaries */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: 14,
            padding: '18px 20px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: '#64748b', textTransform: 'uppercase' }}>
              Operating Divisions
            </span>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#eff6ff', display: 'grid', placeItems: 'center', color: '#2563eb' }}>
              <Building2 size={16} />
            </div>
          </div>
          <div style={{ margin: '14px 0 6px 0' }}>
            <strong style={{ fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', color: '#0f172a', lineHeight: 1 }}>
              {uniqueSubsidiaries.length || 1}
            </strong>
          </div>
          <div style={{ fontSize: 11, color: '#64748b' }}>
            Entities with staff assignments
          </div>
        </div>
      </div>

      {/* 3. Search & Filter Bar */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 12,
          padding: '14px 18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 280px', minWidth: 240 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            placeholder="Search by staff name, employee ID, email, role, or title..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 12px 8px 34px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              fontSize: 12.5,
              background: '#ffffff',
              color: '#0f172a',
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {uniqueSubsidiaries.length > 1 && (
            <select
              value={subsidiaryFilter}
              onChange={(e) => setSubsidiaryFilter(e.target.value)}
              style={{
                padding: '7px 12px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: 12.5,
                background: '#ffffff',
                color: '#334155',
                fontWeight: 600,
              }}
            >
              <option value="ALL">All Subsidiaries</option>
              {uniqueSubsidiaries.map((sub) => (
                <option key={sub} value={sub}>{sub}</option>
              ))}
            </select>
          )}

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            style={{
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              fontSize: 12.5,
              background: '#ffffff',
              color: '#334155',
              fontWeight: 600,
            }}
          >
            <option value="ALL">All Roles</option>
            <option value="STAFF">Staff</option>
            <option value="GMD">The Group Managing Director</option>
            <option value="SYSTEM_ADMIN">Super admin</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              fontSize: 12.5,
              background: '#ffffff',
              color: '#334155',
              fontWeight: 600,
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Accounts</option>
            <option value="SUSPENDED">Suspended Accounts</option>
          </select>

          {(query || roleFilter !== 'ALL' || statusFilter !== 'ALL' || subsidiaryFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setRoleFilter('ALL');
                setStatusFilter('ALL');
                setSubsidiaryFilter('ALL');
              }}
              style={{
                border: 'none',
                background: '#f1f5f9',
                color: '#475569',
                padding: '7px 12px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* 4. Staff Directory Cards */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {loading ? (
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '48px 24px', textAlign: 'center' }}>
            <RefreshCw size={24} className="animate-spin" style={{ color: '#ea580c', margin: '0 auto 12px auto' }} />
            <p style={{ color: '#64748b', fontSize: 13, margin: 0 }}>Loading staff directory records...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '48px 24px', textAlign: 'center' }}>
            <Users size={32} style={{ color: '#94a3b8', margin: '0 auto 12px auto' }} />
            <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0f172a', margin: '0 0 6px 0' }}>No staff match your criteria</h3>
            <p style={{ color: '#64748b', fontSize: 13, margin: '0 0 14px 0' }}>Try adjusting your search terms or filters.</p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setRoleFilter('ALL');
                setStatusFilter('ALL');
                setSubsidiaryFilter('ALL');
              }}
              style={{ padding: '7px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12.5, fontWeight: 650, cursor: 'pointer', color: '#334155' }}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          filtered.map((s) => {
            const comp = s.employmentAgreements?.[0]?.compensations?.[0];
            const primaryAssignment = s.assignments?.[0];
  return (
              <div
                key={s.id}
                onClick={() => void open(s.id)}
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 12,
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 16,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {/* Left: Avatar + Primary Name & ID */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 260, flex: '1 1 260px' }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background: s.role === 'GMD' ? '#fff7ed' : '#f8fafc',
                      border: s.role === 'GMD' ? '1px solid #fed7aa' : '1px solid #cbd5e1',
                      color: s.role === 'GMD' ? '#ea580c' : '#334155',
                      fontWeight: 800,
                      fontSize: 14,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      overflow: 'hidden',
                    }}
                  >
                    <StaffAvatarPhoto name={s.legalName} url={s.avatarUrl} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15, color: '#0f172a' }}>{s.legalName}</strong>
                      <span
                        style={{
                          background: '#f1f5f9',
                          border: '1px solid #cbd5e1',
                          borderRadius: 4,
                          padding: '1px 6px',
                          fontSize: 11,
                          fontWeight: 700,
                          fontFamily: 'monospace',
                          color: '#334155',
                        }}
                      >
                        {s.employeeNumber}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '1px 7px',
                          borderRadius: 4,
                          background: s.role === 'GMD' ? '#ea580c' : '#e2e8f0',
                          color: s.role === 'GMD' ? '#ffffff' : '#334155',
                        }}
                      >
                        {getStaffRoleDisplay(s.role)}
                      </span>
                      {s.isOfflineStaff && (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 750,
                            padding: '1px 7px',
                            borderRadius: 4,
                            background: '#f0fdfa',
                            border: '1px solid #99f6e4',
                            color: '#0f766e',
                          }}
                        >
                          📵 Offline Staff{s.kioskPin ? ` · PIN: ${s.kioskPin}` : ''}
                        </span>
                      )}
                      {(s.salaryChangeProposals?.length || 0) > 0 && (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 750,
                            padding: '1px 7px',
                            borderRadius: 4,
                            background: '#fef3c7',
                            border: '1px solid #fde68a',
                            color: '#b45309',
                          }}
                        >
                          ⏳ Proposed: {fmt(s.salaryChangeProposals![0].proposedGrossMinor)}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 3 }}>
                      {s.isOfflineStaff ? 'No smartphone / Offline Kiosk Enrollment' : s.workEmail} {s.phone ? `· ${s.phone}` : ''}
                    </div>
                  </div>
                </div>

                {/* Middle: Subsidiary & Position Placement */}
                <div style={{ minWidth: 200, flex: '1 1 200px' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Briefcase size={13} color="var(--brand-primary, #0d8a70)" />
                    <span>{primaryAssignment?.positionName || primaryAssignment?.department?.name || 'General Staff'}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Building2 size={12} />
                    <span>
                      {Array.from(
                        new Set(
                          (s.assignments || [])
                            .map((a) => a.subsidiary?.legalName)
                            .filter((n): n is string => Boolean(n && n.trim()))
                        )
                      ).join(' · ') || 'BEMS Conglomerate'}
                    </span>
                  </div>
                </div>

                {/* Right: Salary, Status, & View Action */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 13, fontWeight: 750, color: '#0f172a' }}>
                      {comp ? (
                        Number(comp.grossMinor) === 0 ? (
                          <span style={{ color: '#b45309', fontSize: 12, fontWeight: 750 }}>Salary Exempt (₦0)</span>
                        ) : (
                          fmt(comp.grossMinor)
                        )
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: 12 }}>No salary set</span>
                      )}
                    </div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Monthly Gross
                    </div>
                    {(s as any).upcomingCompensation && (
                      <div
                        style={{
                          marginTop: 3,
                          fontSize: 10,
                          fontWeight: 750,
                          color: '#b45309',
                          background: '#fef3c7',
                          border: '1px solid #fde68a',
                          padding: '1px 6px',
                          borderRadius: 4,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 3,
                        }}
                        title={`Scheduled from ${new Date((s as any).upcomingCompensation.effectiveFrom).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}: ${(s as any).upcomingCompensation.changeReason || 'Adjusted salary'}`}
                      >
                        <span>Next month: {fmt((s as any).upcomingCompensation.grossMinor)}</span>
                      </div>
                    )}
                  </div>

                  <span
                    style={{
                      background: s.status === 'ACTIVE' ? '#dcfce7' : '#fee2e2',
                      color: s.status === 'ACTIVE' ? '#15803d' : '#dc2626',
                      padding: '4px 10px',
                      borderRadius: 6,
                      fontWeight: 750,
                      fontSize: 11.5,
                    }}
                  >
                    {s.status === 'ACTIVE' ? 'Active' : 'Suspended'}
                  </span>

                  {s.isAttendanceExempt && (
                    <span
                      style={{
                        background: '#f3e8ff',
                        border: '1px solid #e9d5ff',
                        color: '#7e22ce',
                        padding: '4px 9px',
                        borderRadius: 6,
                        fontWeight: 750,
                        fontSize: 11,
                      }}
                      title="Exempt from attendance signing (not listed on daily attendance)"
                    >
                      Exempt
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDossierEmployeeId(s.id);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      background: '#f8fafc',
                      border: '1px solid #cbd5e1',
                      color: '#0f172a',
                      padding: '6px 10px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <span>Activity Dossier</span>
                  </button>

                  <button
                    type="button"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      background: '#fff7ed',
                      border: '1px solid #fed7aa',
                      color: '#ea580c',
                      padding: '6px 12px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <span>View Profile</span>
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* 5. Polished Profile Dossier Modal */}
      {(selected || detailLoading) && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setSelected(null);
              setSelectedId('');
            }
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            style={{
              background: '#ffffff',
              borderRadius: 18,
              width: '100%',
              maxWidth: 920,
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              padding: '28px 30px',
              boxSizing: 'border-box',
              position: 'relative',
            }}
          >
            {detailLoading ? (
              <div style={{ padding: '70px 24px', textAlign: 'center' }}>
                <RefreshCw size={32} className="animate-spin" style={{ color: '#ea580c', margin: '0 auto 14px auto' }} />
                <p style={{ color: '#64748b', fontSize: 14, margin: 0, fontWeight: 600 }}>Loading comprehensive employee profile...</p>
              </div>
            ) : selected && (
              <>
                {/* Modal Header */}
                <header
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    borderBottom: '1px solid #e2e8f0',
                    paddingBottom: 20,
                    marginBottom: 16,
                    flexWrap: 'wrap',
                    gap: 16,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      <div
                        style={{
                          width: 72,
                          height: 72,
                          borderRadius: 16,
                          background: selected.employee.role === 'GMD' ? '#fff7ed' : '#f1f5f9',
                          border: '2px solid #e2e8f0',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: selected.employee.role === 'GMD' ? '#ea580c' : '#334155',
                          fontWeight: 800,
                          fontSize: 22,
                          overflow: 'hidden',
                          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                          flexShrink: 0,
                        }}
                      >
                        <StaffAvatarPhoto name={selected.employee.legalName} url={selected.employee.avatarUrl} />
                      </div>
                      <label
                        style={{
                          cursor: saving ? 'not-allowed' : 'pointer',
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: '#ea580c',
                          background: '#fff7ed',
                          border: '1px solid #fed7aa',
                          padding: '3px 8px',
                          borderRadius: 6,
                          textAlign: 'center',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <span>📷 Change Photo</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={saving}
                          style={{ display: 'none' }}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const fd = new FormData();
                            fd.append('file', file);
                            try {
                              setSaving(true);
                              const upRes = await fetch('/api/upload', { method: 'POST', body: fd });
                              const upData = await upRes.json();
                              if (!upRes.ok) throw new Error(upData.error || 'Upload failed');
                              const updRes = await fetch(`/api/staff/${selected.employee.id}/contact`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ avatarUrl: upData.url }),
                              });
                              if (!updRes.ok) throw new Error('Could not update avatar in profile');
                              setNotice(`✓ Updated photo for ${selected.employee.legalName}`);
                              await Promise.all([load(), open(selected.employee.id)]);
                            } catch (err: any) {
                              setError(err.message || 'Error updating photo');
                            } finally {
                              setSaving(false);
                            }
                          }}
                        />
                      </label>
                    </div>

                    <div>
                      <div style={{ color: '#ea580c', fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                        STAFF PROFILE DOSSIER · {selected.employee.employeeNumber}
                      </div>
                      <h2 style={{ margin: '4px 0 6px', fontSize: 24, fontWeight: 800, color: '#0f172a' }}>
                        {selected.employee.legalName}
                      </h2>
                      <div style={{ color: '#64748b', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ background: '#0f172a', color: '#ffffff', padding: '2px 8px', borderRadius: 4, fontWeight: 700, fontSize: 11 }}>
                          {getStaffRoleDisplay(selected.employee.role)}
                        </span>
                        <span>·</span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Mail size={12} color="#94a3b8" />
                          {selected.employee.workEmail}
                        </span>
                        {selected.employee.phone && (
                          <>
                            <span>·</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Phone size={12} color="#94a3b8" />
                              {selected.employee.phone}
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <span
                          style={{
                            color: selected.employee.status === 'ACTIVE' ? '#16a34a' : '#dc2626',
                            fontWeight: 700,
                          }}
                        >
                          {selected.employee.status === 'ACTIVE' ? 'Active & Cleared' : 'Suspended'}
                        </span>
                        {selected.employee.isAttendanceExempt && (
                          <>
                            <span>·</span>
                            <span
                              style={{
                                background: '#f3e8ff',
                                border: '1px solid #e9d5ff',
                                color: '#7e22ce',
                                padding: '2px 8px',
                                borderRadius: 4,
                                fontWeight: 750,
                                fontSize: 11,
                              }}
                            >
                              Attendance Exempt
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {selected.employee.status === 'ACTIVE' ? (
                      <button
                        type="button"
                        style={{
                          background: '#fff7ed',
                          border: '1px solid #fed7aa',
                          color: '#ea580c',
                          fontWeight: 700,
                          fontSize: 12,
                          padding: '7px 14px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                        onClick={() => toggleStaffStatus(selected.employee.id, 'ACTIVE', selected.employee.legalName)}
                      >
                        <Pause size={13} /> Suspend Account
                      </button>
                    ) : (
                      <button
                        type="button"
                        style={{
                          background: '#f0fdf4',
                          border: '1px solid #86efac',
                          color: '#16a34a',
                          fontWeight: 700,
                          fontSize: 12,
                          padding: '7px 14px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                        onClick={() => toggleStaffStatus(selected.employee.id, 'SUSPENDED', selected.employee.legalName)}
                      >
                        <Play size={13} /> Reactivate Account
                      </button>
                    )}

                    <button
                      type="button"
                      style={{
                        background: '#eff6ff',
                        border: '1px solid #bfdbfe',
                        color: '#1d4ed8',
                        fontWeight: 700,
                        fontSize: 12,
                        padding: '7px 14px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                      onClick={() => {
                        setReqFields(['avatarUrl', 'nin']);
                        setReqInstructions('');
                        setUpdateModalOpen(true);
                      }}
                    >
                      <ListChecks size={13} /> Request Info Update
                    </button>

                    <button
                      type="button"
                      style={{
                        background: selected.employee.isAttendanceExempt ? '#faf5ff' : '#f8fafc',
                        border: selected.employee.isAttendanceExempt ? '1px solid #d8b4fe' : '1px solid #cbd5e1',
                        color: selected.employee.isAttendanceExempt ? '#7e22ce' : '#334155',
                        fontWeight: 700,
                        fontSize: 12,
                        padding: '7px 14px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                      title={
                        selected.employee.isAttendanceExempt
                          ? 'Staff is currently exempt from signing attendance. Click to require daily attendance.'
                          : 'Staff currently signs daily attendance. Click to remove from daily attendance list.'
                      }
                      onClick={() =>
                        toggleAttendanceExemption(
                          selected.employee.id,
                          !selected.employee.isAttendanceExempt,
                          selected.employee.legalName
                        )
                      }
                    >
                      <Clock size={13} />
                      {selected.employee.isAttendanceExempt ? 'Exempt from Attendance ✓' : 'Exempt from Attendance'}
                    </button>

                    <button
                      type="button"
                      style={{
                        background:
                          selected.employee.salary && Number(selected.employee.salary.grossMinor) === 0
                            ? '#fffbeb'
                            : '#f8fafc',
                        border:
                          selected.employee.salary && Number(selected.employee.salary.grossMinor) === 0
                            ? '1px solid #fde68a'
                            : '1px solid #cbd5e1',
                        color:
                          selected.employee.salary && Number(selected.employee.salary.grossMinor) === 0
                            ? '#b45309'
                            : '#334155',
                        fontWeight: 700,
                        fontSize: 12,
                        padding: '7px 14px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                      title={
                        selected.employee.salary && Number(selected.employee.salary.grossMinor) === 0
                          ? 'Staff is currently exempt from salary payroll (₦0). Click to set a monthly salary.'
                          : 'Exempt this staff member from monthly salary payroll (sets recurring gross to ₦0 and removes from open payroll batches).'
                      }
                      onClick={() =>
                        toggleSalaryExemption(
                          selected.employee.id,
                          Boolean(selected.employee.salary && Number(selected.employee.salary.grossMinor) === 0),
                          selected.employee.legalName
                        )
                      }
                    >
                      <Wallet size={13} />
                      {selected.employee.salary && Number(selected.employee.salary.grossMinor) === 0
                        ? 'Salary Exempt ✓'
                        : 'Exempt from Salary'}
                    </button>

                    <button
                      type="button"
                      style={{
                        background: '#fef2f2',
                        border: '1px solid #fecaca',
                        color: '#dc2626',
                        fontWeight: 700,
                        fontSize: 12,
                        padding: '7px 14px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                      onClick={() => deleteStaffAccount(selected.employee.id, selected.employee.legalName)}
                    >
                      <Trash2 size={13} /> Delete Account
                    </button>

                    <button
                      type="button"
                      style={{
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        color: '#334155',
                        fontWeight: 650,
                        fontSize: 12.5,
                        padding: '7px 14px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                      onClick={() => {
                        setSelected(null);
                        setSelectedId('');
                      }}
                    >
                      <X size={14} /> Close
                    </button>
                  </div>
                </header>

                {/* Modal Tab Switcher */}
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    borderBottom: '1px solid #e2e8f0',
                    paddingBottom: 14,
                    marginBottom: 20,
                    flexWrap: 'wrap',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setModalTab('dossier')}
                    style={{
                      padding: '8px 16px',
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: modalTab === 'dossier' ? 750 : 600,
                      cursor: 'pointer',
                      border: modalTab === 'dossier' ? '1px solid #fed7aa' : '1px solid #e2e8f0',
                      background: modalTab === 'dossier' ? '#fff7ed' : '#ffffff',
                      color: modalTab === 'dossier' ? '#ea580c' : '#475569',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <Users size={14} />
                    <span>Personnel File &amp; Compliance</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalTab('payroll')}
                    style={{
                      padding: '8px 16px',
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: modalTab === 'payroll' ? 750 : 600,
                      cursor: 'pointer',
                      border: modalTab === 'payroll' ? '1px solid #fed7aa' : '1px solid #e2e8f0',
                      background: modalTab === 'payroll' ? '#fff7ed' : '#ffffff',
                      color: modalTab === 'payroll' ? '#ea580c' : '#475569',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <Wallet size={14} />
                    <span>Compensation &amp; Payroll ({selected.payrollHistory.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalTab('requests')}
                    style={{
                      padding: '8px 16px',
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: modalTab === 'requests' ? 750 : 600,
                      cursor: 'pointer',
                      border: modalTab === 'requests' ? '1px solid #fed7aa' : '1px solid #e2e8f0',
                      background: modalTab === 'requests' ? '#fff7ed' : '#ffffff',
                      color: modalTab === 'requests' ? '#ea580c' : '#475569',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <FileText size={14} />
                    <span>Fund Requests History ({selected.requestHistory?.length || 0})</span>
                  </button>
                </div>

                {/* TAB 1: Personnel File & Compliance */}
                {modalTab === 'dossier' && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
                    {/* Panel 1: Placement & Official Details */}
                    <div style={{ background: '#f8fafc', padding: 16, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 0 12px 0' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#ea580c', fontWeight: 800, fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                          <Briefcase size={14} /> Corporate Placement &amp; Official Details
                        </div>
                        {!editingCorporate && (
                          <button
                            type="button"
                            onClick={startEditCorporate}
                            style={{
                              background: '#ffffff',
                              border: '1px solid #fed7aa',
                              color: '#ea580c',
                              fontWeight: 700,
                              fontSize: 11,
                              padding: '4px 10px',
                              borderRadius: 6,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                            }}
                          >
                            <Edit2 size={11} /> Edit Details
                          </button>
                        )}
                      </div>

                      {!editingCorporate ? (
                        <div style={{ display: 'grid', gap: 8, fontSize: 13, color: '#334155' }}>
                          <div><b>Position / Title:</b> {selected.employee.assignment?.positionName || selected.employee.jobTitle || '—'}</div>
                          <div><b>Department:</b> {selected.employee.assignment?.departmentName || '—'}</div>
                          <div>
                            <b>Primary Subsidiary (App Branding):</b> {selected.employee.assignment?.subsidiaryName || '—'}
                            {(() => {
                              const rowAssignments = rows.find((r) => r.id === selected.employee.id)?.assignments || [];
                              if (rowAssignments.length <= 1) return null;
  return (
                                <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                  {rowAssignments.map((a, idx) => {
                                    const subId = a.subsidiary?.id;
                                    const subName = a.subsidiary?.legalName || 'Subsidiary';
                                    const isPrim = idx === 0;
  return (
                                      <span
                                        key={`${subId || subName}-${idx}`}
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 6,
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '3px 8px',
                                          borderRadius: 999,
                                          background: isPrim ? '#fff7ed' : '#f1f5f9',
                                          border: isPrim ? '1px solid #fdba74' : '1px solid #cbd5e1',
                                          color: isPrim ? '#c2410c' : '#334155',
                                        }}
                                      >
                                        <span>{subName}</span>
                                        {isPrim ? (
                                          <span style={{ fontSize: 10, color: '#ea580c' }}>· Primary</span>
                                        ) : subId ? (
                                          <button
                                            type="button"
                                            disabled={corporateSaving}
                                            onClick={async () => {
                                              setCorporateSaving(true);
                                              setError('');
                                              try {
                                                const res = await fetch(`/api/admin/employees/${selected.employee.id}/corporate`, {
                                                  method: 'PATCH',
                                                  headers: { 'Content-Type': 'application/json' },
                                                  credentials: 'include',
                                                  body: JSON.stringify({ subsidiaryId: subId, setPrimaryOnly: true }),
                                                });
                                                const data = await res.json();
                                                if (!res.ok) throw new Error(data.error || 'Failed to set primary subsidiary.');
                                                setNotice(`${subName} set as primary subsidiary (controls app branding).`);
                                                await Promise.all([open(selected.employee.id), load()]);
                                              } catch (err: any) {
                                                setError(err.message || 'Failed to set primary subsidiary.');
                                              } finally {
                                                setCorporateSaving(false);
                                              }
                                            }}
                                            style={{
                                              border: 'none',
                                              background: '#0f172a',
                                              color: '#ffffff',
                                              fontSize: 10,
                                              fontWeight: 700,
                                              padding: '2px 6px',
                                              borderRadius: 999,
                                              cursor: 'pointer',
                                            }}
                                          >
                                            Set Primary
                                          </button>
                                        ) : null}
                                      </span>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </div>
                          <div><b>Agreement Type:</b> {selected.employee.employmentType || selected.employee.employment?.agreementType || 'Full-time'} ({selected.employee.staffGrade || 'General Staff'})</div>
                          <div><b>Work Location:</b> {selected.employee.workLocation || 'BEMS Group'}</div>
                          <div><b>Resumption Date:</b> {selected.employee.resumptionDate ? date(selected.employee.resumptionDate) : '—'}</div>
                        </div>
                      ) : (
                        <form onSubmit={saveCorporatePlacement} style={{ display: 'grid', gap: 10 }}>
                          <div>
                            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 3 }}>Position / Title *</label>
                            <input
                              type="text"
                              value={corpForm.positionName}
                              onChange={(e) => setCorpForm((p) => ({ ...p, positionName: e.target.value }))}
                              placeholder="e.g. Frontend Engineer (Mobile and Web)"
                              required
                              style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12, background: '#ffffff', boxSizing: 'border-box' }}
                            />
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            <div>
                              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 3 }}>Primary Subsidiary (App Branding) *</label>
                              <select
                                value={corpForm.subsidiaryId}
                                onChange={(e) => {
                                  const newSubId = e.target.value;
                                  setCorpForm((p) => ({ ...p, subsidiaryId: newSubId, departmentId: '' }));
                                }}
                                required
                                style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12, background: '#ffffff' }}
                              >
                                <option value="">Select subsidiary…</option>
                                {orgsList.map((org) => (
                                  <option key={org.id} value={org.id}>
                                    {org.legalName || org.name} ({org.code})
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 3 }}>Department</label>
                              <select
                                value={corpForm.departmentId}
                                onChange={(e) => setCorpForm((p) => ({ ...p, departmentId: e.target.value }))}
                                style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12, background: '#ffffff' }}
                              >
                                <option value="">No Department / Direct Staff</option>
                                {deptsList
                                  .filter((d) => !corpForm.subsidiaryId || d.organizationId === corpForm.subsidiaryId)
                                  .map((dept) => (
                                    <option key={dept.id} value={dept.id}>
                                      {dept.name}
                                    </option>
                                  ))}
                              </select>
                            </div>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            <div>
                              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 3 }}>Agreement Type</label>
                              <select
                                value={corpForm.employmentType}
                                onChange={(e) => setCorpForm((p) => ({ ...p, employmentType: e.target.value }))}
                                style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12, background: '#ffffff' }}
                              >
                                <option value="FULL_TIME">FULL_TIME (Full-time)</option>
                                <option value="CONTRACT">CONTRACT (Contractual)</option>
                                <option value="PART_TIME">PART_TIME (Part-time)</option>
                                <option value="INTERN">INTERN (Internship)</option>
                                <option value="PROBATION">PROBATION (Probationary)</option>
                              </select>
                            </div>

                            <div>
                              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 3 }}>Staff Grade Level</label>
                              <input
                                type="text"
                                value={corpForm.staffGrade}
                                onChange={(e) => setCorpForm((p) => ({ ...p, staffGrade: e.target.value }))}
                                placeholder="e.g. Level 08 - Senior Specialist"
                                style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12, background: '#ffffff', boxSizing: 'border-box' }}
                              />
                            </div>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            <div>
                              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 3 }}>Work Location</label>
                              <input
                                type="text"
                                value={corpForm.workLocation}
                                onChange={(e) => setCorpForm((p) => ({ ...p, workLocation: e.target.value }))}
                                placeholder="e.g. Umuahia Operations Center"
                                style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12, background: '#ffffff', boxSizing: 'border-box' }}
                              />
                            </div>

                            <div>
                              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 3 }}>Resumption Date</label>
                              <input
                                type="date"
                                value={corpForm.resumptionDate}
                                onChange={(e) => setCorpForm((p) => ({ ...p, resumptionDate: e.target.value }))}
                                style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12, background: '#ffffff', boxSizing: 'border-box' }}
                              />
                            </div>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                            <button
                              type="button"
                              onClick={() => setEditingCorporate(false)}
                              disabled={corporateSaving}
                              style={{
                                background: '#ffffff',
                                border: '1px solid #cbd5e1',
                                color: '#475569',
                                fontWeight: 600,
                                fontSize: 11,
                                padding: '6px 12px',
                                borderRadius: 6,
                                cursor: 'pointer',
                              }}
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={corporateSaving}
                              style={{
                                background: '#ea580c',
                                border: 0,
                                color: '#ffffff',
                                fontWeight: 700,
                                fontSize: 11,
                                padding: '6px 14px',
                                borderRadius: 6,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              {corporateSaving ? 'Saving…' : 'Save Changes'}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>

                    {/* Panel 2: Personal & Demographics */}
                    <div style={{ background: '#f8fafc', padding: 16, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '0 0 12px 0', color: '#ea580c', fontWeight: 800, fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                        <Users size={14} /> Personal &amp; Demographics
                      </div>
                      <div style={{ display: 'grid', gap: 8, fontSize: 13, color: '#334155' }}>
                        <div><b>Gender &amp; Marital Status:</b> {selected.employee.gender || '—'} · {selected.employee.maritalStatus || '—'}</div>
                        <div><b>Date of Birth:</b> {selected.employee.dateOfBirth ? date(selected.employee.dateOfBirth) : '—'}</div>
                        <div><b>State of Origin:</b> {selected.employee.stateOfOrigin ? `${selected.employee.stateOfOrigin} (${selected.employee.lga || '—'})` : '—'}</div>
                        <div><b>Residential Address:</b> {selected.employee.residentialAddress ? `${selected.employee.residentialAddress}, ${selected.employee.cityState || ''}` : '—'}</div>
                        <div><b>Highest Qualification:</b> {selected.employee.highestEducation || '—'}</div>
                      </div>
                    </div>

                    {/* Panel 3: Banking & Compliance Identifiers */}
                    <div style={{ background: '#f8fafc', padding: 16, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '0 0 12px 0', color: '#ea580c', fontWeight: 800, fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                        <CreditCard size={14} /> Banking &amp; Compliance Identifiers
                      </div>
                      <div style={{ display: 'grid', gap: 8, fontSize: 13, color: '#334155' }}>
                        <div>
                          <b>Disbursement Bank:</b> {selected.employee.bankName || '—'} · <span style={{ fontFamily: 'monospace' }}>{selected.employee.accountNumber || '—'}</span> ({selected.employee.accountName || '—'})
                        </div>
                        {selected.employee.salaryAccountNumber && selected.employee.salaryAccountNumber !== selected.employee.accountNumber ? (
                          <div style={{ color: '#c2410c' }}>
                            <b>Dedicated Salary Bank:</b> {selected.employee.salaryBankName || '—'} · {selected.employee.salaryAccountNumber} ({selected.employee.salaryAccountName || '—'})
                          </div>
                        ) : (
                          <div style={{ color: '#166534' }}>
                            <b>Salary Account:</b> Same as operational disbursement account
                          </div>
                        )}
                        <div>
                          <b>NIN:</b> {selected.employee.nin ? `••••••••${selected.employee.nin.slice(-4)}` : '—'} · <b>BVN:</b> {selected.employee.bvn ? `••••••••${selected.employee.bvn.slice(-4)}` : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Panel 4: Next of Kin */}
                    <div style={{ background: '#f8fafc', padding: 16, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '0 0 12px 0', color: '#ea580c', fontWeight: 800, fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                        <Phone size={14} /> Next of Kin (Emergency Contact)
                      </div>
                      <div style={{ display: 'grid', gap: 8, fontSize: 13, color: '#334155' }}>
                        <div><b>Full Legal Name:</b> {selected.employee.nextOfKinName || '—'}</div>
                        <div><b>Relationship:</b> {selected.employee.nextOfKinRelationship || '—'}</div>
                        <div><b>Contact Phone:</b> {selected.employee.nextOfKinPhone || '—'}</div>
                        <div><b>Residential Address:</b> {selected.employee.nextOfKinAddress || '—'}</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: Compensation & Payroll History */}
                {modalTab === 'payroll' && (
                  <div>
                    {/* Salary Card & Adjustment Form */}
                    <div
                      style={{
                        background: '#ffffff',
                        border: '1px solid #fed7aa',
                        borderRadius: 12,
                        padding: '18px 20px',
                        marginBottom: 16,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 14,
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ color: '#ea580c', fontWeight: 800, fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                            CURRENT ACTIVE MONTHLY GROSS
                          </span>
                          <span style={{ background: '#dcfce7', color: '#15803d', fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 4, border: '1px solid #bbf7d0' }}>
                            Active on Current Payroll
                          </span>
                        </div>
                        <div style={{ fontSize: 24, fontWeight: 800, color: '#0f172a', margin: '4px 0' }}>
                          {selected.employee.salary?.grossFormatted || 'No active compensation record'}
                        </div>
                        {selected.employee.salary?.changeReason && (
                          <div style={{ fontSize: 12, color: '#64748b' }}>
                            Basis: {selected.employee.salary.changeReason}
                          </div>
                        )}
                      </div>

                      {selected.permissions.canEditSalary && (
                        <button
                          type="button"
                          style={primary}
                          onClick={() => document.getElementById('staff-salary-form')?.scrollIntoView({ behavior: 'smooth' })}
                        >
                          {selected.employee.salary ? 'Record Compensation Adjustment' : 'Set Initial Monthly Salary'}
                        </button>
                      )}
                    </div>

                    {/* Upcoming Scheduled Salary Adjustment Banner */}
                    {(selected.employee as any).upcomingSalary && (
                      <div
                        style={{
                          background: '#fffbeb',
                          border: '1px solid #fde68a',
                          borderRadius: 12,
                          padding: '16px 20px',
                          marginBottom: 20,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 14,
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ color: '#b45309', fontWeight: 800, fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                              SCHEDULED SALARY ADJUSTMENT
                            </span>
                            <span style={{ background: '#fef3c7', color: '#92400e', fontSize: 10.5, fontWeight: 750, padding: '2px 8px', borderRadius: 4, border: '1px solid #fde68a' }}>
                              Effective from {new Date((selected.employee as any).upcomingSalary.effectiveFrom).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                            </span>
                          </div>
                          <div style={{ fontSize: 22, fontWeight: 800, color: '#92400e', margin: '4px 0' }}>
                            {(selected.employee as any).upcomingSalary.grossFormatted}
                          </div>
                          <div style={{ fontSize: 12, color: '#78350f' }}>
                            <b>Reason on record:</b> {(selected.employee as any).upcomingSalary.changeReason || 'Scheduled salary modification'}
                          </div>
                        </div>

                        <div style={{ fontSize: 11, color: '#92400e', background: 'rgba(254, 243, 199, 0.7)', padding: '6px 12px', borderRadius: 8, border: '1px dashed #f59e0b' }}>
                          Takes effect on December 1 payroll batch
                        </div>
                      </div>
                    )}

                    {/* Compensation Version History */}
                    {Array.isArray((selected.employee as any).salaryHistory) && (selected.employee as any).salaryHistory.length > 0 && (
                      <div style={{ marginBottom: 24 }}>
                        <h3 style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', margin: '0 0 10px 0' }}>
                          Compensation Version History ({(selected.employee as any).salaryHistory.length})
                        </h3>
                        <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 12.5 }}>
                            <thead>
                              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                                <th style={{ padding: '9px 14px' }}>Version</th>
                                <th style={{ padding: '9px 14px' }}>Monthly Gross</th>
                                <th style={{ padding: '9px 14px' }}>Effective Date</th>
                                <th style={{ padding: '9px 14px' }}>Status</th>
                                <th style={{ padding: '9px 14px' }}>Reason / Authorization</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(selected.employee as any).salaryHistory.map((v: any, idx: number) => {
                                const isAct = v.status === 'ACTIVE_NOW';
                                const isFut = v.status === 'SCHEDULED_FUTURE';
  return (
                                  <tr key={v.id || idx} style={{ borderBottom: '1px solid #f1f5f9', background: isAct ? 'rgba(16, 185, 129, 0.03)' : isFut ? 'rgba(245, 158, 11, 0.03)' : 'transparent' }}>
                                    <td style={{ padding: '10px 14px', fontWeight: 700 }}>v{v.version}</td>
                                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0f172a', fontFamily: 'monospace' }}>{v.grossFormatted}</td>
                                    <td style={{ padding: '10px 14px', color: '#475569' }}>
                                      {new Date(v.effectiveFrom).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                                    </td>
                                    <td style={{ padding: '10px 14px' }}>
                                      <span
                                        style={{
                                          background: isAct ? '#dcfce7' : isFut ? '#fef3c7' : '#f1f5f9',
                                          color: isAct ? '#15803d' : isFut ? '#b45309' : '#64748b',
                                          padding: '2px 8px',
                                          borderRadius: 4,
                                          fontWeight: 700,
                                          fontSize: 10.5,
                                        }}
                                      >
                                        {isAct ? 'Active Now' : isFut ? 'Scheduled Next Month' : 'Superseded'}
                                      </span>
                                    </td>
                                    <td style={{ padding: '10px 14px', color: '#334155' }}>{v.changeReason || '—'}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Payroll Payment History */}
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: '#0f172a', margin: '16px 0 10px 0' }}>
                      Payroll Payment Disbursements ({selected.payrollHistory.length})
                    </h3>
                    {selected.payrollHistory.length > 0 ? (
                      <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 12.5 }}>
                          <thead>
                            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                              <th style={{ padding: '10px 14px' }}>Period</th>
                              <th style={{ padding: '10px 14px' }}>Gross</th>
                              <th style={{ padding: '10px 14px' }}>Net</th>
                              <th style={{ padding: '10px 14px' }}>Status</th>
                              <th style={{ padding: '10px 14px' }}>Confirmation &amp; Receipt</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selected.payrollHistory.map((p) => (
                              <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                <td style={{ padding: '12px 14px', fontWeight: 700, color: '#0f172a' }}>{p.periodName}</td>
                                <td style={{ padding: '12px 14px' }}>{p.grossFormatted}</td>
                                <td style={{ padding: '12px 14px', fontWeight: 700, color: '#16a34a' }}>{p.netFormatted}</td>
                                <td style={{ padding: '12px 14px' }}>
                                  <span style={{ background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: 4, fontWeight: 700, fontSize: 11 }}>
                                    {p.paymentStatus}
                                  </span>
                                </td>
                                <td style={{ padding: '12px 14px', color: '#475569' }}>
                                  {p.confirmation?.decision || 'Confirmed'}
                                  {p.receipt && (
                                    <>
                                      {' '}·{' '}
                                      <a href={p.receipt.fileUrl} target="_blank" rel="noreferrer" style={{ color: '#ea580c', fontWeight: 700 }}>
                                        Receipt ↗
                                      </a>
                                    </>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ padding: '22px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0', color: '#64748b', fontSize: 13, textAlign: 'center' }}>
                        No payroll disbursements recorded yet for this employee.
                      </div>
                    )}

                    {/* Salary Entry & Adjustment Form */}
                    {selected.permissions.canEditSalary && (
                      <form
                        id="staff-salary-form"
                        onSubmit={changeSalary}
                        style={{
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: 12,
                          padding: '20px',
                          marginTop: 20,
                          display: 'grid',
                          gap: 12,
                        }}
                      >
                        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                          {selected.employee.salary ? 'Record Compensation Entry / Adjustment' : 'Set Initial Monthly Gross Salary'}
                        </h3>
                        <p style={{ margin: 0, color: '#64748b', fontSize: 12.5 }}>
                          The staff member will be officially notified with the updated compensation and audit reason.
                        </p>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                          <div>
                            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                              Adjustment Type
                            </label>
                            <select
                              style={{ ...input, width: '100%', boxSizing: 'border-box' }}
                              value={salaryType}
                              onChange={(e) => setSalaryType(e.target.value as 'SET_EXACT' | 'ADDITION' | 'DEDUCTION' | 'REMOVE_FROM_PAYROLL')}
                            >
                              <option value="SET_EXACT">Set Exact Monthly Gross (e.g. ₦450,000)</option>
                              <option value="ADDITION">Add to Gross Salary (Increase / Raise)</option>
                              <option value="DEDUCTION">Deduct from Gross Salary (Decrease)</option>
                              <option value="REMOVE_FROM_PAYROLL">🚫 Remove from Salary Payroll (Set to ₦0 / Stop Payments)</option>
                            </select>
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                              {salaryType === 'REMOVE_FROM_PAYROLL' ? 'Amount (₦)' : salaryType === 'SET_EXACT' ? 'Monthly Gross in Naira (₦) *' : 'Adjustment Amount in Naira (₦) *'}
                            </label>
                            <input
                              style={{ ...input, width: '100%', boxSizing: 'border-box', background: salaryType === 'REMOVE_FROM_PAYROLL' ? '#f1f5f9' : '#ffffff' }}
                              type="number"
                              min={salaryType === 'REMOVE_FROM_PAYROLL' ? '0' : '1'}
                              step="1"
                              disabled={salaryType === 'REMOVE_FROM_PAYROLL'}
                              required={salaryType !== 'REMOVE_FROM_PAYROLL'}
                              value={salaryType === 'REMOVE_FROM_PAYROLL' ? '0' : amount}
                              onChange={(e) => setAmount(e.target.value)}
                              placeholder={salaryType === 'REMOVE_FROM_PAYROLL' ? '₦0 (Excluded from payroll)' : salaryType === 'SET_EXACT' ? 'e.g. 450000' : 'e.g. 50000'}
                            />
                          </div>
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                            Justification &amp; Audit Reason (Optional)
                          </label>
                          <textarea
                            style={{ ...input, width: '100%', minHeight: 70, boxSizing: 'border-box' }}
                            maxLength={1000}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="Explain the compensation addition or deduction for governance audit (optional)."
                          />
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                          <button type="submit" style={primary} disabled={saving}>
                            {saving ? 'Saving...' : 'Apply Adjustment & Notify Staff →'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* TAB 3: Fund Request History */}
                {modalTab === 'requests' && (
                  <div>
                    {/* Summary Header */}
                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: 10,
                        padding: '14px 18px',
                        marginBottom: 16,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 12,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 34, height: 34, borderRadius: 8, background: '#fff7ed', display: 'grid', placeItems: 'center', color: '#ea580c' }}>
                          <FileText size={18} />
                        </div>
                        <div>
                          <strong style={{ fontSize: 14, color: '#0f172a' }}>Expense &amp; Fund Requisitions</strong>
                          <div style={{ fontSize: 12, color: '#64748b' }}>
                            Historical requisition filings submitted by {selected.employee.legalName}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 16 }}>
                        <div style={{ textAlign: 'right' }}>
                          <span style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Total Requisitions</span>
                          <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
                            {selected.requestHistory?.length || 0}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <span style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Total Amount Requested</span>
                          <div style={{ fontSize: 16, fontWeight: 800, color: '#ea580c' }}>
                            {fmt(selected.requestHistory?.reduce((acc, r) => acc + (r.amountMinor || 0), 0) || 0)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Requisitions Table */}
                    {selected.requestHistory && selected.requestHistory.length > 0 ? (
                      <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 12.5 }}>
                          <thead>
                            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: 11, textTransform: 'uppercase' }}>
                              <th style={{ padding: '10px 14px' }}>Requisition #</th>
                              <th style={{ padding: '10px 14px' }}>Title &amp; Subsidiary</th>
                              <th style={{ padding: '10px 14px' }}>Amount</th>
                              <th style={{ padding: '10px 14px' }}>Date</th>
                              <th style={{ padding: '10px 14px' }}>Review Status</th>
                              <th style={{ padding: '10px 14px' }}>Disbursement</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selected.requestHistory.map((req) => {
                              const isApproved = req.status === 'APPROVED';
                              const isRejected = req.status === 'REJECTED';
                              const isPending = !isApproved && !isRejected;

  return (
                                <tr key={req.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                  <td style={{ padding: '12px 14px', fontWeight: 750, color: '#0f172a', fontFamily: 'monospace' }}>
                                    {req.requestNumber}
                                  </td>
                                  <td style={{ padding: '12px 14px' }}>
                                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{req.title}</div>
                                    <div style={{ fontSize: 11.5, color: '#64748b' }}>{req.subsidiaryName}</div>
                                  </td>
                                  <td style={{ padding: '12px 14px', fontWeight: 750, color: '#0f172a' }}>
                                    {req.amountFormatted}
                                  </td>
                                  <td style={{ padding: '12px 14px', color: '#475569' }}>
                                    {date(req.createdAt)}
                                  </td>
                                  <td style={{ padding: '12px 14px' }}>
                                    <span
                                      style={{
                                        background: isApproved ? '#dcfce7' : isRejected ? '#fee2e2' : '#fef3c7',
                                        color: isApproved ? '#15803d' : isRejected ? '#dc2626' : '#b45309',
                                        padding: '2px 8px',
                                        borderRadius: 4,
                                        fontWeight: 700,
                                        fontSize: 11,
                                      }}
                                    >
                                      {(req.status || 'UNKNOWN').replace(/_/g, ' ')}
                                    </span>
                                  </td>
                                  <td style={{ padding: '12px 14px' }}>
                                    {req.isPaid ? (
                                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#15803d', fontWeight: 700, fontSize: 11.5 }}>
                                        <CheckCircle2 size={13} /> Paid / Disbursed
                                      </span>
                                    ) : (
                                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#64748b', fontSize: 11.5 }}>
                                        <Clock size={13} /> Unpaid
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ padding: '36px 20px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0', color: '#64748b', fontSize: 13, textAlign: 'center' }}>
                        <FileText size={28} style={{ color: '#94a3b8', margin: '0 auto 10px auto' }} />
                        <div style={{ fontWeight: 700, color: '#334155', marginBottom: 4 }}>No Fund Requests Yet</div>
                        <div>No expense requisitions or fund requests have been filed by this employee.</div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Admin Request Information Update Modal */}
      {updateModalOpen && selected && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: 20,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setUpdateModalOpen(false);
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 680,
              width: '100%',
              padding: 24,
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <div>
                <span style={{ fontSize: 11, fontWeight: 800, color: '#2563eb', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  ADMIN MANDATORY ACTION
                </span>
                <h3 style={{ fontSize: 19, fontWeight: 800, color: '#0f172a', margin: '4px 0 2px' }}>
                  Demand Information Update
                </h3>
                <p style={{ fontSize: 12.5, color: '#64748b', margin: 0 }}>
                  Target: <strong>{selected.employee.legalName}</strong> ({selected.employee.employeeNumber})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpdateModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 4 }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: 13, color: '#334155', lineHeight: 1.5, background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #e2e8f0', margin: '0 0 16px' }}>
              Select which records this employee must update or verify. The next time they log in or sync their dashboard, a blocking modal will require them to complete these items before continuing.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <label style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Select Individual Required Fields ({reqFields.length} selected):
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setReqFields(ALL_INDIVIDUAL_FIELDS.map((f) => f.key))}
                    style={{
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      padding: '4px 10px',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      color: '#2563eb',
                      cursor: 'pointer',
                    }}
                  >
                    Select All ({ALL_INDIVIDUAL_FIELDS.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setReqFields([])}
                    style={{
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      padding: '4px 10px',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      color: '#64748b',
                      cursor: 'pointer',
                    }}
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {/* Individual Fields Grid */}
              {['Identity & Legal', 'Contact & Residence', 'Disbursement Banking', 'Salary Banking', 'Next of Kin', 'Security'].map((groupName) => {
                const groupFields = ALL_INDIVIDUAL_FIELDS.filter((f) => f.group === groupName);
                if (groupFields.length === 0) return null;

  return (
                  <div key={groupName} style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: '#ea580c', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6, paddingLeft: 2 }}>
                      {groupName} ({groupFields.filter(f => reqFields.includes(f.key)).length}/{groupFields.length})
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 8 }}>
                      {groupFields.map((f) => {
                        const checked = reqFields.includes(f.key);
  return (
                          <label
                            key={f.key}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 10,
                              padding: '8px 12px',
                              borderRadius: 8,
                              border: checked ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                              background: checked ? '#eff6ff' : '#ffffff',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) setReqFields([...reqFields, f.key]);
                                else setReqFields(reqFields.filter((k) => k !== f.key));
                              }}
                              style={{ marginTop: 2, accentColor: '#2563eb', cursor: 'pointer' }}
                            />
                            <div>
                              <div style={{ fontSize: 12.5, fontWeight: 700, color: checked ? '#1e40af' : '#0f172a' }}>{f.label}</div>
                              <div style={{ fontSize: 11, color: '#64748b', lineHeight: 1.3 }}>{f.desc}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}>
                Administrator Instructions / Reason (Optional):
              </label>
              <textarea
                value={reqInstructions}
                onChange={(e) => setReqInstructions(e.target.value)}
                placeholder="e.g. Please provide a clear passport photograph with a plain white background."
                style={{
                  width: '100%',
                  minHeight: 70,
                  padding: 10,
                  fontSize: 13,
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontFamily: 'inherit',
                  resize: 'vertical',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setUpdateModalOpen(false)}
                style={{
                  padding: '9px 16px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontSize: 13,
                  fontWeight: 650,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={triggeringUpdate || reqFields.length === 0}
                onClick={submitUpdateRequest}
                style={{
                  padding: '9px 18px',
                  borderRadius: 8,
                  border: 'none',
                  background: reqFields.length === 0 ? '#94a3b8' : '#2563eb',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: reqFields.length === 0 || triggeringUpdate ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {triggeringUpdate ? 'Sending...' : 'Trigger Update Gate →'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Register Offline / Field Staff Modal */}
      {offlineModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOfflineModalOpen(false);
          }}
        >
          <form
            onSubmit={submitOfflineStaff}
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 720,
              width: '100%',
              padding: '24px 28px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '92vh',
              overflowY: 'auto',
              display: 'grid',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span style={{ fontSize: 11, fontWeight: 800, color: '#0d9488', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  📵 OFFLINE / NO-SMARTPHONE STAFF ENROLLMENT
                </span>
                <h3 style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', margin: '4px 0' }}>
                  Register Offline / Field Staff Member
                </h3>
                <p style={{ fontSize: 12.5, color: '#64748b', margin: 0 }}>
                  For workers without smartphones or emails. Assigns a 4-digit Kiosk PIN for attendance check-in and captures bank details for payroll.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOfflineModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 4 }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                Full Legal Name *
                <input
                  required
                  style={{ ...input, width: '100%', marginTop: 4, boxSizing: 'border-box' }}
                  placeholder="e.g. Musa Abdullahi"
                  value={offlineForm.legalName}
                  onChange={(e) => setOfflineForm({ ...offlineForm, legalName: e.target.value })}
                />
              </label>

              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                Phone Number (Optional)
                <input
                  style={{ ...input, width: '100%', marginTop: 4, boxSizing: 'border-box' }}
                  placeholder="+234 80..."
                  value={offlineForm.phone}
                  onChange={(e) => setOfflineForm({ ...offlineForm, phone: e.target.value })}
                />
              </label>

              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                Gender
                <select
                  style={{ ...input, width: '100%', marginTop: 4, boxSizing: 'border-box' }}
                  value={offlineForm.gender}
                  onChange={(e) => setOfflineForm({ ...offlineForm, gender: e.target.value })}
                >
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </select>
              </label>

              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                Operating Subsidiary *
                <select
                  required
                  style={{ ...input, width: '100%', marginTop: 4, boxSizing: 'border-box', background: '#ffffff', color: '#0f172a' }}
                  value={offlineForm.subsidiaryId}
                  onChange={(e) => setOfflineForm({ ...offlineForm, subsidiaryId: e.target.value, departmentId: '' })}
                >
                  <option value="">Select operating subsidiary...</option>
                  {orgsList.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.legalName || o.name}{o.code ? ` (${o.code})` : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                Department
                <select
                  style={{ ...input, width: '100%', marginTop: 4, boxSizing: 'border-box', background: '#ffffff', color: '#0f172a' }}
                  value={offlineForm.departmentId}
                  onChange={(e) => setOfflineForm({ ...offlineForm, departmentId: e.target.value })}
                >
                  <option value="">
                    {deptsList.some((d) => !offlineForm.subsidiaryId || d.organizationId === offlineForm.subsidiaryId)
                      ? 'General Operations (Default)'
                      : 'General Operations'}
                  </option>
                  {deptsList
                    .filter((d) => !offlineForm.subsidiaryId || d.organizationId === offlineForm.subsidiaryId)
                    .map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                </select>
              </label>

              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                Job Title / Role *
                <input
                  required
                  style={{ ...input, width: '100%', marginTop: 4, boxSizing: 'border-box' }}
                  placeholder="e.g. Facility Security / Cleaner / Driver"
                  value={offlineForm.jobTitle}
                  onChange={(e) => setOfflineForm({ ...offlineForm, jobTitle: e.target.value })}
                />
              </label>
            </div>

            <div style={{ background: '#f8fafc', padding: 14, borderRadius: 10, border: '1px solid #e2e8f0', display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Verified Salary Bank Account (Direct-to-Bank Monnify Payout)
                </span>
                {offlineBankVerified && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 750, color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: 999 }}>
                    <CheckCircle2 size={12} /> Verified via Monnify
                  </span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                  Salary Bank *
                  <select
                    required
                    style={{ ...input, width: '100%', marginTop: 4, boxSizing: 'border-box', background: '#ffffff', color: '#0f172a' }}
                    value={offlineForm.bankCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      const matched = offlineBanks.find((b) => b.code === code);
                      setOfflineBankVerified(null);
                      setOfflineBankError(null);
                      setOfflineForm({
                        ...offlineForm,
                        bankCode: code,
                        bankName: matched?.name || '',
                        accountName: '',
                      });
                    }}
                  >
                    <option value="">
                      {offlineBanksLoading ? 'Loading Nigerian banks...' : 'Select Nigerian bank...'}
                    </option>
                    {offlineBanks.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                  10-Digit Account Number *
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <input
                      required
                      inputMode="numeric"
                      maxLength={10}
                      style={{ ...input, flex: 1, minWidth: 0, boxSizing: 'border-box', fontFamily: 'monospace' }}
                      placeholder="0123456789"
                      value={offlineForm.accountNumber}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setOfflineBankVerified(null);
                        setOfflineBankError(null);
                        setOfflineForm({ ...offlineForm, accountNumber: digits, accountName: '' });
                      }}
                    />
                    <button
                      type="button"
                      disabled={offlineBankResolving || !offlineForm.bankCode || !/^\d{10}$/.test(offlineForm.accountNumber)}
                      onClick={() => void verifyOfflineBankAccount(offlineForm.bankCode, offlineForm.accountNumber, offlineForm.bankName)}
                      style={{
                        padding: '0 10px',
                        borderRadius: 8,
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#0f172a',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: offlineBankResolving || !offlineForm.bankCode || !/^\d{10}$/.test(offlineForm.accountNumber) ? 'not-allowed' : 'pointer',
                        opacity: offlineBankResolving || !offlineForm.bankCode || !/^\d{10}$/.test(offlineForm.accountNumber) ? 0.55 : 1,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {offlineBankResolving ? 'Verifying…' : 'Verify'}
                    </button>
                  </div>
                </label>

                <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                  Verified Account Holder Name *
                  <input
                    required
                    readOnly
                    style={{
                      ...input,
                      width: '100%',
                      marginTop: 4,
                      boxSizing: 'border-box',
                      background: offlineBankVerified ? '#ecfdf5' : '#f1f5f9',
                      borderColor: offlineBankVerified ? '#6ee7b7' : '#cbd5e1',
                      color: offlineBankVerified ? '#065f46' : '#64748b',
                      fontWeight: offlineBankVerified ? 700 : 500,
                    }}
                    placeholder={offlineBankResolving ? 'Resolving via Monnify...' : 'Auto-filled after verification'}
                    value={offlineBankVerified?.accountName || ''}
                  />
                </label>
              </div>

              {offlineBankError && (
                <div style={{ padding: '8px 10px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 12, fontWeight: 600 }}>
                  {offlineBankError}
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                Monthly Gross Salary (₦) *
                <input
                  required
                  type="number"
                  min="1000"
                  step="500"
                  style={{ ...input, width: '100%', marginTop: 4, boxSizing: 'border-box' }}
                  placeholder="e.g. 50000"
                  value={offlineForm.proposedSalary}
                  onChange={(e) => setOfflineForm({ ...offlineForm, proposedSalary: e.target.value })}
                />
              </label>

              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                4-Digit Kiosk Check-In PIN (Optional)
                <input
                  maxLength={4}
                  style={{ ...input, width: '100%', marginTop: 4, boxSizing: 'border-box', fontFamily: 'monospace' }}
                  placeholder="Auto-generated if left blank"
                  value={offlineForm.kioskPin}
                  onChange={(e) => setOfflineForm({ ...offlineForm, kioskPin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                />
              </label>

              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                Next of Kin Name &amp; Phone
                <input
                  style={{ ...input, width: '100%', marginTop: 4, boxSizing: 'border-box' }}
                  placeholder="e.g. Amina Abdullahi - 0803..."
                  value={offlineForm.nextOfKinName}
                  onChange={(e) => setOfflineForm({ ...offlineForm, nextOfKinName: e.target.value })}
                />
              </label>
            </div>

            {offlineError && (
              <div style={{ padding: '10px 12px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 12, fontWeight: 650 }}>
                {offlineError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <button
                type="button"
                onClick={() => setOfflineModalOpen(false)}
                style={{
                  padding: '9px 16px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontSize: 13,
                  fontWeight: 650,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  offlineSaving ||
                  offlineBankResolving ||
                  !offlineBankVerified ||
                  offlineBankVerified.bankCode !== offlineForm.bankCode ||
                  offlineBankVerified.accountNumber !== offlineForm.accountNumber
                }
                style={{
                  padding: '9px 20px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#0d9488',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 750,
                  opacity:
                    offlineSaving ||
                    offlineBankResolving ||
                    !offlineBankVerified ||
                    offlineBankVerified.bankCode !== offlineForm.bankCode ||
                    offlineBankVerified.accountNumber !== offlineForm.accountNumber
                      ? 0.55
                      : 1,
                  cursor:
                    offlineSaving ||
                    offlineBankResolving ||
                    !offlineBankVerified ||
                    offlineBankVerified.bankCode !== offlineForm.bankCode ||
                    offlineBankVerified.accountNumber !== offlineForm.accountNumber
                      ? 'not-allowed'
                      : 'pointer',
                }}
              >
                {offlineSaving ? 'Enrolling...' : 'Enroll Offline Staff Member →'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

type OrganizationOption = { id: string; name: string; code: string };
type IntercompanyNote = {
  id: string;
  noteType: string;
  noteNumber: string;
  totalAmountMinor: number;
  currency: string;
  description: string;
  status: string;
  generatedAt: string;
  sourceEntity: { id: string; legalName: string };
  targetEntity: { id: string; legalName: string };
};

export function IntercompanyModule({ setNotice, scope }: { setNotice: (message: string) => void; scope?: string }) {
  const [notes, setNotes] = useState<IntercompanyNote[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [noteType, setNoteType] = useState<'DEBIT_NOTE' | 'CREDIT_NOTE'>('DEBIT_NOTE');
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [selectedNote, setSelectedNote] = useState<IntercompanyNote | null>(null);
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const param = scope && scope !== 'ALL' ? `?subsidiary=${encodeURIComponent(scope)}` : '';
      const [n, o] = await Promise.all([
        api<{ notes: IntercompanyNote[] }>(`/api/intercompany${param}`).catch(() => ({ notes: [] })),
        api<{ organizations: OrganizationOption[] }>('/api/organizations').catch(() => ({ organizations: [] })),
      ]);
      const noteList = Array.isArray(n?.notes) ? n.notes : [];
      const orgList = Array.isArray(o?.organizations) ? o.organizations : [];
      setNotes(noteList);
      setOrganizations(orgList);
      setSource((prev) => prev || orgList[0]?.id || '');
      setTarget((prev) => prev || orgList[1]?.id || orgList[0]?.id || '');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalVolumeMinor = useMemo(() => {
    return notes.reduce((acc, n) => acc + (n.totalAmountMinor || 0), 0);
  }, [notes]);

  const debitNotesCount = useMemo(() => {
    return notes.filter((n) => n.noteType === 'DEBIT_NOTE').length;
  }, [notes]);

  const creditNotesCount = useMemo(() => {
    return notes.filter((n) => n.noteType === 'CREDIT_NOTE').length;
  }, [notes]);

  const reconciledCount = useMemo(() => {
    return notes.filter((n) => n.status === 'RECONCILED').length;
  }, [notes]);

  const createNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!source || !target || source === target) return;
    setSaving(true);
    try {
      const result = await api<{ note: IntercompanyNote }>('/api/intercompany', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceEntityId: source,
          targetEntityId: target,
          noteType,
          amount,
          description,
        }),
      });
      setNotice(`${result.note.noteNumber} issued successfully.`);
      setCreating(false);
      setAmount('');
      setDescription('');
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const reconcile = async (note: IntercompanyNote) => {
    setReconcilingId(note.id);
    try {
      await api(`/api/intercompany/${note.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'RECONCILED' }),
      });
      setNotice(`${note.noteNumber} marked as reconciled.`);
      if (selectedNote?.id === note.id) {
        setSelectedNote({ ...selectedNote, status: 'RECONCILED' });
      }
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setReconcilingId(null);
    }
  };

  const visible = useMemo(() => {
    return notes.filter((n) => {
      if (filter !== 'ALL' && n.status !== filter) return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      const haystack = [
        n.noteNumber,
        n.noteType,
        n.description,
        n.sourceEntity?.legalName,
        n.targetEntity?.legalName,
        n.status,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [notes, filter, query]);

  return (
    <div data-ai-domain="finance">
      <PageHeading
        eyebrow="INTERCOMPANY ACCOUNTING"
        title="Intercompany Notes"
        description="Create and track documented internal charges, shared service cross-allocations, and debit/credit notes between subsidiaries."
        action={
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={secondary} onClick={() => void load()}>
              <RefreshCw size={13} style={{ display: 'inline', marginRight: 6 }} />
              Refresh
            </button>
            <button style={primary} onClick={() => setCreating(true)}>
              + Create Note
            </button>
          </div>
        }
      />

      {/* Top Financial Netting Ribbon */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 12,
          marginBottom: 18,
        }}
      >
        <article style={{ ...card, padding: '16px 18px', background: '#ffffff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: 11, fontWeight: 800 }}>
            <span>TOTAL NOTE VOLUME</span>
            <Wallet size={16} color="var(--brand-primary, #0d8a70)" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: '#0f172a', marginTop: 6 }}>
            {fmt(totalVolumeMinor)}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>Across {notes.length} internal transactions</div>
        </article>

        <article style={{ ...card, padding: '16px 18px', background: '#ffffff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: 11, fontWeight: 800 }}>
            <span>ACTIVE DEBIT NOTES</span>
            <Building2 size={16} color="#2563eb" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: '#2563eb', marginTop: 6 }}>
            {debitNotesCount}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>Receivable by issuing entity</div>
        </article>

        <article style={{ ...card, padding: '16px 18px', background: '#ffffff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: 11, fontWeight: 800 }}>
            <span>ACTIVE CREDIT NOTES</span>
            <CreditCard size={16} color="#7c3aed" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: '#7c3aed', marginTop: 6 }}>
            {creditNotesCount}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>Payable by issuing entity</div>
        </article>

        <article style={{ ...card, padding: '16px 18px', background: '#ffffff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: 11, fontWeight: 800 }}>
            <span>SETTLEMENT RATIO</span>
            <ShieldCheck size={16} color="#059669" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: '#059669', marginTop: 6 }}>
            {notes.length ? `${Math.round((reconciledCount / notes.length) * 100)}%` : '—'}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>{reconciledCount} reconciled to date</div>
        </article>
      </div>

      {/* Main Ledger Section */}
      <section style={{ ...card, padding: 20 }}>
        {/* Controls Toolbar */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 16,
            paddingBottom: 14,
            borderBottom: '1px solid #f1f5f9',
          }}
        >
          {/* Status Filter Tabs */}
          <div style={{ display: 'flex', gap: 6 }}>
            {[
              { id: 'ALL', label: 'All Notes', count: notes.length },
              { id: 'DRAFT', label: 'Draft', count: notes.filter((n) => n.status === 'DRAFT').length },
              { id: 'ISSUED', label: 'Issued', count: notes.filter((n) => n.status === 'ISSUED').length },
              { id: 'RECONCILED', label: 'Reconciled', count: reconciledCount },
            ].map((tab) => {
              const active = filter === tab.id;
  return (
                <button
                  key={tab.id}
                  onClick={() => setFilter(tab.id)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: 8,
                    border: active ? '1.5px solid #ea580c' : '1px solid #e2e8f0',
                    background: active ? '#fff7ed' : '#ffffff',
                    color: active ? '#ea580c' : '#64748b',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    transition: 'all 0.15s ease',
                  }}
                >
                  <span>{tab.label}</span>
                  <span
                    style={{
                      padding: '1px 6px',
                      borderRadius: 10,
                      background: active ? '#ea580c' : '#f1f5f9',
                      color: active ? '#ffffff' : '#64748b',
                      fontSize: 10,
                      fontWeight: 800,
                    }}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Box */}
          <div style={{ position: 'relative', width: '100%', maxWidth: 360 }}>
            <Search
              size={14}
              color="#94a3b8"
              style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              style={{
                ...input,
                paddingLeft: 34,
                fontSize: 12,
                borderRadius: 8,
              }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search note #, description, or subsidiary..."
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                style={{
                  position: 'absolute',
                  right: 8,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 0,
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Content Body */}
        {loading ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: '#64748b' }}>
            <RefreshCw size={24} color="var(--brand-primary, #0d8a70)" className="animate-spin" style={{ margin: '0 auto 12px', display: 'block' }} />
            <strong style={{ fontSize: 14, color: '#0f172a' }}>Loading intercompany ledger...</strong>
            <p style={{ fontSize: 12, color: '#94a3b8', margin: '4px 0 0' }}>Reconciling multi-entity debit and credit records</p>
          </div>
        ) : error ? (
          <StateMessage value={error} retry={() => void load()} />
        ) : visible.length === 0 ? (
          /* Premium Rich Empty State */
          <div
            style={{
              padding: '48px 24px',
              textAlign: 'center',
              background: '#f8fafc',
              borderRadius: 12,
              border: '1.5px dashed #cbd5e1',
              margin: '10px 0',
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                background: '#ffedd5',
                color: '#ea580c',
                display: 'grid',
                placeItems: 'center',
                margin: '0 auto 14px',
              }}
            >
              <Building2 size={28} />
            </div>
            <h3 style={{ fontSize: 16, fontWeight: 800, color: '#0f172a', margin: '0 0 6px' }}>
              {query || filter !== 'ALL' ? 'No Matching Intercompany Notes Found' : 'No Intercompany Notes Issued Yet'}
            </h3>
            <p style={{ fontSize: 13, color: '#64748b', maxWidth: 480, margin: '0 auto 18px', lineHeight: 1.5 }}>
              {query || filter !== 'ALL'
                ? 'Try broadening your search keyword or switching between Draft, Issued, and Reconciled tabs.'
                : 'Intercompany notes enable transparent cost sharing, shared services cross-billing, and formal debtor/creditor balancing between BEMS Group subsidiaries.'}
            </p>
            {query || filter !== 'ALL' ? (
              <button
                style={secondary}
                onClick={() => {
                  setQuery('');
                  setFilter('ALL');
                }}
              >
                Clear Search & Filters
              </button>
            ) : (
              <button style={primary} onClick={() => setCreating(true)}>
                + Issue First Intercompany Note
              </button>
            )}
          </div>
        ) : (
          /* High-End Intercompany Table */
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 880, fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', textAlign: 'left' }}>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>NOTE NUMBER</th>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>TYPE</th>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>TRANSFER FLOW</th>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>AMOUNT</th>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>STATUS</th>
                  <th style={{ padding: '12px 14px', fontWeight: 700 }}>GENERATED</th>
                  <th style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 700 }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((n) => {
                  const isDebit = n.noteType === 'DEBIT_NOTE';
                  const isReconciled = n.status === 'RECONCILED';
  return (
                    <tr
                      key={n.id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      {/* Note Number */}
                      <td style={{ padding: '12px 14px' }}>
                        <strong style={{ color: '#0f172a', fontWeight: 800 }}>{n.noteNumber}</strong>
                      </td>

                      {/* Note Type */}
                      <td style={{ padding: '12px 14px' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: 10,
                            fontWeight: 800,
                            letterSpacing: '.04em',
                            background: isDebit ? '#eff6ff' : '#faf5ff',
                            color: isDebit ? '#1d4ed8' : '#7c3aed',
                            border: `1px solid ${isDebit ? '#bfdbfe' : '#e9d5ff'}`,
                          }}
                        >
                          {isDebit ? 'DEBIT NOTE' : 'CREDIT NOTE'}
                        </span>
                      </td>

                      {/* Transfer Flow */}
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 700, color: '#0f172a' }}>{n.sourceEntity.legalName}</span>
                          <span style={{ color: '#ea580c', fontWeight: 900 }}>→</span>
                          <span style={{ fontWeight: 700, color: '#334155' }}>{n.targetEntity.legalName}</span>
                        </div>
                        <small style={{ display: 'block', color: '#64748b', marginTop: 3, maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {n.description}
                        </small>
                      </td>

                      {/* Amount */}
                      <td style={{ padding: '12px 14px' }}>
                        <strong style={{ color: '#0f172a', fontSize: 13 }}>
                          {fmt(n.totalAmountMinor)}
                        </strong>
                      </td>

                      {/* Status */}
                      <td style={{ padding: '12px 14px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: 11,
                            fontWeight: 700,
                            background: isReconciled ? '#ecfdf5' : '#fffbeb',
                            color: isReconciled ? '#059669' : '#d97706',
                            border: `1px solid ${isReconciled ? '#a7f3d0' : '#fde68a'}`,
                          }}
                        >
                          {isReconciled ? '✓ Reconciled' : n.status}
                        </span>
                      </td>

                      {/* Generated Date */}
                      <td style={{ padding: '12px 14px', color: '#64748b', whiteSpace: 'nowrap' }}>
                        {date(n.generatedAt)}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                          <button
                            onClick={() => setSelectedNote(n)}
                            style={{
                              padding: '5px 10px',
                              borderRadius: 6,
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              color: '#0f172a',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Voucher →
                          </button>
                          {!isReconciled && (
                            <button
                              onClick={() => void reconcile(n)}
                              disabled={reconcilingId === n.id}
                              style={{
                                padding: '5px 10px',
                                borderRadius: 6,
                                border: '1px solid #fed7aa',
                                background: '#fff7ed',
                                color: '#ea580c',
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {reconcilingId === n.id ? 'Reconciling…' : 'Reconcile'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Brand New Dedicated Intercompany Note Modal */}
      {creating && (
        <div
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCreating(false);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            display: 'grid',
            placeItems: 'center',
            padding: 20,
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="intercompany-modal-title"
            style={{
              width: 'min(640px, 100%)',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: '#ffffff',
              borderRadius: 16,
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            }}
          >
            {/* Modal Header */}
            <header
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 16,
                padding: '20px 24px',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: '#ffedd5',
                    color: '#ea580c',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Building2 size={20} />
                </div>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#ea580c', textTransform: 'uppercase' }}>
                    GROUP ACCOUNTING ENTRY
                  </span>
                  <h2 id="intercompany-modal-title" style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 800, color: '#0f172a' }}>
                    Issue Intercompany Note
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreating(false)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  color: '#64748b',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </header>

            {/* Modal Form */}
            <form onSubmit={createNote} style={{ padding: 24, display: 'grid', gap: 16 }}>
              {/* Entity Transfer Selector */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto 1fr',
                  gap: 12,
                  alignItems: 'center',
                  padding: 16,
                  borderRadius: 12,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    From Company (Origin)
                  </label>
                  <select
                    style={{ ...input, marginTop: 4, fontSize: 13 }}
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                  >
                    {organizations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ color: '#ea580c', fontWeight: 900, fontSize: 20, paddingTop: 14 }}>
                  ➔
                </div>

                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    To Company (Counterparty)
                  </label>
                  <select
                    style={{ ...input, marginTop: 4, fontSize: 13 }}
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  >
                    {organizations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {source === target && (
                <div style={{ padding: '8px 12px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 11 }}>
                  Source and Target companies must be distinct subsidiaries.
                </div>
              )}

              {/* Note Type & Amount */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Note Classification
                  </label>
                  <select
                    style={{ ...input, marginTop: 4, fontSize: 13 }}
                    value={noteType}
                    onChange={(e) => setNoteType(e.target.value as 'DEBIT_NOTE' | 'CREDIT_NOTE')}
                  >
                    <option value="DEBIT_NOTE">Debit Note (Receivable)</option>
                    <option value="CREDIT_NOTE">Credit Note (Payable)</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Transaction Amount (₦)
                  </label>
                  <input
                    style={{ ...input, marginTop: 4, fontSize: 13 }}
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="e.g. 500000"
                  />
                  {amount && !isNaN(parseFloat(amount)) && (
                    <small style={{ display: 'block', color: '#059669', fontWeight: 700, marginTop: 3 }}>
                      = {fmt(Math.round(parseFloat(amount) * 100))}
                    </small>
                  )}
                </div>
              </div>

              {/* Description & Basis */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                  Operational Reason & Charge Basis
                </label>
                <textarea
                  style={{ ...input, marginTop: 4, minHeight: 84, fontSize: 13, resize: 'vertical' }}
                  required
                  minLength={5}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detail the services rendered, shared facility costs, equipment usage, or staff loan basis..."
                />
              </div>

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button type="button" style={secondary} onClick={() => setCreating(false)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  style={primary}
                  disabled={saving || !amount || source === target || !description.trim()}
                >
                  {saving ? 'Creating Note…' : 'Issue Intercompany Note'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Official Intercompany Note Voucher Modal */}
      {selectedNote && (
        <div
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedNote(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            display: 'grid',
            placeItems: 'center',
            padding: 20,
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="voucher-modal-title"
            style={{
              width: 'min(640px, 100%)',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: '#ffffff',
              borderRadius: 16,
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            }}
          >
            {/* Voucher Header */}
            <header
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 16,
                padding: '20px 24px',
                borderBottom: '2px solid #ea580c',
                background: '#fafafa',
              }}
            >
              <div>
                <span style={{ fontSize: 11, fontWeight: 900, color: '#ea580c', letterSpacing: '.08em' }}>
                  BEMS GROUP · INTERCOMPANY VOUCHER
                </span>
                <h2 id="voucher-modal-title" style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 900, color: '#0f172a' }}>
                  {selectedNote.noteNumber}
                </h2>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 800,
                    background: selectedNote.status === 'RECONCILED' ? '#ecfdf5' : '#fff7ed',
                    color: selectedNote.status === 'RECONCILED' ? '#059669' : '#ea580c',
                    border: `1px solid ${selectedNote.status === 'RECONCILED' ? '#a7f3d0' : '#fed7aa'}`,
                  }}
                >
                  {selectedNote.status}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedNote(null)}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: '1px solid #e2e8f0',
                    background: '#ffffff',
                    color: '#64748b',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            </header>

            {/* Voucher Body */}
            <div style={{ padding: 24, display: 'grid', gap: 18 }}>
              {/* Counterparties Comparison */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 12, alignItems: 'center' }}>
                <div style={{ padding: 14, borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Issuing Origin Entity
                  </span>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                    {selectedNote.sourceEntity.legalName}
                  </div>
                </div>

                <div style={{ color: '#ea580c', fontWeight: 900, fontSize: 18 }}>➔</div>

                <div style={{ padding: 14, borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Debited / Credited Entity
                  </span>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                    {selectedNote.targetEntity.legalName}
                  </div>
                </div>
              </div>

              {/* Financial Breakdown Card */}
              <div style={{ padding: 16, borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, borderBottom: '1px solid #e2e8f0', paddingBottom: 10 }}>
                  <span style={{ fontSize: 12, color: '#64748b' }}>Accounting Classification</span>
                  <strong style={{ color: '#0f172a' }}>{selectedNote.noteType.replaceAll('_', ' ')}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, borderBottom: '1px solid #e2e8f0', paddingBottom: 10 }}>
                  <span style={{ fontSize: 12, color: '#64748b' }}>Issuance Date</span>
                  <strong style={{ color: '#0f172a' }}>{date(selectedNote.generatedAt)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>Voucher Total</span>
                  <strong style={{ fontSize: 20, fontWeight: 900, color: '#059669' }}>
                    {fmt(selectedNote.totalAmountMinor)}
                  </strong>
                </div>
              </div>

              {/* Reason & Audit Basis */}
              <div style={{ padding: 14, borderRadius: 10, background: '#ffffff', border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: 10, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                  Reason & Allocation Basis
                </span>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#334155', lineHeight: 1.5 }}>
                  {selectedNote.description}
                </p>
              </div>

              {/* Voucher Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
                <button type="button" style={secondary} onClick={() => setSelectedNote(null)}>
                  Close
                </button>
                {selectedNote.status !== 'RECONCILED' && (
                  <button
                    type="button"
                    style={primary}
                    disabled={reconcilingId === selectedNote.id}
                    onClick={() => void reconcile(selectedNote)}
                  >
                    {reconcilingId === selectedNote.id ? 'Reconciling…' : '✓ Mark as Reconciled'}
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

type AuditRow = {
  id: string;
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  targetType: string;
  targetId: string;
  action: string;
  module?: string;
  organizationName?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  deviceLabel?: string | null;
  beforeHash?: string | null;
  afterHash?: string | null;
  correlationId?: string;
  metadata: string | null;
  createdAt: string;
  groupId: string;
  subsidiaryId: string | null;
};

const AUDIT_MODULES = [
  { key: 'ALL', label: 'All Modules' },
  { key: 'WALLET', label: 'Wallet & Treasury' },
  { key: 'REQUESTS', label: 'Fund Requests' },
  { key: 'PAYROLL', label: 'Payroll' },
  { key: 'ACCOUNTING', label: 'Accounting' },
  { key: 'CONTROL_CENTER', label: 'Control Center & Security' },
  { key: 'VENDORS', label: 'Vendors & POs' },
  { key: 'HR', label: 'HR & Staff' },
  { key: 'ATTENDANCE', label: 'Attendance' },
  { key: 'PROJECTS', label: 'Projects' },
] as const;

export function AuditLogsModule({ setNotice, scope }: { setNotice: (message: string) => void; scope?: string }) {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('ALL');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [selected, setSelected] = useState<AuditRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const subParam = scope && scope !== 'ALL' ? `&subsidiary=${encodeURIComponent(scope)}` : '';
      const modParam = moduleFilter !== 'ALL' ? `&module=${encodeURIComponent(moduleFilter)}` : '';
      const data = await api<{ logs: AuditRow[] }>(`/api/audit?limit=350${subParam}${modParam}`);
      setRows(data.logs || []);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [scope, moduleFilter]);

  useEffect(() => { void load(); }, [load]);

  const actions = [...new Set(rows.map(r => r.action))];
  const filtered = rows.filter(r =>
    (action === 'ALL' || r.action === action) &&
    `${r.actorName} ${r.actorRole} ${r.action} ${r.module || ''} ${r.targetType} ${r.targetId} ${r.ipAddress || ''} ${r.deviceLabel || ''} ${r.organizationName || ''} ${r.metadata || ''}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );

  const financialCount = rows.filter(r => ['WALLET', 'REQUESTS', 'PAYROLL', 'ACCOUNTING'].includes((r.module || '').toUpperCase())).length;
  const securityCount = rows.filter(r => ['CONTROL_CENTER', 'WALLET'].includes((r.module || '').toUpperCase())).length;
  const uniqueActors = new Set(rows.map(r => r.actorName)).size;

  const exportRows = () => {
    const csv = [
      ['Timestamp', 'Module', 'Action', 'Actor', 'Role', 'Entity', 'IP Address', 'Device', 'Target Type', 'Target ID', 'Correlation ID', 'Metadata'],
      ...filtered.map(r => [
        r.createdAt,
        r.module || 'SYSTEM',
        r.action,
        r.actorName,
        r.actorRole,
        r.organizationName || r.subsidiaryId || 'Group',
        r.ipAddress || '',
        r.deviceLabel || '',
        r.targetType,
        r.targetId,
        r.correlationId || '',
        r.metadata || '',
      ]),
    ].map(row => row.map(v => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    link.download = `bems-system-audit-${moduleFilter.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    setNotice(`Exported ${filtered.length} forensic audit events.`);
  };

  let parsedMeta: string | null = null;
  if (selected?.metadata) {
    try {
      parsedMeta = JSON.stringify(JSON.parse(selected.metadata), null, 2);
    } catch {
      parsedMeta = selected.metadata;
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <PageHeading
        eyebrow="FORENSIC CONTROL EVIDENCE"
        title="System-Wide Audit Log"
        description="End-to-end immutable audit trail across every ERP module with actor, timestamp, entity, IP, device, and payload inspection."
        action={<button style={secondary} onClick={exportRows}>↓ Export Forensic CSV</button>}
      />

      {/* 4 KPI CARDS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
        <div style={{ background: 'linear-gradient(135deg, #ea580c, #f97316)', borderRadius: 12, padding: '14px 16px', color: '#fff', boxShadow: '0 4px 14px rgba(234, 88, 12, 0.22)' }}>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', opacity: 0.9, textTransform: 'uppercase' }}>Total Audit Events</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{rows.length}</div>
          <div style={{ fontSize: 11, opacity: 0.9 }}>{moduleFilter === 'ALL' ? 'Across all modules' : `Filtered: ${moduleFilter}`}</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b', textTransform: 'uppercase' }}>Financial & Treasury</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#059669', marginTop: 4 }}>{financialCount}</div>
          <div style={{ fontSize: 11, color: '#64748b' }}>Wallet, requests, payroll & ledger</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b', textTransform: 'uppercase' }}>Security & Governance</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>{securityCount}</div>
          <div style={{ fontSize: 11, color: '#64748b' }}>PIN, OTP, policy & admin actions</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b', textTransform: 'uppercase' }}>Active Actors</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>{uniqueActors}</div>
          <div style={{ fontSize: 11, color: '#64748b' }}>Distinct users recorded</div>
        </div>
      </div>

      {/* MODULE CHIPS */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {AUDIT_MODULES.map((m) => {
          const active = m.key === moduleFilter;
  return (
            <button
              key={m.key}
              type="button"
              onClick={() => setModuleFilter(m.key)}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
                border: active ? '1px solid #ea580c' : '1px solid #cbd5e1',
                background: active ? 'linear-gradient(135deg, #ea580c, #f97316)' : '#ffffff',
                color: active ? '#ffffff' : '#334155',
              }}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {/* SEARCH + ACTION FILTER BAR */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '12px 14px', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          style={{ ...input, flex: 1, minWidth: 240 }}
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search actor, action, module, IP, device, entity, or record ID…"
        />
        <select style={{ ...input, width: 'auto', minWidth: 190 }} value={action} onChange={e => setAction(e.target.value)}>
          <option value="ALL">All actions</option>
          {actions.map(a => <option key={a} value={a}>{a.replaceAll('_', ' ')}</option>)}
        </select>
        <button style={secondary} onClick={() => void load()}>↻ Refresh</button>
      </div>

      {error && <StateMessage value={error} retry={() => void load()} />}

      {/* DENSE TABLE */}
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 13.5, color: '#0f172a' }}>Audit Event Register</strong>
          <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: '#f1f5f9', color: '#334155', border: '1px solid #e2e8f0' }}>
            {filtered.length} Events
          </span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 920, fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                {['DATE & TIME', 'MODULE', 'ACTION', 'ACTOR & ROLE', 'ENTITY', 'IP / DEVICE', 'TARGET', 'INSPECT'].map(h => (
                  <th key={h} style={{ padding: '9px 12px', textAlign: 'left', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: '#64748b' }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Loading system audit events…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No audit events match the selected module or search filter.</td></tr>
              ) : (
                filtered.map(r => (
                  <tr
                    key={r.id}
                    onClick={() => setSelected(r)}
                    style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }}
                    className="hover:bg-orange-50/40"
                  >
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: '#334155' }}>
                      {new Date(r.createdAt).toLocaleString('en-NG')}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <span style={{ padding: '2px 7px', borderRadius: 5, fontSize: 10.5, fontWeight: 700, background: '#f1f5f9', color: '#334155', border: '1px solid #e2e8f0' }}>
                        {r.module || 'SYSTEM'}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', fontWeight: 700, color: '#0f172a' }}>{r.action.replaceAll('_', ' ')}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{r.actorName}</div>
                      <div style={{ fontSize: 10.5, color: '#64748b' }}>{r.actorRole}</div>
                    </td>
                    <td style={{ padding: '10px 12px', color: '#475569' }}>{r.organizationName || 'BEMS Group'}</td>
                    <td style={{ padding: '10px 12px', fontSize: 11, color: '#475569' }}>
                      <div>{r.ipAddress || '—'}</div>
                      <div style={{ color: '#64748b' }}>{r.deviceLabel || 'Server / Internal'}</div>
                    </td>
                    <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono-tech, monospace)', fontSize: 11, color: '#475569' }}>
                      {r.targetType} · {r.targetId.slice(0, 12)}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setSelected(r); }}
                        style={{ padding: '4px 9px', borderRadius: 6, border: '1px solid #fed7aa', background: '#fff7ed', color: '#c2410c', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* FORENSIC SLIDE-OVER AUDIT DRAWER */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Audit Event Dossier"
          onClick={() => setSelected(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(15, 23, 42, 0.45)', display: 'flex', justifyContent: 'flex-end' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 480, height: '100vh', overflowY: 'auto', background: '#ffffff', borderLeft: '1px solid #e2e8f0', boxShadow: '-12px 0 40px rgba(15, 23, 42, 0.2)', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid #e2e8f0', paddingBottom: 12 }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', color: '#ea580c', textTransform: 'uppercase' }}>
                  EVENT #{selected.id.slice(0, 8)} · {selected.module || 'SYSTEM'}
                </div>
                <h3 style={{ margin: '4px 0 0', fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
                  {selected.action.replaceAll('_', ' ')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                style={{ padding: '5px 10px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                Close
              </button>
            </div>

            <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 10, padding: '10px 12px', fontSize: 12.5, color: '#065f46' }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 3 }}>Summary of Action</div>
              <div>
                <strong>{selected.actorName}</strong> ({selected.actorRole}) performed <strong>{selected.action.replaceAll('_', ' ')}</strong> on {selected.targetType} ({selected.targetId.slice(0, 12)}).
              </div>
            </div>

            <div>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>Session &amp; Security Context</div>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden', fontSize: 12 }}>
                {[
                  ['Timestamp', new Date(selected.createdAt).toLocaleString('en-NG')],
                  ['Status / Outcome', '✓ Recorded'],
                  ['Authorizing Actor', selected.actorName],
                  ['Role', selected.actorRole],
                  ['Entity / Scope', selected.organizationName || 'BEMS Group'],
                  ['Device / Client', selected.deviceLabel || 'Server / Internal'],
                  ['IP Address', selected.ipAddress || '—'],
                  ['Correlation ID', selected.correlationId || selected.id],
                ].map(([k, v], i) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 12px', background: i % 2 === 0 ? '#ffffff' : '#f8fafc', borderBottom: '1px solid #f1f5f9' }}>
                    <span style={{ color: '#64748b' }}>{k}</span>
                    <strong style={{ color: '#0f172a', textAlign: 'right', wordBreak: 'break-all' }}>{v}</strong>
                  </div>
                ))}
              </div>
            </div>

            {selected.userAgent && (
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 10, fontSize: 11 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Full User-Agent</div>
                <div style={{ color: '#334155', fontFamily: 'monospace', marginTop: 2, wordBreak: 'break-all' }}>{selected.userAgent}</div>
              </div>
            )}

            <div>
              <div style={{ fontSize: 10, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>Technical Payload Data</div>
              <pre style={{ margin: 0, background: '#0f172a', borderRadius: 10, padding: 12, fontSize: 11.5, color: '#e2e8f0', overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {parsedMeta || 'No additional JSON payload recorded.'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type OrgRecord = { id:string; name:string; code:string; defaultCurrency:string; timezone:string };
type SettingRecord = Record<string, unknown>;
const defaultSettings: Record<string, SettingRecord> = {
  'approval.controls': { requireDecisionReason: true, requireAssignedDisbursementOwner: false },
  'notifications.preferences': { taskAssignmentAlerts: true, reviewEvidenceAlerts: true },
  'data.retention': { auditYears: 7, receiptYears: 7, exportFormat: 'CSV' },
  'ai.access': buildDefaultAiAccessMatrix(),
};
type MobileGateItem = {
  appId: string;
  appName: string;
  packageName: string;
  minimumAllowedVersion: string;
  latestVersionAvailable: string;
  forceUpdate: boolean;
  directDownloadUrl: string;
  upgradePromptNotes: string | null;
};

const initialGates: Record<string, MobileGateItem> = {
  GMD_APP: {
    appId: 'GMD_APP',
    appName: 'BEMS GMD Executive Cockpit',
    packageName: 'com.bemsgroup.gmd_ai',
    minimumAllowedVersion: '1.0.0',
    latestVersionAvailable: '1.0.0',
    forceUpdate: false,
    directDownloadUrl: 'https://bemserp.work/download/gmd-app.apk',
    upgradePromptNotes: 'Initial production release v1.0.0.',
  },
  STAFF_APP: {
    appId: 'STAFF_APP',
    appName: 'BEMS Staff Portal',
    packageName: 'com.bemsgroup.staff',
    minimumAllowedVersion: '1.0.0',
    latestVersionAvailable: '1.0.0',
    forceUpdate: false,
    directDownloadUrl: 'https://bemserp.work/download/staff-app.apk',
    upgradePromptNotes: 'Initial production release v1.0.0.',
  },
};

export function WorkspaceSettingsModule({ businessName, setNotice, initialSection = 'Organization', standalone = false }: { businessName: string; setNotice: (message: string) => void; initialSection?: string; standalone?: boolean }) {
  const [organizations,setOrganizations]=useState<OrgRecord[]>([]);const [organizationId,setOrganizationId]=useState('');const [settings,setSettings]=useState<Record<string,SettingRecord>>(defaultSettings);const [profile,setProfile]=useState({name:'',currency:'NGN',timezone:'Africa/Lagos'});
  const [section,setSection]=useState(initialSection || 'Organization');
  const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [saving,setSaving]=useState(false);

  // Mobile App Gate and Upload States
  const [mobileGates, setMobileGates] = useState<Record<string, MobileGateItem>>(initialGates);
  const [loadingMobile, setLoadingMobile] = useState(false);
  const [savingGates, setSavingGates] = useState(false);
  const [gmdFile, setGmdFile] = useState<File | null>(null);
  const [staffFile, setStaffFile] = useState<File | null>(null);
  const [gmdVersion, setGmdVersion] = useState('1.0.0');
  const [staffVersion, setStaffVersion] = useState('1.0.0');
  const [gmdApplyMin, setGmdApplyMin] = useState(false);
  const [staffApplyMin, setStaffApplyMin] = useState(false);
  const [uploadingGmd, setUploadingGmd] = useState(false);
  const [uploadingStaff, setUploadingStaff] = useState(false);

  // BEMi Voice Governance States
  const [bemiVoiceList, setBemiVoiceList] = useState<SpeechSynthesisVoice[]>([]);
  const [bemiVoiceSettings, setBemiVoiceSettings] = useState({
    enabled: true,
    voiceURI: '',
    rate: 0.94,
    pitch: 1.05,
  });
  const [isTestingVoice, setIsTestingVoice] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const updateVoices = () => {
      const all = window.speechSynthesis.getVoices();
      setBemiVoiceList(all || []);
    };
    updateVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
    try {
      const saved = localStorage.getItem('bemi_voice_settings');
      if (saved) setBemiVoiceSettings((prev) => ({ ...prev, ...JSON.parse(saved) }));
    } catch {}
  }, []);

  const updateBemiVoiceSetting = (patch: Partial<typeof bemiVoiceSettings>) => {
    setBemiVoiceSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem('bemi_voice_settings', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const testBemiVoice = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    if (isTestingVoice) {
      setIsTestingVoice(false);
      return;
    }
    const testText = `Welcome Dr Pastra. My name is BEMi, your Executive Assistant. This is the ${businessName} workspace. Click on continue to dashboard to proceed and view your intelligence and expenditure insights for today.`;
    const utterance = new SpeechSynthesisUtterance(testText);
    utterance.rate = bemiVoiceSettings.rate;
    utterance.pitch = bemiVoiceSettings.pitch;
    if (bemiVoiceSettings.voiceURI) {
      const match = bemiVoiceList.find((v) => v.voiceURI === bemiVoiceSettings.voiceURI);
      if (match) utterance.voice = match;
    } else {
      const defaultFemale = bemiVoiceList.find(
        (v) =>
          v.lang.startsWith('en') &&
          (v.name.includes('Samantha') ||
            v.name.includes('Karen') ||
            v.name.includes('Serena') ||
            v.name.includes('Google UK English Female') ||
            v.name.includes('Victoria') ||
            v.name.toLowerCase().includes('female'))
      );
      if (defaultFemale) utterance.voice = defaultFemale;
    }
    utterance.onstart = () => setIsTestingVoice(true);
    utterance.onend = () => setIsTestingVoice(false);
    utterance.onerror = () => setIsTestingVoice(false);
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    if (initialSection) {
      setSection(initialSection === 'Mobile App Version Control' ? 'Mobile App Settings' : initialSection);
    }
  }, [initialSection]);

  const loadMobileData = useCallback(async () => {
    try {
      setLoadingMobile(true);
      const res = await fetch('/api/admin/mobile-apps');
      if (res.ok) {
        const data = await res.json();
        if (data.gates) {
          setMobileGates(prev => ({ ...prev, ...data.gates }));
        }
      }
    } catch {
      // Retain fallback
    } finally {
      setLoadingMobile(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'Mobile App Settings' || section === 'Mobile App Version Control') {
      void loadMobileData();
    }
  }, [section, loadMobileData]);

  const handleMobileGateChange = (appId: string, field: keyof MobileGateItem, value: any) => {
    setMobileGates(prev => ({
      ...prev,
      [appId]: {
        ...prev[appId],
        [field]: value,
      },
    }));
  };

  const saveMobileGates = async () => {
    try {
      setSavingGates(true);
      await Promise.all([
        fetch('/api/admin/mobile-apps', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mobileGates.GMD_APP),
        }),
        fetch('/api/admin/mobile-apps', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mobileGates.STAFF_APP),
        }),
      ]);
      setNotice('✓ Mobile Gate rules saved! Minimum allowed versions enforced immediately across all mobile devices.');
      await loadMobileData();
    } catch {
      setNotice('Error saving mobile gate rules.');
    } finally {
      setSavingGates(false);
    }
  };

  const uploadMobileApk = async (appId: 'GMD_APP' | 'STAFF_APP') => {
    const isGmd = appId === 'GMD_APP';
    const file = isGmd ? gmdFile : staffFile;
    const version = isGmd ? gmdVersion : staffVersion;
    const applyAsMin = isGmd ? gmdApplyMin : staffApplyMin;
    if (!file) {
      setNotice(`Please select an APK file for ${isGmd ? 'BEMS GMD Executive Cockpit' : 'BEMS Staff Portal'}.`);
      return;
    }
    try {
      if (isGmd) setUploadingGmd(true);
      else setUploadingStaff(true);
      const formData = new FormData();
      formData.append('file', file);
      formData.append('appId', appId);
      formData.append('version', version);
      formData.append('applyAsMin', applyAsMin ? 'true' : 'false');
      formData.append('notes', mobileGates[appId]?.upgradePromptNotes || '');
      const res = await fetch('/api/admin/mobile-apps/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to deploy APK');
      setNotice(`✓ Successfully uploaded ${isGmd ? 'BEMS GMD Cockpit' : 'BEMS Staff Portal'} v${version} (${data.release?.fileSize || 'Done'})!`);
      if (isGmd) setGmdFile(null);
      else setStaffFile(null);
      await loadMobileData();
    } catch (err: any) {
      setNotice(err.message || 'Error uploading APK.');
    } finally {
      if (isGmd) setUploadingGmd(false);
      else setUploadingStaff(false);
    }
  };

  const load=useCallback(async()=>{setLoading(true);setError('');try{const data=await api<{organizations:OrgRecord[]}>('/api/organizations');setOrganizations(data.organizations);const found=data.organizations.find(o=>o.name.toLowerCase()===businessName.toLowerCase())||data.organizations[0];if(found){setOrganizationId(found.id);setProfile({name:found.name,currency:found.defaultCurrency,timezone:found.timezone});const saved=await api<{settings:Record<string,SettingRecord>}>(`/api/settings?organizationId=${encodeURIComponent(found.id)}`);setSettings({...defaultSettings,...saved.settings})}}catch(e){setError(errorText(e))}finally{setLoading(false)}},[businessName]);useEffect(()=>{void load()},[load]);
  const switchOrg=async(id:string)=>{setOrganizationId(id);const org=organizations.find(x=>x.id===id);if(org)setProfile({name:org.name,currency:org.defaultCurrency,timezone:org.timezone});try{const saved=await api<{settings:Record<string,SettingRecord>}>(`/api/settings?organizationId=${encodeURIComponent(id)}`);setSettings({...defaultSettings,...saved.settings})}catch(e){setError(errorText(e))}};
  const save=async()=>{setSaving(true);setError('');try{if(section==='Organization'){await api(`/api/organizations/${organizationId}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({legalName:profile.name,defaultCurrency:profile.currency,timezone:profile.timezone})})}else{const key=section==='Approval controls'?'approval.controls':section==='AI & Copilot Access'?'ai.access':section==='Notifications'?'notifications.preferences':'data.retention';await api('/api/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({organizationId,key,value:settings[key]})})}setNotice(`${section} settings saved.`);await load()}catch(e){setError(errorText(e))}finally{setSaving(false)}};
  const current=settings[section==='Approval controls'?'approval.controls':section==='AI & Copilot Access'?'ai.access':section==='Notifications'?'notifications.preferences':'data.retention']||{};
  const toggle=(key:string)=>setSettings(prev=>{const group=section==='Approval controls'?'approval.controls':section==='AI & Copilot Access'?'ai.access':'notifications.preferences';const curVal=prev[group]?.[key];const nextVal=group==='ai.access'?!(curVal!==false):!curVal;return {...prev,[group]:{...prev[group],[key]:nextVal}}});
  const setBulkAiAccess=(mode:'read'|'write',enabled:boolean)=>setSettings(prev=>{const nextAi={...normalizeAiAccessMatrix(prev['ai.access'] as Record<string,unknown>)};for(const s of AI_ACCESS_SCOPES){nextAi[`${s.key}.${mode}`]=enabled}return {...prev,'ai.access':nextAi}});
  const aiMatrix = useMemo(() => normalizeAiAccessMatrix(settings['ai.access'] as Record<string, unknown>), [settings]);
  const titles=['Organization','Approval controls','Notifications','Data & retention','Mobile App Settings'];
  const isMobileSection = section === 'Mobile App Settings' || section === 'Mobile App Version Control';

  return <>{!standalone && <PageHeading eyebrow="GROUP ADMINISTRATION" title="Settings" description="Manage saved company profiles, approval controls, AI copilot access, notifications, and mobile app version gates."/>}<section style={{...card,display:'grid',gridTemplateColumns:standalone?'1fr':'220px 1fr',gap:22,minHeight:450}}>{!standalone && <nav style={{display:'grid',alignContent:'start',gap:6}}>{titles.map(t=><button key={t} style={(section===t || (t==='Mobile App Settings' && isMobileSection))?{...primary,textAlign:'left'}:{...secondary,textAlign:'left'}} onClick={()=>setSection(t)}>{t}</button>)}</nav>}<div>{loading?<p>Loading settings…</p>:error?<StateMessage value={error} retry={()=>void load()}/>:<><div style={{display:'flex',justifyContent:'space-between',gap:16,alignItems:'center',flexWrap:'wrap',marginBottom:16}}><div><small style={{color:'#7788a0',fontWeight:800}}>{section.toUpperCase()}</small><h2 style={{margin:'5px 0 0',fontSize:22,color:'#0f172a'}}>{isMobileSection ? 'Mobile App Settings & Version Control' : `${section} settings`}</h2></div>{!isMobileSection&&<select style={{...input,width:'auto',minWidth:260}} value={organizationId} onChange={e=>void switchOrg(e.target.value)}>{organizations.map(o=><option value={o.id} key={o.id}>{o.name}</option>)}</select>}</div>{section==='Organization'?<div style={{display:'grid',gap:12,maxWidth:650}}><label>Legal name<input style={{...input,display:'block',marginTop:4}} value={profile.name} onChange={e=>setProfile(p=>({...p,name:e.target.value}))}/></label><label>Default currency<select style={{...input,display:'block',marginTop:4}} value={profile.currency} onChange={e=>setProfile(p=>({...p,currency:e.target.value}))}><option value="NGN">NGN — Nigerian naira</option><option value="USD">USD — US dollar</option><option value="GBP">GBP — British pound</option></select></label><label>Timezone<select style={{...input,display:'block',marginTop:4}} value={profile.timezone} onChange={e=>setProfile(p=>({...p,timezone:e.target.value}))}>{['Africa/Lagos','UTC','Europe/London','America/New_York'].map(x=><option key={x}>{x}</option>)}</select></label></div>:section==='Approval controls'?<div style={{display:'grid',gap:12}}><label style={{display:'flex',gap:10,alignItems:'center',padding:13,background:'#f7f9fc',borderRadius:9}}><input type="checkbox" checked={Boolean(current.requireDecisionReason)} onChange={()=>toggle('requireDecisionReason')}/>Require a reason for declines and clarification</label><label style={{display:'flex',gap:10,alignItems:'center',padding:13,background:'#f7f9fc',borderRadius:9}}><input type="checkbox" checked={Boolean(current.requireAssignedDisbursementOwner)} onChange={()=>toggle('requireAssignedDisbursementOwner')}/>Require the GMD to assign a payment recorder at final approval</label><p style={{color:'#70819b'}}>Duplicate receipt detection and staff salary-change notices stay enforced for financial control.</p></div>:section==='AI & Copilot Access'?<div style={{display:'grid',gap:18,maxWidth:960}}>
      {/* Global Master Kill-Switch & Bulk Controls (Light Theme) */}
      <div style={{background:'#ffffff',border:'1px solid #e2e8f0',borderRadius:12,padding:18,color:'#0f172a',display:'grid',gap:14,borderLeft:'5px solid #ea580c'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',flexWrap:'wrap',gap:12}}>
          <div>
            <span style={{display:'inline-block',background:'#fff7ed',border:'1px solid #fed7aa',color:'#c2410c',fontSize:10.5,fontWeight:800,padding:'2px 9px',borderRadius:99,letterSpacing:'0.06em',textTransform:'uppercase',marginBottom:6}}>
              Granular AI Governance Matrix · 24 Scopes
            </span>
            <h3 style={{margin:0,fontSize:16.5,color:'#0f172a'}}>BEMi Copilot &amp; n8n Automation Read / Write Access Controls</h3>
            <p style={{margin:'4px 0 0',fontSize:12.5,color:'#64748b',lineHeight:1.45}}>
              Control every single ERP capability the AI can <strong>Read (GET / Query)</strong> or <strong>Write (POST / Stage Action)</strong> individually. Even when Write is enabled, all AI writes strictly stage proposals requiring a human confirmation button click.
            </p>
          </div>
          <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
            <button type="button" onClick={()=>setBulkAiAccess('read',true)} style={{padding:'6px 11px',borderRadius:7,fontSize:11.5,fontWeight:700,background:'#059669',color:'#fff',border:'none',cursor:'pointer'}}>Enable All Read</button>
            <button type="button" onClick={()=>setBulkAiAccess('read',false)} style={{padding:'6px 11px',borderRadius:7,fontSize:11.5,fontWeight:700,background:'#f8fafc',color:'#475569',border:'1px solid #cbd5e1',cursor:'pointer'}}>Disable All Read</button>
            <button type="button" onClick={()=>setBulkAiAccess('write',true)} style={{padding:'6px 11px',borderRadius:7,fontSize:11.5,fontWeight:700,background:'#ea580c',color:'#fff',border:'none',cursor:'pointer'}}>Enable All Write</button>
            <button type="button" onClick={()=>setBulkAiAccess('write',false)} style={{padding:'6px 11px',borderRadius:7,fontSize:11.5,fontWeight:700,background:'#f8fafc',color:'#475569',border:'1px solid #cbd5e1',cursor:'pointer'}}>Disable All Write</button>
          </div>
        </div>

        {/* Master Switch Row */}
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(260px, 1fr))',gap:12,background:'#f8fafc',padding:12,borderRadius:10,border:'1px solid #e2e8f0'}}>
          <label style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,cursor:'pointer',padding:'6px 8px'}}>
            <div>
              <b style={{fontSize:13,color:'#0f172a',display:'block'}}>Master AI Read Access (Global GET)</b>
              <span style={{fontSize:11.5,color:'#64748b'}}>When OFF, pauses all AI read queries &amp; context across all tools</span>
            </div>
            <input
              type="checkbox"
              checked={aiMatrix['master.read'] !== false}
              onChange={() => toggle('master.read')}
              style={{width:20,height:20,accentColor:'#10b981',cursor:'pointer'}}
            />
          </label>
          <label style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,cursor:'pointer',padding:'6px 8px'}}>
            <div>
              <b style={{fontSize:13,color:'#0f172a',display:'block'}}>Master AI Write Access (Global Stage POST)</b>
              <span style={{fontSize:11.5,color:'#64748b'}}>When OFF, blocks the AI from staging any action across the ERP</span>
            </div>
            <input
              type="checkbox"
              checked={aiMatrix['master.write'] !== false}
              onChange={() => toggle('master.write')}
              style={{width:20,height:20,accentColor:'#ea580c',cursor:'pointer'}}
            />
          </label>
        </div>
      </div>

      {/* Individual Capability Read & Write Toggles Grouped by Category */}
      {(['Financial & Approvals', 'People, Payroll & HR', 'Corporate, Attendance & Operations', 'Procurement, Intercompany & Governance'] as const).map((cat) => {
        const scopes = AI_ACCESS_SCOPES.filter((s) => s.category === cat);
  return (
          <div key={cat} style={{background:'#ffffff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'hidden'}}>
            <div style={{background:'#f8fafc',padding:'11px 16px',borderBottom:'1px solid #e2e8f0',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
              <b style={{fontSize:13.5,color:'#0f172a',letterSpacing:'0.01em'}}>{cat}</b>
              <span style={{fontSize:11.5,color:'#64748b',fontWeight:600}}>{scopes.length} Individual Capabilities</span>
            </div>
            <div style={{display:'grid'}}>
              {scopes.map((scope, idx) => {
                const readOn = aiMatrix['master.read'] !== false && aiMatrix[`${scope.key}.read`] !== false;
                const writeOn = aiMatrix['master.write'] !== false && aiMatrix[`${scope.key}.write`] !== false;
  return (
                  <div
                    key={scope.key}
                    style={{
                      display:'grid',
                      gridTemplateColumns:'minmax(0, 1fr) 170px 185px',
                      gap:14,
                      alignItems:'center',
                      padding:'13px 16px',
                      borderBottom: idx < scopes.length - 1 ? '1px solid #f1f5f9' : 'none',
                      background: (!readOn && !writeOn) ? '#fcfcfd' : '#ffffff',
                    }}
                  >
                    <div>
                      <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
                        <b style={{fontSize:13.5,color:'#0f172a'}}>{scope.label}</b>
                        <code style={{fontSize:10.5,background:'#f1f5f9',color:'#475569',padding:'2px 6px',borderRadius:5,border:'1px solid #e2e8f0'}}>
                          {scope.endpoint}
                        </code>
                      </div>
                      <span style={{display:'block',marginTop:3,fontSize:12,color:'#64748b',lineHeight:1.45}}>
                        {scope.description}
                      </span>
                    </div>

                    {/* Individual READ Toggle */}
                    <label
                      style={{
                        display:'flex',
                        alignItems:'center',
                        justifyContent:'space-between',
                        gap:8,
                        padding:'8px 11px',
                        borderRadius:8,
                        background: readOn ? '#ecfdf5' : '#f8fafc',
                        border: readOn ? '1px solid #a7f3d0' : '1px solid #e2e8f0',
                        cursor:'pointer',
                      }}
                    >
                      <div>
                        <span style={{display:'block',fontSize:10.5,fontWeight:800,color: readOn ? '#047857' : '#64748b',textTransform:'uppercase'}}>
                          READ ({readOn ? 'ON' : 'OFF'})
                        </span>
                        <span style={{display:'block',fontSize:10.5,color:'#64748b'}}>{scope.readLabel}</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={aiMatrix[`${scope.key}.read`] !== false}
                        disabled={aiMatrix['master.read'] === false}
                        onChange={() => toggle(`${scope.key}.read`)}
                        style={{width:17,height:17,accentColor:'#059669',cursor:'pointer'}}
                      />
                    </label>

                    {/* Individual WRITE Toggle */}
                    <label
                      style={{
                        display:'flex',
                        alignItems:'center',
                        justifyContent:'space-between',
                        gap:8,
                        padding:'8px 11px',
                        borderRadius:8,
                        background: writeOn ? '#fff7ed' : '#f8fafc',
                        border: writeOn ? '1px solid #fed7aa' : '1px solid #e2e8f0',
                        cursor:'pointer',
                      }}
                    >
                      <div>
                        <span style={{display:'block',fontSize:10.5,fontWeight:800,color: writeOn ? '#c2410c' : '#64748b',textTransform:'uppercase'}}>
                          WRITE ({writeOn ? 'ON' : 'OFF'})
                        </span>
                        <span style={{display:'block',fontSize:10.5,color:'#64748b'}}>{scope.writeLabel}</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={aiMatrix[`${scope.key}.write`] !== false}
                        disabled={aiMatrix['master.write'] === false}
                        onChange={() => toggle(`${scope.key}.write`)}
                        style={{width:17,height:17,accentColor:'#ea580c',cursor:'pointer'}}
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}


      {/* BEMi Executive Voice Governance & Audio Welcome Card */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18, display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 18 }}>🔊</span>
            <div>
              <b style={{ fontSize: 14, color: '#0f172a', display: 'block' }}>BEMi Executive Voice Governance &amp; Welcome Audio</b>
              <span style={{ fontSize: 12, color: '#64748b' }}>Configure speech voice persona, vocal welcome greeting, and audio playback</span>
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 700, color: '#1e293b', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={bemiVoiceSettings.enabled}
              onChange={(e) => updateBemiVoiceSetting({ enabled: e.target.checked })}
              style={{ width: 16, height: 16, accentColor: 'var(--brand-primary, #0d8a70)' }}
            />
            Enable Voice Welcome
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 12, alignItems: 'center' }}>
          <div>
            <label style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', display: 'block', marginBottom: 4 }}>
              Executive AI Voice Selection (Defaults to Natural Female Voice)
            </label>
            <select
              style={{ ...input, width: '100%', fontSize: 12.5 }}
              value={bemiVoiceSettings.voiceURI}
              onChange={(e) => updateBemiVoiceSetting({ voiceURI: e.target.value })}
            >
              <option value="">Default Recommended (Samantha / Karen / UK English Female)</option>
              {bemiVoiceList
                .filter((v) => v.lang.startsWith('en'))
                .map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang}) {v.name.includes('Samantha') || v.name.includes('Karen') || v.name.includes('Serena') || v.name.toLowerCase().includes('female') ? '✦ Female Recommended' : ''}
                  </option>
                ))}
            </select>
          </div>

          <button
            type="button"
            onClick={testBemiVoice}
            style={{
              marginTop: 18,
              padding: '9px 16px',
              borderRadius: 8,
              background: isTestingVoice ? '#fef2f2' : 'var(--brand-primary, #0d8a70)',
              color: isTestingVoice ? '#dc2626' : '#ffffff',
              border: isTestingVoice ? '1px solid #fecaca' : 'none',
              fontWeight: 750,
              fontSize: 12,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: isTestingVoice ? 'none' : '0 2px 8px rgba(13, 138, 112, 0.25)',
              transition: 'all 0.15s ease',
            }}
          >
            <span>{isTestingVoice ? '⏹ Stop Audio' : '🔊 Test BEMi Welcome Greeting'}</span>
          </button>
        </div>

        <div style={{ background: '#f8fafc', padding: 10, borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 11.5, color: '#475569', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>💡</span>
          <span>Spoken on entry: <em>&ldquo;Welcome [User], my name is BEMi, your Executive Assistant. This is the [Subsidiary] workspace...&rdquo;</em></span>
        </div>
      </div>
    </div>:section==='Notifications'?<div style={{display:'grid',gap:12}}><label style={{display:'flex',gap:10,alignItems:'center',padding:13,background:'#f7f9fc',borderRadius:9}}><input type="checkbox" checked={Boolean(current.taskAssignmentAlerts)} onChange={()=>toggle('taskAssignmentAlerts')}/>Notify the assignee when a follow-up task is assigned</label><label style={{display:'flex',gap:10,alignItems:'center',padding:13,background:'#f7f9fc',borderRadius:9}}><input type="checkbox" checked={Boolean(current.reviewEvidenceAlerts)} onChange={()=>toggle('reviewEvidenceAlerts')}/>Notify reviewers when staff upload evidence</label><p style={{color:'#70819b'}}>Payment confirmation and salary-change notifications remain mandatory. Salary notices include the exact reason recorded by the GMD.</p></div>:section==='Data & retention'?<div style={{display:'grid',gap:12,maxWidth:480}}><label>Audit history retention<select style={{...input,display:'block',marginTop:4}} value={String(current.auditYears||7)} onChange={e=>setSettings(p=>({...p,'data.retention':{...p['data.retention'],auditYears:Number(e.target.value)}}))}>{[3,5,7,10].map(n=><option key={n} value={n}>{n} years</option>)}</select></label><label>Receipt evidence retention<select style={{...input,display:'block',marginTop:4}} value={String(current.receiptYears||7)} onChange={e=>setSettings(p=>({...p,'data.retention':{...p['data.retention'],receiptYears:Number(e.target.value)}}))}>{[3,5,7,10].map(n=><option key={n} value={n}>{n} years</option>)}</select></label><p style={{color:'#7b8aa1',fontSize:13}}>Records remain available for audit during this period. Retention settings do not automatically delete financial records.</p></div>:/* Mobile App Settings Embedded Console */<div style={{display:'grid',gap:20,maxWidth:880}}>
  {/* Status & Save Banner */}
  <div style={{background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:10,padding:'14px 18px',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:12}}>
    <div>
      <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:2}}>
        <span style={{width:8,height:8,borderRadius:'50%',background:'#10b981'}}/>
        <b style={{fontSize:13.5,color:'#166534'}}>HTTP 426 Version Upgrade Gate Active</b>
      </div>
      <p style={{margin:0,fontSize:12.5,color:'#15803d'}}>Enforce minimum client versions, trigger immediate lockout for obsolete APKs, and save gate rules live.</p>
    </div>
    <button style={{...primary,padding:'8px 16px',fontSize:13}} disabled={savingGates} onClick={saveMobileGates}>
      {savingGates ? 'Saving gate rules…' : '💾 Save Mobile Gate Rules'}
    </button>
  </div>

  {/* Quick Direct Download Badges */}
  <div>
    <h4 style={{fontSize:13,textTransform:'uppercase',letterSpacing:'0.04em',color:'#64748b',margin:'0 0 10px'}}>Active Production APK Binaries</h4>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(320px, 1fr))',gap:14}}>
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,padding:16,boxShadow:'0 1px 3px rgba(0,0,0,0.03)'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
          <div>
            <b style={{fontSize:14,color:'#0f172a',display:'block'}}>BEMS GMD Executive Cockpit</b>
            <span style={{fontSize:11.5,color:'#64748b'}}>Package: com.bemsgroup.gmd_ai</span>
          </div>
          <span style={{background:'#ffedd5',color:'#c2410c',fontWeight:700,fontSize:11,padding:'2px 7px',borderRadius:5}}>v{mobileGates.GMD_APP?.latestVersionAvailable || '1.0.1'}</span>
        </div>
        <p style={{fontSize:12,color:'#475569',margin:'0 0 12px',lineHeight:1.4}}>{mobileGates.GMD_APP?.upgradePromptNotes || 'Executive AI Cockpit and real-time treasury monitoring.'}</p>
        <a href="/download/gmd-app.apk" style={{...primary,textDecoration:'none',fontSize:12,padding:'7px 12px',display:'inline-flex',alignItems:'center',gap:6}}>
          ⬇ Download APK (23.7 MB)
        </a>
      </div>

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,padding:16,boxShadow:'0 1px 3px rgba(0,0,0,0.03)'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
          <div>
            <b style={{fontSize:14,color:'#0f172a',display:'block'}}>BEMS Staff Portal</b>
            <span style={{fontSize:11.5,color:'#64748b'}}>Package: com.bemsgroup.staff</span>
          </div>
          <span style={{background:'#dbeafe',color:'#1d4ed8',fontWeight:700,fontSize:11,padding:'2px 7px',borderRadius:5}}>v{mobileGates.STAFF_APP?.latestVersionAvailable || '1.0.1'}</span>
        </div>
        <p style={{fontSize:12,color:'#475569',margin:'0 0 12px',lineHeight:1.4}}>{mobileGates.STAFF_APP?.upgradePromptNotes || 'Requisitions, 72h advance retirements, and expense tracking.'}</p>
        <a href="/download/BEMS-Staff-Portal.apk" style={{...primary,textDecoration:'none',fontSize:12,padding:'7px 12px',display:'inline-flex',alignItems:'center',gap:6}}>
          ⬇ Download APK (24.3 MB)
        </a>
      </div>
    </div>
  </div>

  {/* Real-time Version Gate Editor */}
  <div>
    <h4 style={{fontSize:13,textTransform:'uppercase',letterSpacing:'0.04em',color:'#64748b',margin:'0 0 10px'}}>Version Gate & Upgrade Policies</h4>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(320px, 1fr))',gap:16}}>
      {/* GMD Gate Form */}
      <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10,padding:16,display:'grid',gap:10}}>
        <b style={{fontSize:13.5,color:'#0f172a'}}>GMD Executive Cockpit Gate</b>
        <label style={{fontSize:12,color:'#334155',fontWeight:600}}>
          Minimum Allowed Version (HTTP 426 Threshold)
          <input style={{...input,marginTop:4,fontSize:13}} value={mobileGates.GMD_APP?.minimumAllowedVersion || '1.0.1'} onChange={e => handleMobileGateChange('GMD_APP', 'minimumAllowedVersion', e.target.value)} placeholder="e.g. 1.0.1"/>
        </label>
        <label style={{fontSize:12,color:'#334155',fontWeight:600}}>
          Latest Version Available
          <input style={{...input,marginTop:4,fontSize:13}} value={mobileGates.GMD_APP?.latestVersionAvailable || '1.0.1'} onChange={e => handleMobileGateChange('GMD_APP', 'latestVersionAvailable', e.target.value)} placeholder="e.g. 1.0.1"/>
        </label>
        <label style={{display:'flex',gap:8,alignItems:'center',fontSize:12,color:'#1e293b',cursor:'pointer'}}>
          <input type="checkbox" checked={Boolean(mobileGates.GMD_APP?.forceUpdate)} onChange={e => handleMobileGateChange('GMD_APP', 'forceUpdate', e.target.checked)}/>
          Lock out app users below minimum allowed version
        </label>
        <label style={{fontSize:12,color:'#334155',fontWeight:600}}>
          Direct APK Download URL
          <input style={{...input,marginTop:4,fontSize:12}} value={mobileGates.GMD_APP?.directDownloadUrl || 'https://bemserp.work/download/gmd-app.apk'} onChange={e => handleMobileGateChange('GMD_APP', 'directDownloadUrl', e.target.value)}/>
        </label>
      </div>

      {/* Staff Gate Form */}
      <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10,padding:16,display:'grid',gap:10}}>
        <b style={{fontSize:13.5,color:'#0f172a'}}>BEMS Staff Portal Gate</b>
        <label style={{fontSize:12,color:'#334155',fontWeight:600}}>
          Minimum Allowed Version (HTTP 426 Threshold)
          <input style={{...input,marginTop:4,fontSize:13}} value={mobileGates.STAFF_APP?.minimumAllowedVersion || '1.0.1'} onChange={e => handleMobileGateChange('STAFF_APP', 'minimumAllowedVersion', e.target.value)} placeholder="e.g. 1.0.1"/>
        </label>
        <label style={{fontSize:12,color:'#334155',fontWeight:600}}>
          Latest Version Available
          <input style={{...input,marginTop:4,fontSize:13}} value={mobileGates.STAFF_APP?.latestVersionAvailable || '1.0.1'} onChange={e => handleMobileGateChange('STAFF_APP', 'latestVersionAvailable', e.target.value)} placeholder="e.g. 1.0.1"/>
        </label>
        <label style={{display:'flex',gap:8,alignItems:'center',fontSize:12,color:'#1e293b',cursor:'pointer'}}>
          <input type="checkbox" checked={Boolean(mobileGates.STAFF_APP?.forceUpdate)} onChange={e => handleMobileGateChange('STAFF_APP', 'forceUpdate', e.target.checked)}/>
          Lock out app users below minimum allowed version
        </label>
        <label style={{fontSize:12,color:'#334155',fontWeight:600}}>
          Direct APK Download URL
          <input style={{...input,marginTop:4,fontSize:12}} value={mobileGates.STAFF_APP?.directDownloadUrl || 'https://bemserp.work/download/staff-app.apk'} onChange={e => handleMobileGateChange('STAFF_APP', 'directDownloadUrl', e.target.value)}/>
        </label>
      </div>
    </div>
  </div>

  {/* Quick APK Binary Upload Section */}
  <div style={{background:'#fff',border:'1px solid #cbd5e1',borderRadius:10,padding:18}}>
    <h4 style={{fontSize:13,textTransform:'uppercase',letterSpacing:'0.04em',color:'#64748b',margin:'0 0 12px'}}>Deploy New APK Build Directly</h4>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(320px, 1fr))',gap:16}}>
      {/* GMD Upload */}
      <div style={{display:'grid',gap:8,background:'#f8fafc',padding:14,borderRadius:8,border:'1px solid #e2e8f0'}}>
        <b style={{fontSize:13,color:'#0f172a'}}>Upload GMD Cockpit APK</b>
        <input type="file" accept=".apk" onChange={e => setGmdFile(e.target.files?.[0] || null)} style={{fontSize:12}}/>
        <div style={{display:'flex',gap:8,alignItems:'center'}}>
          <input style={{...input,padding:'6px 10px',fontSize:12,maxWidth:120}} value={gmdVersion} onChange={e => setGmdVersion(e.target.value)} placeholder="Version"/>
          <label style={{display:'flex',gap:6,alignItems:'center',fontSize:11.5,color:'#475569',cursor:'pointer'}}>
            <input type="checkbox" checked={gmdApplyMin} onChange={e => setGmdApplyMin(e.target.checked)}/> Apply as min version
          </label>
        </div>
        <button style={{...secondary,fontSize:12,padding:'7px 12px',fontWeight:700,width:'fit-content'}} disabled={uploadingGmd || !gmdFile} onClick={() => uploadMobileApk('GMD_APP')}>
          {uploadingGmd ? 'Uploading APK…' : '⬆ Upload GMD APK'}
        </button>
      </div>

      {/* Staff Upload */}
      <div style={{display:'grid',gap:8,background:'#f8fafc',padding:14,borderRadius:8,border:'1px solid #e2e8f0'}}>
        <b style={{fontSize:13,color:'#0f172a'}}>Upload Staff Portal APK</b>
        <input type="file" accept=".apk" onChange={e => setStaffFile(e.target.files?.[0] || null)} style={{fontSize:12}}/>
        <div style={{display:'flex',gap:8,alignItems:'center'}}>
          <input style={{...input,padding:'6px 10px',fontSize:12,maxWidth:120}} value={staffVersion} onChange={e => setStaffVersion(e.target.value)} placeholder="Version"/>
          <label style={{display:'flex',gap:6,alignItems:'center',fontSize:11.5,color:'#475569',cursor:'pointer'}}>
            <input type="checkbox" checked={staffApplyMin} onChange={e => setStaffApplyMin(e.target.checked)}/> Apply as min version
          </label>
        </div>
        <button style={{...secondary,fontSize:12,padding:'7px 12px',fontWeight:700,width:'fit-content'}} disabled={uploadingStaff || !staffFile} onClick={() => uploadMobileApk('STAFF_APP')}>
          {uploadingStaff ? 'Uploading APK…' : '⬆ Upload Staff APK'}
        </button>
      </div>
    </div>
  </div>

  {/* Advanced link */}
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:10,fontSize:12.5,color:'#64748b'}}>
    <span>Looking for full APK release logs, hashes, and detailed version history?</span>
    <a href="/admin/settings/mobile-apps" style={{color:'var(--brand-primary, #0d8a70)',fontWeight:700,textDecoration:'none'}}>Open Full Dedicated Release Console →</a>
  </div>
</div>}{!isMobileSection && <button style={{...primary,marginTop:22}} disabled={saving} onClick={()=>void save()}>{saving?'Saving…':'Save changes'}</button>}</>}</div></section></>;
}

type AnalyticsData = {
  asOf:string; period:string; range:{from:string;to:string}; availableSubsidiaries:{id:string;name:string}[];
  availableCategories:string[]; filters:{category:string;status:string};
  summary:{requestCount:number;pendingCount:number;approvedCount:number;approvedRate:number;requestedMinor:number;previousRequestedMinor:number;paidMinor:number;previousPaidMinor:number;awaitingConfirmationCount:number;awaitingConfirmationMinor:number;pendingApprovalMinor:number;approvedUnpaidMinor:number;approvedUnpaidCount:number;approvedDueNext30Days:number;approvedDueNext30DaysCount:number;trailingMonthlyPaidAverage:number;averageApprovalHours:number|null;openCases:number;closedCases:number;overdueCases:number};
  previous:{requestCount:number;pendingCount:number};
  series:{key:string;label:string;requestCount:number;requestedMinor:number;paidMinor:number}[];
  categories:{label:string;count:number;amountMinor:number}[];
  subsidiaries:{id:string;label:string;count:number;amountMinor:number}[];
  vendors:{id:string;label:string;count:number;amountMinor:number}[];
  pipelineStages:{label:string;count:number;amountMinor:number}[];
  statuses:{label:string;count:number}[];
  decisionQueue:{id:string;systemId:string;requestNumber:string;title:string;subsidiary:string;category:string;amountMinor:number;status:string;ageDays:number;neededBy:string;createdAt:string}[];
};

const percentChange=(current:number,previous:number)=>previous?((current-previous)/previous)*100:null;
const shortMoney=(minor:number)=>{const value=minor/100;if(Math.abs(value)>=1_000_000)return `₦${(value/1_000_000).toFixed(1)}m`;if(Math.abs(value)>=1_000)return `₦${(value/1_000).toFixed(0)}k`;return fmt(minor)};
const deltaLabel=(change:number|null)=>change===null?'No prior-period baseline':`${change>0?'+':''}${change.toFixed(1)}% vs previous period`;

function TrendChart({series}:{series:AnalyticsData['series']}) {
  const maxValue=Math.max(1,...series.flatMap(point=>[point.requestedMinor,point.paidMinor]));
  const width=760;const height=250;const left=64;const right=16;const top=18;const bottom=34;const plotWidth=width-left-right;const plotHeight=height-top-bottom;
  const x=(index:number)=>left+(series.length<=1?plotWidth/2:index*plotWidth/(series.length-1));
  const y=(value:number)=>top+plotHeight-(value/maxValue)*plotHeight;
  const requestLine=series.map((point,index)=>`${x(index)},${y(point.requestedMinor)}`).join(' ');
  const paidLine=series.map((point,index)=>`${x(index)},${y(point.paidMinor)}`).join(' ');
  const labels=series.length<=6?series:series.filter((_,index)=>index===0||index===series.length-1||index%Math.ceil(series.length/5)===0);
  const activeBuckets=series.filter(point=>point.requestedMinor||point.paidMinor).length;
  const periodLabel=series.length>0?(series[0].key.length===7?'months':'periods'):'periods';
  return <div style={{overflowX:'auto'}}><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Requests and payments by selected period" style={{width:'100%',minWidth:540,height:'auto',display:'block'}}>
    {[0,1,2,3].map(index=>{const yy=top+index*plotHeight/3;return <g key={index}><line x1={left} x2={width-right} y1={yy} y2={yy} stroke="#e8edf4"/><text x={left-8} y={yy+4} textAnchor="end" fill="#8090a8" fontSize="10">{shortMoney(maxValue*(1-index/3))}</text></g>})}
    {series.length>0&&<><polyline points={requestLine} fill="none" stroke="#f97316" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>
    <polyline points={paidLine} fill="none" stroke="#07936f" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" strokeDasharray="7 5"/>
    {series.map((point,index)=><g key={point.key}><circle cx={x(index)} cy={y(point.requestedMinor)} r="4" fill="#f97316"><title>{point.label}: requested {fmt(point.requestedMinor)}</title></circle><circle cx={x(index)} cy={y(point.paidMinor)} r="4" fill="#07936f"><title>{point.label}: paid {fmt(point.paidMinor)}</title></circle></g>)}
    {labels.map(point=><text key={point.key} x={x(series.indexOf(point))} y={height-8} textAnchor="middle" fill="#8090a8" fontSize="10">{point.label}</text>)}</>}
    {series.length===0&&<text x={width/2} y={height/2} textAnchor="middle" fill="#8090a8" fontSize="13">No activity for this period</text>}
  </svg>{series.length>0&&<div style={{margin:'0 4px 0 64px',padding:'9px 11px',borderRadius:8,background:activeBuckets<=2?'#fff8e8':'#f4f7fb',color:activeBuckets<=2?'#8a5a08':'#60718a',fontSize:12}}>{activeBuckets} of {series.length} {periodLabel} contain activity{activeBuckets<=2?' · too little history to infer a trend':''}</div>}</div>;
}

export function AnalyticsBIPage() {
  const [period,setPeriod]=useState('12m');const [subsidiaryId,setSubsidiaryId]=useState('ALL');const [category,setCategory]=useState('ALL');const [status,setStatus]=useState('ALL');const [data,setData]=useState<AnalyticsData|null>(null);const [requests,setRequests]=useState<RequestDossier[]>([]);const [selectedRequest,setSelectedRequest]=useState<RequestDossier|null>(null);const [error,setError]=useState('');const [loading,setLoading]=useState(true);
  const load=useCallback(async()=>{setLoading(true);setError('');try{const query=new URLSearchParams({period,subsidiaryId,category,status});const analytics=await api<AnalyticsData>(`/api/analytics?${query}`);setData(analytics);setLoading(false);api<{requests:RequestDossier[]}>('/api/approvals?subsidiary=ALL').then(approvalData=>setRequests(approvalData.requests||[])).catch(()=>setRequests([]))}catch(e){setError(errorText(e));setLoading(false)}},[period,subsidiaryId,category,status]);
  useEffect(()=>{void load()},[load]);
  const maxCategory=Math.max(1,...(data?.categories||[]).map(row=>row.amountMinor));
  const maxSubsidiary=Math.max(1,...(data?.subsidiaries||[]).map(row=>row.amountMinor));
  const maxVendor=Math.max(1,...(data?.vendors||[]).map(row=>row.amountMinor));
  const decisionDossiers=useMemo(()=>new Map(requests.map(request=>[request.id,request])),[requests]);
  const exportCsv=()=>{if(!data)return;const columns=['System ID','Request reference','Title','Subsidiary','Category','Amount NGN','Approval status','Age in days','Needed by'];const rows=data.decisionQueue.map(row=>[row.systemId,row.requestNumber,row.title,row.subsidiary,row.category,(row.amountMinor/100).toFixed(2),row.status,row.ageDays,new Date(row.neededBy).toLocaleDateString('en-GB')]);const csv='\uFEFF'+[columns,...rows].map(row=>row.map(value=>`"${String(value??'').replaceAll('"','""')}"`).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const link=document.createElement('a');link.href=url;link.download=`gmd-analytics-${period}.csv`;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000)};
  const change=percentChange(data?.summary.requestedMinor||0,data?.summary.previousRequestedMinor||0);
  return <><PageHeading eyebrow="GROUP FINANCE INTELLIGENCE" title="Analytics & BI" description="Explore spending, approvals and payment timing to plan cash needs and act on decisions." action={<div style={{display:'flex',gap:8,flexWrap:'wrap'}}><select aria-label="Reporting period" style={{...input,width:'auto',minWidth:140}} value={period} onChange={e=>setPeriod(e.target.value)}><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="12m">Last 12 months</option><option value="ytd">Year to date</option></select><select aria-label="Subsidiary" style={{...input,width:'auto',minWidth:220}} value={subsidiaryId} onChange={e=>setSubsidiaryId(e.target.value)}><option value="ALL">All subsidiaries</option>{data?.availableSubsidiaries.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select><select aria-label="Expense category" style={{...input,width:'auto',minWidth:175}} value={category} onChange={e=>setCategory(e.target.value)}><option value="ALL">All categories</option>{data?.availableCategories.map(value=><option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select><select aria-label="Approval status" style={{...input,width:'auto',minWidth:175}} value={status} onChange={e=>setStatus(e.target.value)}><option value="ALL">All approval stages</option>{['SUBMITTED','IN_REVIEW','CLARIFICATION_REQUESTED','APPROVED','REJECTED'].map(value=><option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select><button style={secondary} onClick={()=>void load()}>↻ Refresh</button><button style={primary} onClick={exportCsv} disabled={!data}>Export decisions</button></div>}/>
    {loading?<p>Loading group finance intelligence…</p>:error?<StateMessage value={error} retry={()=>void load()}/>:data&&<>
      <div style={{fontSize:12,color:'#71819a',margin:'-8px 0 14px'}}>Showing {data.summary.requestCount} fund requests from {date(data.range.from)} to {date(data.range.to)} · Data refreshed {new Date(data.asOf).toLocaleString('en-NG')} · Cash due and confirmation counts reflect current open items.</div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(4,minmax(155px,1fr))',gap:12,marginBottom:14}}>
        <article style={{...card,borderTop:'3px solid #ea580c'}}><small style={{color:'#8090a8',fontWeight:800}}>REQUESTED SPEND</small><div style={{fontSize:25,fontWeight:850,color:'#13244a',marginTop:8}}>{fmt(data.summary.requestedMinor)}</div><small style={{color:change!==null&&change>0?'#b45309':'#07815e'}}>{deltaLabel(change)} · {data.summary.requestCount} requests</small></article>
        <article style={{...card,borderTop:'3px solid #dc8a13'}}><small style={{color:'#8090a8',fontWeight:800}}>AWAITING DECISION</small><div style={{fontSize:25,fontWeight:850,color:'#13244a',marginTop:8}}>{fmt(data.summary.pendingApprovalMinor)}</div><small style={{color:'#71819a'}}>{data.summary.pendingCount} requests · {data.previous.pendingCount} in prior period</small></article>
        <article style={{...card,borderTop:'3px solid #07936f'}}><small style={{color:'#8090a8',fontWeight:800}}>PAYMENTS RECORDED</small><div style={{fontSize:25,fontWeight:850,color:'#13244a',marginTop:8}}>{fmt(data.summary.paidMinor)}</div><small style={{color:'#71819a'}}>{deltaLabel(percentChange(data.summary.paidMinor,data.summary.previousPaidMinor))} · {data.summary.awaitingConfirmationCount} awaiting staff confirmation</small></article>
        <article style={{...card,borderTop:'3px solid #6448d8'}}><small style={{color:'#8090a8',fontWeight:800}}>APPROVED · DUE IN 30 DAYS</small><div style={{fontSize:25,fontWeight:850,color:'#13244a',marginTop:8}}>{fmt(data.summary.approvedDueNext30Days)}</div><small style={{color:'#71819a'}}>{data.summary.approvedDueNext30DaysCount} approved, unpaid requests due soon</small></article>
      </div>
      <section style={{...card,marginBottom:14}}><div style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',alignItems:'start'}}><div><h2 style={{margin:'0 0 4px',fontSize:18}}>Where requests sit</h2><p style={{margin:0,color:'#7b8aa1',fontSize:13}}>Request value by current approval and payment stage. Each request is counted once.</p></div><span style={{fontSize:12,color:'#71819a'}}>{data.summary.requestCount} requests · {fmt(data.summary.requestedMinor)}</span></div><div style={{display:'grid',gridTemplateColumns:'repeat(4,minmax(150px,1fr))',gap:10,marginTop:14}}>{data.pipelineStages.map((stage,index)=>{const colors=['#d88a13','#f97316','#07936f','#b42318'];const share=data.summary.requestedMinor?stage.amountMinor/data.summary.requestedMinor:0;return <div key={stage.label} style={{padding:'12px 13px',background:'#f7f9fc',borderRadius:10,border:'1px solid #e6ebf2'}}><div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center'}}><b style={{fontSize:12,color:'#34445f'}}>{stage.label}</b><small style={{color:'#71819a'}}>{stage.count}</small></div><div style={{fontSize:18,fontWeight:800,color:'#172849',marginTop:6}}>{fmt(stage.amountMinor)}</div><div style={{height:5,background:'#e5eaf1',borderRadius:5,marginTop:8}}><i style={{display:'block',height:'100%',width:`${Math.min(100,share*100)}%`,background:colors[index],borderRadius:5}}/></div><small style={{display:'block',marginTop:5,color:'#7b8aa1'}}>{(share*100).toFixed(1)}% of request value</small></div>})}</div></section>
      <div style={{display:'grid',gridTemplateColumns:'minmax(0,1.6fr) minmax(300px,1fr)',gap:14,marginBottom:14}}>
        <section style={card}><div style={{display:'flex',justifyContent:'space-between',alignItems:'start',gap:12,flexWrap:'wrap'}}><div><h2 style={{margin:'0 0 5px',fontSize:19}}>Request spend & cash paid</h2><p style={{margin:0,color:'#7b8aa1',fontSize:13}}>Requests grouped by submission date; payments by recorded date.</p></div><div style={{display:'flex',gap:14,fontSize:12,fontWeight:700}}><span style={{color:'#f97316'}}>● Requested</span><span style={{color:'#07936f'}}>● Paid</span></div></div><div style={{marginTop:15}}><TrendChart series={data.series}/></div></section>
        <section style={card}><h2 style={{margin:'0 0 5px',fontSize:19}}>Decision signals</h2><p style={{margin:'0 0 10px',color:'#7b8aa1',fontSize:13}}>Current workload and near-term financial exposure.</p>
          <div style={{padding:'12px 0',borderTop:'1px solid #e8edf4'}}><small style={{fontWeight:800,color:'#b45309'}}>APPROVAL PIPELINE</small><div style={{marginTop:4}}><b>{data.summary.pendingCount} decisions</b> · {fmt(data.summary.pendingApprovalMinor)} waiting for approval.</div>{data.decisionQueue[0]&&<small style={{color:'#71819a'}}>Oldest item: {data.decisionQueue[0].requestNumber}, {data.decisionQueue[0].ageDays} days old.</small>}</div>
          <div style={{padding:'12px 0',borderTop:'1px solid #e8edf4'}}><small style={{fontWeight:800,color:'#ea580c'}}>CASH PLANNING</small><div style={{marginTop:4}}><b>{fmt(data.summary.approvedDueNext30Days)}</b> across {data.summary.approvedDueNext30DaysCount} approved requests are due within 30 days.</div><small style={{color:'#71819a'}}>Recent three-month average payment: {fmt(data.summary.trailingMonthlyPaidAverage)} per month.</small></div>
          <div style={{padding:'12px 0',borderTop:'1px solid #e8edf4'}}><small style={{fontWeight:800,color:'#07936f'}}>CONTROL FOLLOW-UP</small><div style={{marginTop:4}}><b>{data.summary.awaitingConfirmationCount} payments</b> ({fmt(data.summary.awaitingConfirmationMinor)}) await recipient confirmation.</div><small style={{color:data.summary.overdueCases?'#b42318':'#71819a'}}>{data.summary.overdueCases} accountability cases overdue · {data.summary.openCases} still open.</small></div>
          <div style={{padding:'12px 0',borderTop:'1px solid #e8edf4'}}><small style={{fontWeight:800,color:'#475569'}}>APPROVAL SPEED</small><div style={{marginTop:4}}>{data.summary.averageApprovalHours===null?'No completed approvals in this period':<><b>{data.summary.averageApprovalHours.toFixed(1)} hours</b> average per approved stage.</>}</div><small style={{color:'#71819a'}}>Approval rate: {(data.summary.approvedRate*100).toFixed(0)}% of requests in this period.</small></div>
        </section>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(4,minmax(0,1fr))',gap:14,marginBottom:14}}>
        <section style={card}><h2 style={{margin:'0 0 8px',fontSize:18}}>Spend concentration</h2>{data.categories.length?data.categories.slice(0,7).map(row=><div key={row.label} style={{margin:'12px 0'}}><div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:13}}><span>{row.label} <small style={{color:'#8392a7'}}>({row.count})</small></span><b>{fmt(row.amountMinor)}</b></div><div style={{height:7,background:'#edf2f8',borderRadius:8,marginTop:5}}><i style={{display:'block',height:'100%',width:`${Math.max(2,100*row.amountMinor/maxCategory)}%`,background:'#ea580c',borderRadius:8}}/></div></div>):<p style={{color:'#71819a'}}>No requests in this period.</p>}</section>
        <section style={card}><h2 style={{margin:'0 0 8px',fontSize:18}}>Subsidiary comparison</h2>{data.subsidiaries.length?data.subsidiaries.map(row=><div key={row.id} style={{margin:'12px 0'}}><div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:13}}><span>{row.label}</span><b>{fmt(row.amountMinor)}</b></div><div style={{height:7,background:'#edf2f8',borderRadius:8,marginTop:5}}><i style={{display:'block',height:'100%',width:`${Math.max(2,100*row.amountMinor/maxSubsidiary)}%`,background:'#07936f',borderRadius:8}}/></div><small style={{color:'#8392a7'}}>{row.count} requests</small></div>):<p style={{color:'#71819a'}}>No requests in this period.</p>}</section>
        <section style={card}><h2 style={{margin:'0 0 5px',fontSize:18}}>Vendor exposure</h2><p style={{margin:'0 0 8px',fontSize:12,color:'#8392a7'}}>Share of request value in the selected filters.</p>{data.vendors.length?data.vendors.slice(0,6).map(row=>{const share=data.summary.requestedMinor?row.amountMinor/data.summary.requestedMinor:0;return <div key={row.id} style={{margin:'12px 0'}}><div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:12}}><span>{row.label}</span><b>{fmt(row.amountMinor)}</b></div><div style={{height:6,background:'#edf2f8',borderRadius:8,marginTop:5}}><i style={{display:'block',height:'100%',width:`${Math.max(2,100*row.amountMinor/maxVendor)}%`,background:'#6448d8',borderRadius:8}}/></div><small style={{color:'#8392a7'}}>{row.count} requests · {(share*100).toFixed(1)}% of total</small></div>}):<p style={{color:'#71819a'}}>No vendor spend in this period.</p>}</section>
        <section style={card}><h2 style={{margin:'0 0 8px',fontSize:18}}>Request outcomes</h2>{data.statuses.map(row=><div key={row.label} style={{display:'flex',justifyContent:'space-between',gap:8,padding:'10px 0',borderBottom:'1px solid #e8edf4'}}><span>{row.label}</span><b>{row.count}</b></div>)}{!data.statuses.length&&<p style={{color:'#71819a'}}>No request outcomes yet.</p>}<div style={{marginTop:12,padding:12,borderRadius:10,background:'#f3f7fd'}}><small style={{color:'#71819a'}}>APPROVED BUT UNPAID</small><strong style={{display:'block',marginTop:4,color:'#13244a'}}>{fmt(data.summary.approvedUnpaidMinor)} <small style={{fontSize:12,fontWeight:500}}>({data.summary.approvedUnpaidCount} requests)</small></strong></div></section>
      </div>
      <section style={card}><div style={{display:'flex',justifyContent:'space-between',alignItems:'start',gap:10,flexWrap:'wrap'}}><div><h2 style={{margin:'0 0 5px',fontSize:19}}>Decision queue</h2><p style={{margin:0,color:'#7b8aa1',fontSize:13}}>Oldest pending requests in the selected reporting window. Open a row for full context and chat.</p></div><span style={{fontSize:12,color:'#71819a'}}>{data.decisionQueue.length} shown</span></div>
        {data.decisionQueue.length?<div style={{overflowX:'auto',marginTop:12}}><table style={{width:'100%',borderCollapse:'collapse',minWidth:780}}><thead><tr>{['Request','Company / category','Requested','Waiting','Status'].map(label=><th key={label} style={{textAlign:'left',padding:'10px 8px',color:'#71819a',fontSize:11,borderBottom:'1px solid #e8edf4'}}>{label}</th>)}</tr></thead><tbody>{data.decisionQueue.slice(0,10).map(row=><tr key={row.id} onClick={()=>{const detail=decisionDossiers.get(row.id);if(detail)setSelectedRequest(detail)}} style={{borderBottom:'1px solid #edf1f6',cursor:decisionDossiers.has(row.id)?'pointer':'default'}} title={`Open request · ${row.systemId}`}><td style={{padding:'12px 8px'}}><b style={{display:'block',color:'#182847'}}>{row.title}</b><small style={{color:'#71819a'}}>{row.requestNumber} · <span style={{fontFamily:'ui-monospace, SFMono-Regular, Menlo, monospace'}}>{row.systemId}</span></small></td><td style={{padding:'12px 8px'}}>{row.subsidiary}<small style={{display:'block',color:'#71819a'}}>{row.category}</small></td><td style={{padding:'12px 8px',fontWeight:750}}>{fmt(row.amountMinor)}</td><td style={{padding:'12px 8px',color:row.ageDays>3?'#b42318':'#475569'}}>{row.ageDays} days</td><td style={{padding:'12px 8px'}}><span style={{padding:'4px 8px',background:'#fff4db',color:'#955d00',borderRadius:12,fontSize:11,fontWeight:750}}>{row.status.replaceAll('_',' ')}</span></td></tr>)}</tbody></table></div>:<p style={{color:'#71819a',marginTop:14}}>No pending decisions in this period.</p>}
      </section>
      <p style={{fontSize:11,color:'#8593a8',margin:'12px 2px'}}>Planning estimates use recorded payments from the previous three complete months. They are historical baselines, not guaranteed forecasts or approval recommendations.</p>
      {selectedRequest&&<RequestDossierModal request={selectedRequest} onClose={()=>setSelectedRequest(null)}/>}
    </>}
  </>;
}
