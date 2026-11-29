'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  GitBranch,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  Wrench,
  DollarSign,
  ExternalLink,
  X,
} from 'lucide-react';
import { AssigneeAvatarChip } from '@/components/projects/pmUiPrimitives';

interface ProjectHandoverVaultViewProps {
  projects: any[];
  actor: { id: string; legalName: string; role: string };
  isExecutive: boolean;
  onRefresh: () => Promise<void>;
}

const CRED_CATEGORIES = [
  'TECH_STACK',
  'CLOUD_HOSTING',
  'DATABASE',
  'GITHUB',
  'SAAS_SUBSCRIPTION',
  'AUTH_OAUTH',
  'MEDIA_PLATFORM',
  'OPS_PORTAL',
  'HARDWARE',
];

function parseVaultNotes(raw?: string | null): {
  text: string;
  authType?: string;
  billingCycle?: string;
  costNgn?: number | null;
  renewalDate?: string | null;
  financeReqNumber?: string | null;
} {
  if (!raw) return { text: '' };
  try {
    const p = JSON.parse(raw);
    if (typeof p === 'object' && p !== null) return p;
    return { text: String(raw) };
  } catch {
    return { text: String(raw) };
  }
}

export default function ProjectHandoverVaultView({
  projects,
  actor,
  isExecutive,
  onRefresh,
}: ProjectHandoverVaultViewProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');
  const [activeVaultTab, setActiveVaultTab] = useState<'credentials' | 'handovers' | 'media'>('credentials');
  const [showSubmitModal, setShowSubmitModal] = useState<'credential' | 'handover' | null>(null);
  const [busy, setBusy] = useState(false);

  // Target project when submitting
  const [submitProjectId, setSubmitProjectId] = useState<string>(projects[0]?.id || '');

  // Handover submission form
  const [docTitle, setDocTitle] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [docSummary, setDocSummary] = useState('');
  const [techInput, setTechInput] = useState('');
  const [technologies, setTechnologies] = useState<string[]>([]);

  // Credential Vault form
  const [toolName, setToolName] = useState('');
  const [credCategory, setCredCategory] = useState('TECH_STACK');
  const [credEnv, setCredEnv] = useState('PROD');
  const [loginUrl, setLoginUrl] = useState('');
  const [username, setUsername] = useState('');
  const [secret, setSecret] = useState('');
  const [costNgn, setCostNgn] = useState('');
  const [billingCycle, setBillingCycle] = useState('MONTHLY');
  const [renewalDate, setRenewalDate] = useState('');
  const [connectToFinance, setConnectToFinance] = useState(true);
  const [credNotes, setCredNotes] = useState('');
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, string>>({});
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultSuccess, setVaultSuccess] = useState<string | null>(null);

  // Attachment upload form
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState('TECHNICAL_DESIGN');
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const scopedProjects = useMemo(() => {
    if (selectedProjectId === 'ALL') return projects;
    return projects.filter((p) => p.id === selectedProjectId);
  }, [projects, selectedProjectId]);

  const activeProject = useMemo(
    () => (selectedProjectId === 'ALL' ? projects[0] || null : projects.find((p) => p.id === selectedProjectId) || projects[0] || null),
    [projects, selectedProjectId]
  );

  // Aggregate across selected project(s) so Admin immediately sees everything submitted across the workspace or per project
  const allCredentials = useMemo(() => {
    const rows: any[] = [];
    for (const p of scopedProjects) {
      for (const c of p.credentialEntries || []) {
        rows.push({ ...c, projectCode: p.projectCode, projectTitle: p.title });
      }
    }
    return rows;
  }, [scopedProjects]);

  const allHandovers = useMemo(() => {
    const rows: any[] = [];
    for (const p of scopedProjects) {
      for (const h of p.staffHandovers || []) {
        rows.push({ ...h, projectId: p.id, projectCode: p.projectCode, projectTitle: p.title });
      }
    }
    return rows;
  }, [scopedProjects]);

  const allDocuments = useMemo(() => {
    const rows: any[] = [];
    for (const p of scopedProjects) {
      for (const d of p.documents || []) {
        if (d.category !== 'DISCOVERY_CANVAS') {
          rows.push({ ...d, projectCode: p.projectCode, projectTitle: p.title });
        }
      }
    }
    return rows;
  }, [scopedProjects]);

  const canVerifyOrReveal = isExecutive;

  const handleAddTech = () => {
    const val = techInput.trim();
    if (!val || technologies.includes(val)) return;
    setTechnologies((prev) => [...prev, val]);
    setTechInput('');
  };

  const handleSubmitHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = submitProjectId || activeProject?.id;
    if (!targetId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/projects/handover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: targetId,
          docTitle,
          docUrl,
          docSummary,
          technologies,
        }),
      });
      if (res.ok) {
        setDocTitle('');
        setDocUrl('');
        setDocSummary('');
        setTechnologies([]);
        setShowSubmitModal(null);
        setVaultSuccess('Staff Documentation & Tech Stack submitted to Admin Ledger!');
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyHandover = async (projectId: string, handoverId: string) => {
    setBusy(true);
    try {
      await fetch('/api/projects/handover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'VERIFY_HANDOVER',
          projectId,
          handoverId,
        }),
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleAddCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = submitProjectId || activeProject?.id;
    if (!targetId) return;
    setBusy(true);
    setVaultError(null);
    setVaultSuccess(null);
    try {
      const res = await fetch('/api/projects/handover', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: targetId,
          toolName,
          category: credCategory,
          environment: credEnv,
          loginUrl,
          username,
          secret,
          costNgn: Number(costNgn || 0),
          billingCycle,
          renewalDate: renewalDate || null,
          connectToFinance: connectToFinance && Number(costNgn || 0) > 0,
          notes: credNotes,
        }),
      });
      if (res.ok) {
        setToolName('');
        setLoginUrl('');
        setUsername('');
        setSecret('');
        setCostNgn('');
        setRenewalDate('');
        setCredNotes('');
        setShowSubmitModal(null);
        setVaultSuccess(
          connectToFinance && Number(costNgn || 0) > 0
            ? 'Encrypted credential saved to Admin Vault & Subscription Requisition sent to Finance!'
            : 'Encrypted credential saved to Admin Vault (Visible only to GMD / Super Admin).'
        );
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleReveal = async (credentialId: string) => {
    if (revealedSecrets[credentialId]) {
      setRevealedSecrets((prev) => {
        const next = { ...prev };
        delete next[credentialId];
        return next;
      });
      return;
    }
    setVaultError(null);
    const res = await fetch('/api/projects/handover', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REVEAL_SECRET', credentialId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setVaultError(json.error || 'Access denied: Only GMD / Super Admin can decrypt project credentials.');
      return;
    }
    setRevealedSecrets((prev) => ({ ...prev, [credentialId]: json.secret }));
  };

  const handlePushSubscriptionToFinance = async (credentialId: string, cost?: number) => {
    setBusy(true);
    try {
      const res = await fetch('/api/projects/handover', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'PUSH_SUBSCRIPTION_TO_FINANCE',
          credentialId,
          costNgn: cost || 25000,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setVaultSuccess(`Created Finance Subscription Requisition ${json.requestNumber}!`);
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = activeProject?.id;
    if (!file || !targetId) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('projectId', targetId);
      fd.append('title', uploadTitle.trim() || file.name);
      fd.append('category', uploadCategory);
      fd.append('file', file);
      const res = await fetch('/api/projects/attachments', { method: 'POST', body: fd });
      if (res.ok) {
        setUploadTitle('');
        await onRefresh();
      }
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleDeleteDoc = async (id: string) => {
    setBusy(true);
    try {
      await fetch(`/api/projects/attachments?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {vaultError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 flex items-center justify-between">
          <span>{vaultError}</span>
          <button type="button" onClick={() => setVaultError(null)}>✕</button>
        </div>
      )}
      {vaultSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{vaultSuccess}</span>
          <button type="button" onClick={() => setVaultSuccess(null)}>✕</button>
        </div>
      )}

      {/* Top Filter & Action Control Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Filter By Project / Sub-Project
            </label>
            <select
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value);
                if (e.target.value !== 'ALL') setSubmitProjectId(e.target.value);
              }}
              className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 focus:border-orange-400 focus:outline-none"
            >
              <option value="ALL">All Projects &amp; Sub-Projects ({projects.length})</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectCode} · {p.title}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold mt-4">
            <button
              type="button"
              onClick={() => setActiveVaultTab('credentials')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                activeVaultTab === 'credentials' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock className="h-3.5 w-3.5 text-orange-600" /> Staff-Submitted Credentials &amp; Subscriptions ({allCredentials.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveVaultTab('handovers')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                activeVaultTab === 'handovers' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wrench className="h-3.5 w-3.5 text-indigo-600" /> Staff Documentation &amp; Tools Used ({allHandovers.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveVaultTab('media')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                activeVaultTab === 'media' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5 text-emerald-600" /> Project Files &amp; Media ({allDocuments.length})
            </button>
          </div>
        </div>

        {/* Right Indicator / Staff Submission Controls */}
        {!isExecutive ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSubmitProjectId(activeProject?.id || projects[0]?.id || '');
                setShowSubmitModal('handover');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 shadow-2xs"
            >
              <Wrench className="h-3.5 w-3.5 text-indigo-600" /> + Submit Docs &amp; Tech Used
            </button>
            <button
              type="button"
              onClick={() => {
                setSubmitProjectId(activeProject?.id || projects[0]?.id || '');
                setShowSubmitModal('credential');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-700 shadow-2xs"
            >
              <KeyRound className="h-3.5 w-3.5" /> + Submit Tool, Credential / Subscription
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-600">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Staff Submit via Staff Portal · Admin View &amp; Decrypt Only</span>
          </div>
        )}
      </div>

      {/* =====================================================================
          STAFF-ONLY INLINE SUBMISSION WORKSPACE (SHOWN ONLY ON STAFF PORTAL)
         ===================================================================== */}
      {!isExecutive && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Form: Staff Submit Documentation & Technologies Used */}
          <form
            onSubmit={handleSubmitHandover}
            className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
                  Staff Portal Submission → Admin Handover Ledger
                </span>
                <h4 className="text-sm font-black text-slate-900">
                  Submit Documentation &amp; Technologies / Tools Used
                </h4>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Target Project / Sub-Project</label>
              <select
                required
                value={submitProjectId || activeProject?.id || ''}
                onChange={(e) => setSubmitProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-900"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} · {p.title}
                  </option>
                ))}
              </select>
            </div>

            <input
              required
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Documentation title (e.g. SmartAIRS Lagos API & Runbook)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
            />
            <input
              value={docUrl}
              onChange={(e) => setDocUrl(e.target.value)}
              placeholder="External doc link (Notion / Google Docs / Confluence URL, optional)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            />
            <textarea
              required
              rows={3}
              value={docSummary}
              onChange={(e) => setDocSummary(e.target.value)}
              placeholder="Architecture, operational SOPs, deployment steps, or field handover summary..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3"
            />

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Technologies, Tools, or Equipment Used
              </label>
              <div className="flex gap-2">
                <input
                  value={techInput}
                  onChange={(e) => setTechInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTech();
                    }
                  }}
                  placeholder="e.g. Next.js, PostgreSQL, Supabase, POS Terminal..."
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                />
                <button
                  type="button"
                  onClick={handleAddTech}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold text-slate-800 hover:bg-slate-50"
                >
                  + Add
                </button>
              </div>
              {technologies.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {technologies.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[11px] font-bold text-orange-800"
                    >
                      {t}
                      <button
                        type="button"
                        onClick={() => setTechnologies((prev) => prev.filter((x) => x !== t))}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-slate-900 py-2.5 font-bold text-white hover:bg-slate-800"
            >
              {busy ? 'Submitting...' : 'Submit My Documentation & Tech Stack'}
            </button>
          </form>

          {/* Right Form: Staff Submit Project Tool, Login Credential, Auth Token & Subscription */}
          <form
            onSubmit={handleAddCredential}
            className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                  Staff Submission → Admin-Only Vault
                </span>
                <h4 className="text-sm font-black text-slate-900">
                  Add Project Tool, Login Credential, Auth Token &amp; Subscription
                </h4>
              </div>
              <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold text-white">
                AES-256-GCM
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Project</label>
                <select
                  required
                  value={submitProjectId || activeProject?.id || ''}
                  onChange={(e) => setSubmitProjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-bold"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectCode} · {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Category</label>
                <select
                  value={credCategory}
                  onChange={(e) => setCredCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-bold"
                >
                  {CRED_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Environment</label>
                <select
                  value={credEnv}
                  onChange={(e) => setCredEnv(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-bold"
                >
                  <option value="PROD">PRODUCTION</option>
                  <option value="STAGING">STAGING</option>
                  <option value="DEV">DEVELOPMENT</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Tool / Platform / Technology
                </label>
                <input
                  required
                  value={toolName}
                  onChange={(e) => setToolName(e.target.value)}
                  placeholder="e.g. AWS, Vercel, GitHub PAT, Supabase"
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Login / Console / Docs URL
                </label>
                <input
                  value={loginUrl}
                  onChange={(e) => setLoginUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Account Username / Email / Key ID
                </label>
                <input
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="devops@bemserp.work"
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Password / API Key / PAT / Auth Secret
                </label>
                <input
                  required
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder="Encrypted before DB storage"
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>

            <div className="rounded-xl border border-orange-200 bg-orange-50/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-700 flex items-center gap-1">
                  <DollarSign className="h-3.5 w-3.5" /> Subscription &amp; Finance Billing Connection
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={connectToFinance}
                    onChange={(e) => setConnectToFinance(e.target.checked)}
                    className="rounded border-slate-300 text-orange-600"
                  />
                  Auto-Raise Finance Requisition
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  value={costNgn}
                  onChange={(e) => setCostNgn(e.target.value)}
                  placeholder="Cost (₦)"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold"
                />
                <select
                  value={billingCycle}
                  onChange={(e) => setBillingCycle(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="ANNUAL">Annual</option>
                  <option value="ONE_OFF">One-Off</option>
                  <option value="FREE_TIER">Free Tier (₦0)</option>
                </select>
                <input
                  type="date"
                  value={renewalDate}
                  onChange={(e) => setRenewalDate(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1"
                />
              </div>
            </div>

            <input
              value={credNotes}
              onChange={(e) => setCredNotes(e.target.value)}
              placeholder="2FA phone/authenticator owner, webhook secret notes, or documentation URL..."
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
            />

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 font-bold text-white hover:bg-orange-700"
            >
              <KeyRound className="h-3.5 w-3.5" /> Save to Admin-Only Encrypted Vault
            </button>
          </form>
        </div>
      )}

      {/* =====================================================================
          TAB 1: ADMIN INSPECTION LEDGER OF ALL STAFF-SUBMITTED CREDENTIALS, TOOLS, AUTH & FINANCE SUBSCRIPTIONS
         ===================================================================== */}
      {activeVaultTab === 'credentials' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
                  <Lock className="h-3 w-3 text-orange-400" /> Admin-Only Inspection Register (AES-256-GCM)
                </span>
                <span className="text-xs font-bold text-slate-500">
                  {canVerifyOrReveal
                    ? 'You are signed in as Admin/GMD — full decryption & Finance billing enabled'
                    : 'Staff View — you can submit entries, but only GMD/Super Admin can view & decrypt'}
                </span>
              </div>
              <h3 className="text-base font-black text-slate-900 mt-1">
                Staff-Submitted Tools, Login Credentials, Authentication &amp; Finance Subscriptions ({allCredentials.length})
              </h3>
            </div>
          </div>

          {allCredentials.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 py-14 text-center space-y-3">
              <KeyRound className="h-9 w-9 text-slate-300 mx-auto" />
              <div>
                <h4 className="text-sm font-black text-slate-800">No Staff Tools, Credentials, or Subscriptions Submitted Yet</h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                  When staff members submit project tools, hosting logins, API keys, OAuth secrets, or recurring subscriptions from their Staff Portal, they appear here in the Admin inspection table.
                </p>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3">Project</th>
                    <th className="py-2.5 px-3">Tool / Platform</th>
                    <th className="py-2.5 px-3">Category &amp; Env</th>
                    <th className="py-2.5 px-3">Username / Account</th>
                    <th className="py-2.5 px-3">Encrypted Password / Key</th>
                    <th className="py-2.5 px-3">Subscription &amp; Finance</th>
                    <th className="py-2.5 px-3">Submitted By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {allCredentials.map((c: any) => {
                    const meta = parseVaultNotes(c.notes);
                    const revealed = revealedSecrets[c.id];
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/80 align-top">
                        <td className="py-3 px-3">
                          <span className="font-mono text-[11px] font-black text-orange-700">{c.projectCode}</span>
                          <div className="text-[11px] text-slate-500 truncate max-w-[140px]">{c.projectTitle}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-black text-slate-900">{c.toolName}</div>
                          {c.loginUrl && (
                            <a
                              href={c.loginUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 hover:underline mt-0.5"
                            >
                              Open Console <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          {meta.text && <div className="text-[11px] text-slate-500 mt-0.5">{meta.text}</div>}
                        </td>
                        <td className="py-3 px-3">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                            {c.category}
                          </span>
                          <span className="ml-1 rounded-md bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                            {c.environment}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-slate-800">{c.username}</td>
                        <td className="py-3 px-3">
                          {canVerifyOrReveal ? (
                            <div className="space-y-1">
                              <button
                                type="button"
                                onClick={() => void handleToggleReveal(c.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:border-orange-300"
                              >
                                {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                {revealed ? 'Hide Secret' : 'Decrypt Secret'}
                              </button>
                              {revealed && (
                                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 font-mono text-[11px] font-bold text-emerald-950 select-all">
                                  {revealed}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] font-semibold text-slate-400">•••••••• (Admin Only)</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {meta.costNgn && Number(meta.costNgn) > 0 ? (
                            <div className="space-y-1">
                              <div className="font-black text-slate-900">
                                ₦{Number(meta.costNgn).toLocaleString()} / {meta.billingCycle || 'MONTHLY'}
                              </div>
                              {meta.renewalDate && (
                                <div className="text-[10px] text-slate-500">Renews: {meta.renewalDate}</div>
                              )}
                              {meta.financeReqNumber ? (
                                <span className="inline-block rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-black text-emerald-700">
                                  ✓ Finance: {meta.financeReqNumber}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handlePushSubscriptionToFinance(c.id, Number(meta.costNgn))}
                                  className="inline-flex items-center gap-1 rounded-md bg-orange-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-orange-700"
                                >
                                  <DollarSign className="h-3 w-3" /> Push to Finance
                                </button>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePushSubscriptionToFinance(c.id, 25000)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:border-orange-300"
                            >
                              <DollarSign className="h-3 w-3 text-orange-600" /> + Link Finance Sub
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5">
                            <AssigneeAvatarChip name={c.employee?.legalName || 'Staff'} size={22} />
                            <div>
                              <div className="font-bold text-slate-900">{c.employee?.legalName || 'Staff'}</div>
                              <div className="text-[10px] text-slate-400">
                                {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 2: ADMIN INSPECTION LEDGER OF STAFF DOCUMENTATION & TECHNOLOGIES USED
         ===================================================================== */}
      {activeVaultTab === 'handovers' && (
        <div className="space-y-4">
          {/* Staff Handover Compliance Matrix for Active Project */}
          {activeProject && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-orange-600" />
                  Staff Handover Compliance Matrix — {activeProject.projectCode} ({activeProject.title})
                </h3>
                {!isExecutive && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitProjectId(activeProject.id);
                      setShowSubmitModal('handover');
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    + Submit Handover Dossier
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {(activeProject.members || []).map((m: any) => {
                  const h = (activeProject.staffHandovers || []).find((item: any) => item.employeeId === m.employeeId);
                  const credCount = (activeProject.credentialEntries || []).filter(
                    (c: any) => c.employeeId === m.employeeId
                  ).length;
                  let techs: string[] = [];
                  try {
                    techs = h?.technologiesUsedJson ? JSON.parse(h.technologiesUsedJson) : [];
                  } catch {}
                  return (
                    <div key={m.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <AssigneeAvatarChip name={m.employee?.legalName || 'Staff'} size={24} />
                          <span className="text-xs font-bold text-slate-900 truncate">{m.employee?.legalName}</span>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            h?.submissionStatus === 'VERIFIED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : h?.submissionStatus === 'SUBMITTED'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {h?.submissionStatus || 'PENDING'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 space-y-0.5">
                        <div>
                          <strong>Submitted Doc:</strong> {h?.docTitle || 'Not submitted yet'}
                        </div>
                        {h?.docSummary && <div className="text-slate-500 line-clamp-2">{h.docSummary}</div>}
                        <div>
                          <strong>Tools / Tech Stack:</strong> {techs.length > 0 ? techs.join(', ') : 'None listed'}
                        </div>
                        <div>
                          <strong>Vault Credentials Stored:</strong> {credCount}
                        </div>
                      </div>
                      {h?.docUrl && (
                        <a
                          href={h.docUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 hover:underline"
                        >
                          Open Documentation Link <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {h && h.submissionStatus === 'SUBMITTED' && canVerifyOrReveal && (
                        <button
                          type="button"
                          onClick={() => void handleVerifyHandover(activeProject.id, h.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Verify Handover Sign-Off
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Full Submitted Handover Dossiers Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
            <h4 className="text-sm font-black text-slate-900">
              All Staff-Submitted Technical Documentation &amp; Tools Ledger ({allHandovers.length})
            </h4>
            {allHandovers.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No technical documentation dossiers submitted yet. Click <strong>+ Submit Docs &amp; Tech Used</strong> above to submit.
              </p>
            ) : (
              <div className="space-y-3">
                {allHandovers.map((h: any) => {
                  let techs: string[] = [];
                  try {
                    techs = h.technologiesUsedJson ? JSON.parse(h.technologiesUsedJson) : [];
                  } catch {}
                  return (
                    <div key={h.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono text-[11px] font-black text-orange-700 mr-2">{h.projectCode}</span>
                          <span className="text-xs font-black text-slate-900">{h.docTitle}</span>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Submitted by <strong>{h.employee?.legalName}</strong> ({h.employee?.jobTitle || 'Staff'})
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                              h.submissionStatus === 'VERIFIED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {h.submissionStatus}
                          </span>
                          {canVerifyOrReveal && h.submissionStatus !== 'VERIFIED' && (
                            <button
                              type="button"
                              onClick={() => void handleVerifyHandover(h.projectId, h.id)}
                              className="rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                            >
                              Verify ✓
                            </button>
                          )}
                        </div>
                      </div>
                      {h.docSummary && <p className="text-xs text-slate-700 whitespace-pre-wrap">{h.docSummary}</p>}
                      {techs.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {techs.map((t) => (
                            <span
                              key={t}
                              className="rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[10px] font-bold text-orange-800"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                      {h.docUrl && (
                        <a
                          href={h.docUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:underline"
                        >
                          Open External Documentation <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: PROJECT DOCUMENTS & PICTURES VAULT
         ===================================================================== */}
      {activeVaultTab === 'media' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-orange-600" />
                Project Documents &amp; Pictures Vault ({allDocuments.length})
              </h3>
              <p className="text-xs text-slate-500">
                Upload architecture diagrams, contracts, SOPs, site inspection photos, or media deliverables (max 15 MB).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Document / Photo label..."
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-900"
              />
              <select
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
              >
                <option value="TECHNICAL_DESIGN">Technical / Architecture</option>
                <option value="FIELD_MEDIA">Field / Operations Photo</option>
                <option value="DEPLOYMENT_PLAN">Deployment / Runbook</option>
                <option value="CONTRACT">Contract / SLA</option>
              </select>
              <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-orange-700">
                <Upload className="h-3.5 w-3.5" /> Upload File / Picture
                <input type="file" className="hidden" onChange={handleUploadFile} />
              </label>
            </div>
          </div>

          {allDocuments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-8 text-center text-xs text-slate-500">
              No documents or pictures uploaded yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {allDocuments.map((doc: any) => {
                const isImg = doc.assetKind === 'IMAGE' || String(doc.mimeType || '').startsWith('image/');
                return (
                  <div
                    key={doc.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 overflow-hidden flex flex-col"
                  >
                    {isImg && doc.fileUrl ? (
                      <button
                        type="button"
                        onClick={() => setPreviewImage(doc.fileUrl)}
                        className="h-32 w-full bg-slate-100 overflow-hidden"
                      >
                        <img
                          src={doc.fileUrl}
                          alt={doc.title}
                          className="h-full w-full object-cover hover:scale-105 transition"
                        />
                      </button>
                    ) : (
                      <div className="h-32 w-full bg-slate-100 flex items-center justify-center text-slate-400">
                        <FileText className="h-10 w-10" />
                      </div>
                    )}
                    <div className="p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <a
                          href={doc.fileUrl || '#'}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate text-xs font-bold text-slate-900 hover:text-orange-600"
                        >
                          {doc.title}
                        </a>
                        <span className="text-[10px] font-semibold text-slate-500">
                          {doc.projectCode} · {doc.category}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteDoc(doc.id)}
                        className="rounded p-1 text-slate-400 hover:text-rose-600"
                        title="Delete attachment"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          MODAL 1: SUBMIT TOOL, CREDENTIAL, AUTH & FINANCE SUBSCRIPTION
         ===================================================================== */}
      {showSubmitModal === 'credential' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAddCredential}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-orange-600" />
                <h3 className="text-sm font-black text-slate-900">
                  Submit Tool, Login Credential, Auth &amp; Subscription
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitModal(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Target Project</label>
              <select
                value={submitProjectId}
                onChange={(e) => setSubmitProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} · {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={toolName}
                onChange={(e) => setToolName(e.target.value)}
                placeholder="Tool / Platform (e.g. Supabase, AWS, GitHub PAT)"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-900"
              />
              <select
                value={credCategory}
                onChange={(e) => setCredCategory(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-900"
              >
                {CRED_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <input
                value={loginUrl}
                onChange={(e) => setLoginUrl(e.target.value)}
                placeholder="Login / Console URL (https://...)"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900"
              />
              <select
                value={credEnv}
                onChange={(e) => setCredEnv(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-900"
              >
                <option value="PROD">PROD</option>
                <option value="STAGING">STAGING</option>
                <option value="DEV">DEV</option>
              </select>
              <input
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username / Email / Client ID"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900"
              />
              <input
                required
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="Password / API Key / PAT Token"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900"
              />
            </div>

            <div className="rounded-xl border border-orange-200 bg-orange-50/40 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-orange-800">
                <span>Subscription &amp; Finance Connection (Optional)</span>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={connectToFinance}
                    onChange={(e) => setConnectToFinance(e.target.checked)}
                    className="rounded border-slate-300 text-orange-600"
                  />
                  Auto-Raise Finance Requisition
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  value={costNgn}
                  onChange={(e) => setCostNgn(e.target.value)}
                  placeholder="Cost (₦)"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold"
                />
                <select
                  value={billingCycle}
                  onChange={(e) => setBillingCycle(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="ANNUAL">Annual</option>
                  <option value="ONE_OFF">One-Off</option>
                </select>
                <input
                  type="date"
                  value={renewalDate}
                  onChange={(e) => setRenewalDate(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                />
              </div>
            </div>

            <input
              value={credNotes}
              onChange={(e) => setCredNotes(e.target.value)}
              placeholder="2FA / recovery notes / documentation link (optional)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                <KeyRound className="h-3.5 w-3.5" /> Save to Admin-Only Vault
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: SUBMIT STAFF DOCUMENTATION & TECH STACK USED
         ===================================================================== */}
      {showSubmitModal === 'handover' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSubmitHandover}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-orange-600" />
                <h3 className="text-sm font-black text-slate-900">
                  Submit Documentation &amp; Technologies / Tools Used
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitModal(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Target Project</label>
              <select
                value={submitProjectId}
                onChange={(e) => setSubmitProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} · {p.title}
                  </option>
                ))}
              </select>
            </div>

            <input
              required
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Documentation title (e.g. SmartAIRS Lagos API & Runbook)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
            />
            <input
              value={docUrl}
              onChange={(e) => setDocUrl(e.target.value)}
              placeholder="External doc link (Notion / Google Docs / Confluence URL, optional)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
            />
            <textarea
              rows={3}
              required
              value={docSummary}
              onChange={(e) => setDocSummary(e.target.value)}
              placeholder="Architecture, operational SOPs, deployment steps, or field handover summary..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
            />
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600">
                Technologies, Tools, or Equipment Used
              </label>
              <div className="flex gap-2">
                <input
                  value={techInput}
                  onChange={(e) => setTechInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTech();
                    }
                  }}
                  placeholder="e.g. Next.js, PostgreSQL, Supabase, POS Terminal..."
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
                />
                <button
                  type="button"
                  onClick={handleAddTech}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  + Add
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {technologies.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[11px] font-bold text-orange-800"
                  >
                    {t}
                    <button
                      type="button"
                      onClick={() => setTechnologies((prev) => prev.filter((x) => x !== t))}
                      className="text-orange-500 hover:text-rose-600"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                Submit Documentation &amp; Tech Stack
              </button>
            </div>
          </form>
        </div>
      )}

      {previewImage && (
        <div
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-6"
        >
          <img
            src={previewImage}
            alt="Preview"
            className="max-h-[85vh] max-w-[90vw] rounded-2xl shadow-2xl bg-white"
          />
        </div>
      )}
    </div>
  );
}
