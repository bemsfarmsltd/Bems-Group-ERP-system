'use client';

import React, { useMemo, useState } from 'react';
import {
  FileText,
  Sparkles,
  CheckCircle2,
  Plus,
  Trash2,
  ExternalLink,
  Scale,
  GitPullRequest,
  Wand2,
  BookOpen,
} from 'lucide-react';
import { fmtDate } from './types';

interface ProductDocsStudioProps {
  project: any;
  workItems: any[];
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onRefresh: () => Promise<void>;
}

const DOC_TEMPLATES: Record<string, { title: string; category: string; content: string }> = {
  PRD: {
    title: 'Product Requirements Document (PRD)',
    category: 'PRD',
    content: `# 1. Problem Statement & Executive Summary
Describe the core user/business problem and strategic goal.

# 2. Target Users & Personas
- Primary Persona:
- Secondary Persona:

# 3. Functional Requirements & User Stories
- User can authenticate and access role-scoped dashboard
- System validates all financial and operational inputs
- Real-time audit logging and status notifications
- Exportable executive reports and compliance trail

# 4. Non-Functional Requirements & SLA
- Uptime Target: 99.9%
- API P95 Latency: < 250ms

# 5. Success Metrics & KPIs
- Adoption rate, error reduction %, delivery timeline`,
  },
  ARCHITECTURE: {
    title: 'System Architecture & Technical RFC',
    category: 'ARCHITECTURE',
    content: `# 1. Architecture Overview
High-level component boundaries, frontend, backend API, and data layer.

# 2. Database Schema & Data Flow
- Core entities and indexing strategy
- Caching & state synchronization

# 3. Security, RBAC & Compliance
- Strict 3-role boundary & tenant isolation
- Audit logging & secret management

# 4. Failure Modes & Rollback Strategy
- Graceful degradation and backup plan`,
  },
  API_SPEC: {
    title: 'API Contract & External Integration Spec',
    category: 'API_SPEC',
    content: `# 1. Endpoints & Payloads
- GET /api/...
- POST /api/...

# 2. Authentication & Webhooks
- Bearer / Session cookie headers
- Idempotency & retry policy`,
  },
  RUNBOOK: {
    title: 'Production Deployment & Operations Runbook',
    category: 'DEPLOYMENT_PLAN',
    content: `# 1. Pre-Flight Checklist
- Database migrations verified
- Environment variables confirmed
- QA regression suite 100% green

# 2. Cutover & Verification Steps
- Health check endpoint verification
- Smoke test critical flows

# 3. Emergency Rollback Procedure
- Revert release tag & notify engineering lead`,
  },
};

export default function ProductDocsStudio({
  project,
  workItems,
  onSelectWorkItem,
  onPatchWorkItem,
  onRefresh,
}: ProductDocsStudioProps) {
  const docs: any[] = project.documents || [];
  const decisions: any[] = project.decisions || [];
  const changeRequests: any[] = project.changeRequests || [];

  const [section, setSection] = useState<'docs' | 'rice' | 'governance'>('docs');
  const [selectedDocId, setSelectedDocId] = useState<string>(docs[0]?.id || '');
  const [editTitle, setEditTitle] = useState<string>(docs[0]?.title || '');
  const [editCategory, setEditCategory] = useState<string>(docs[0]?.category || 'PRD');
  const [editContent, setEditContent] = useState<string>(docs[0]?.contentMarkdown || '');
  const [editUrl, setEditUrl] = useState<string>(docs[0]?.fileUrl || '');
  const [busy, setBusy] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [adrForm, setAdrForm] = useState({ title: '', decision: '', reason: '', impactSummary: '' });
  const [crForm, setCrForm] = useState({
    title: '',
    existingScope: '',
    proposedChange: '',
    reason: '',
    budgetImpactNgn: '0',
    timelineImpactDays: '0',
  });

  const activeDoc = useMemo(() => docs.find((d) => d.id === selectedDocId) || null, [docs, selectedDocId]);

  const selectDoc = (doc: any) => {
    setSelectedDocId(doc.id);
    setEditTitle(doc.title || '');
    setEditCategory(doc.category || 'PRD');
    setEditContent(doc.contentMarkdown || '');
    setEditUrl(doc.fileUrl || '');
  };

  const createFromTemplate = async (key: string) => {
    const tpl = DOC_TEMPLATES[key] || DOC_TEMPLATES.PRD;
    setBusy(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_DOCUMENT',
          projectId: project.id,
          title: `${project.title} — ${tpl.title}`,
          category: tpl.category,
          contentMarkdown: tpl.content,
        }),
      });
      const json = await res.json();
      await onRefresh();
      if (json.document) selectDoc(json.document);
    } finally {
      setBusy(false);
    }
  };

  const saveDocument = async (approvalStatus?: string) => {
    if (!activeDoc) return;
    setBusy(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_DOCUMENT',
          docId: activeDoc.id,
          title: editTitle,
          category: editCategory,
          contentMarkdown: editContent,
          fileUrl: editUrl,
          approvalStatus: approvalStatus || activeDoc.approvalStatus,
          bumpVersion: true,
        }),
      });
      setToastMsg('Document saved & version bumped.');
      setTimeout(() => setToastMsg(null), 2500);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const deleteDocument = async (docId: string) => {
    setBusy(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'DELETE_DOCUMENT', docId }),
      });
      setSelectedDocId('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const generateBacklogFromDoc = async () => {
    const bullets = editContent
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^[-*•]\s+.{5,}/.test(l));
    if (bullets.length === 0) {
      setToastMsg('Add bullet lines starting with "- " in the document to convert into backlog stories.');
      setTimeout(() => setToastMsg(null), 3500);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'GENERATE_BACKLOG_FROM_PRD',
          projectId: project.id,
          lines: bullets,
          itemType: 'STORY',
        }),
      });
      const json = await res.json();
      setToastMsg(`Generated ${json.count || bullets.length} user stories in Product Backlog!`);
      setTimeout(() => setToastMsg(null), 3500);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  // RICE Prioritization calculation stored in workItem.customFieldsJson
  const riceItems = useMemo(() => {
    return workItems.map((w) => {
      let cf: any = {};
      try {
        cf = JSON.parse(w.customFieldsJson || '{}');
      } catch {}
      const reach = Number(cf.riceReach ?? (w.priority === 'URGENT' ? 9 : w.priority === 'HIGH' ? 7 : 5));
      const impact = Number(cf.riceImpact ?? (w.priority === 'URGENT' ? 3 : w.priority === 'HIGH' ? 2 : 1));
      const confidence = Number(cf.riceConfidence ?? 80);
      const effort = Math.max(1, Number(w.storyPoints || cf.riceEffort || 3));
      const score = Math.round(((reach * impact * (confidence / 100)) / effort) * 10);
      return { ...w, cf, reach, impact, confidence, effort, riceScore: score };
    }).sort((a, b) => b.riceScore - a.riceScore);
  }, [workItems]);

  const updateRiceField = async (item: any, patch: Record<string, number>) => {
    const nextCf = { ...item.cf, ...patch };
    await onPatchWorkItem(item.id, {
      customFieldsJson: JSON.stringify(nextCf),
      ...(patch.riceEffort ? { storyPoints: patch.riceEffort } : {}),
    });
  };

  const createAdr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adrForm.title.trim() || !adrForm.decision.trim()) return;
    setBusy(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CREATE_DECISION', projectId: project.id, ...adrForm }),
      });
      setAdrForm({ title: '', decision: '', reason: '', impactSummary: '' });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const createChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crForm.title.trim() || !crForm.proposedChange.trim()) return;
    setBusy(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CREATE_CHANGE_REQUEST', projectId: project.id, ...crForm }),
      });
      setCrForm({ title: '', existingScope: '', proposedChange: '', reason: '', budgetImpactNgn: '0', timelineImpactDays: '0' });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const updateCrStatus = async (id: string, status: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_CHANGE_REQUEST_STATUS', id, status }),
    });
    await onRefresh();
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSection('docs')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              section === 'docs' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> PRDs, Architecture &amp; Specs ({docs.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('rice')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              section === 'rice' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Scale className="h-3.5 w-3.5" /> Product Discovery &amp; RICE Scoring ({workItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('governance')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              section === 'governance' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <GitPullRequest className="h-3.5 w-3.5" /> ADR Decisions ({decisions.length}) &amp; Change Control ({changeRequests.length})
          </button>
        </div>

        {toastMsg && (
          <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-700">
            {toastMsg}
          </span>
        )}
      </div>

      {/* 1. PRDs, Architecture & Technical Documentation Studio */}
      {section === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Document Tree & 1-Click Templates */}
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3 h-fit">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              1-Click Document Starters
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['PRD', '+ Product PRD'],
                  ['ARCHITECTURE', '+ Tech RFC / Arch'],
                  ['API_SPEC', '+ API Contract'],
                  ['RUNBOOK', '+ Go-Live Runbook'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  disabled={busy}
                  onClick={() => void createFromTemplate(key)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700 text-left transition"
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-1.5">
              <div className="text-[11px] font-bold uppercase text-slate-400">
                Project Documents ({docs.length})
              </div>
              {docs.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  Click any starter above to author your PRD, Architecture RFC, API Spec, or Production Runbook.
                </p>
              ) : (
                docs.map((d) => {
                  const active = d.id === activeDoc?.id;
                  return (
                    <div
                      key={d.id}
                      onClick={() => selectDoc(d)}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        active ? 'border-orange-400 bg-orange-50/40' : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-slate-600">
                          {d.category} · v{d.version || 1}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                            d.approvalStatus === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-700'
                              : d.approvalStatus === 'IN_REVIEW'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {d.approvalStatus}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 mt-1 line-clamp-1">{d.title}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">Updated {fmtDate(d.updatedAt)}</div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Live Markdown / PRD Editor & PRD-to-Backlog Generator */}
          <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            {!activeDoc ? (
              <div className="py-16 text-center space-y-2">
                <FileText className="h-8 w-8 text-slate-300 mx-auto" />
                <div className="text-sm font-black text-slate-800">Select or Create a Specification Document</div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Author PRDs, Technical Specs, API Contracts, and Production Runbooks — and convert bulleted requirements directly into Backlog User Stories in 1 click.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700"
                    >
                      {['PRD', 'BRD', 'ARCHITECTURE', 'TECHNICAL_DESIGN', 'API_SPEC', 'DEPLOYMENT_PLAN', 'TEST_PLAN', 'MEETING_MINUTES', 'CLOSURE_REPORT'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-black text-slate-900"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void generateBacklogFromDoc()}
                      title="Convert bullet lines (- ) in this doc into Backlog Stories"
                      className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1.5 text-xs font-bold text-purple-700 hover:bg-purple-100"
                    >
                      <Wand2 className="h-3.5 w-3.5" /> Generate Backlog Stories
                    </button>
                    {activeDoc.approvalStatus !== 'APPROVED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void saveDocument('APPROVED')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve Spec
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveDocument()}
                      className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
                    >
                      Save v{(activeDoc.version || 1) + 1}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteDocument(activeDoc.id)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    value={editUrl}
                    onChange={(e) => setEditUrl(e.target.value)}
                    placeholder="External Figma / Confluence / Google Doc / Swagger URL (Optional)..."
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                  />
                  {editUrl && (
                    <a
                      href={editUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      Open Link <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <textarea
                  rows={16}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  placeholder="Write Markdown specification... (Tip: Any line starting with '- ' can be converted into a Backlog Story with 1 click!)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/40 focus:bg-white p-4 font-mono text-xs text-slate-800 leading-relaxed outline-none focus:border-orange-300"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. Product Discovery & RICE Prioritization Matrix */}
      {section === 'rice' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
            <div>
              <h4 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-orange-600" /> RICE Product Prioritization Matrix
              </h4>
              <p className="text-xs text-slate-500">
                Score features by <strong>Reach × Impact × Confidence ÷ Effort</strong> to rank what delivers the highest business value per story point.
              </p>
            </div>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/60 text-[10px] font-extrabold uppercase text-slate-500">
                <th className="py-2.5 px-4">Rank</th>
                <th className="py-2.5 px-3">Feature / Story</th>
                <th className="py-2.5 px-3">Reach (1-10)</th>
                <th className="py-2.5 px-3">Impact (1-3x)</th>
                <th className="py-2.5 px-3">Confidence (%)</th>
                <th className="py-2.5 px-3">Effort (Pts)</th>
                <th className="py-2.5 px-4">RICE Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {riceItems.map((item, idx) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono font-black text-slate-500">#{idx + 1}</td>
                  <td onClick={() => onSelectWorkItem(item)} className="py-2.5 px-3 cursor-pointer">
                    <span className="font-mono font-bold text-orange-700 mr-2">{item.itemKey}</span>
                    <span className="font-bold text-slate-900">{item.title}</span>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      min={1}
                      max={10}
                      defaultValue={item.reach}
                      onBlur={(e) => void updateRiceField(item, { riceReach: Number(e.target.value || 5) })}
                      className="w-14 rounded border border-slate-200 px-2 py-1 font-bold"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      value={item.impact}
                      onChange={(e) => void updateRiceField(item, { riceImpact: Number(e.target.value) })}
                      className="rounded border border-slate-200 bg-white px-2 py-1 font-bold"
                    >
                      <option value={3}>3x (Massive)</option>
                      <option value={2}>2x (High)</option>
                      <option value={1}>1x (Medium)</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      value={item.confidence}
                      onChange={(e) => void updateRiceField(item, { riceConfidence: Number(e.target.value) })}
                      className="rounded border border-slate-200 bg-white px-2 py-1 font-bold"
                    >
                      <option value={100}>100% (High)</option>
                      <option value={80}>80% (Medium)</option>
                      <option value={50}>50% (Low)</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      defaultValue={item.effort}
                      onBlur={(e) => void updateRiceField(item, { riceEffort: Number(e.target.value || 3) })}
                      className="w-14 rounded border border-slate-200 px-2 py-1 font-bold"
                    />
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="rounded-full bg-orange-50 border border-orange-200 px-2.5 py-1 font-mono text-xs font-black text-orange-700">
                      {item.riceScore}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. Architecture Decisions (ADR) & Formal Change Requests (CRs) */}
      {section === 'governance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* ADR Decisions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h4 className="text-sm font-black text-slate-900">Architecture &amp; Product Decision Log (ADRs)</h4>
              <p className="text-xs text-slate-500">Record permanent technical &amp; product trade-off decisions.</p>
            </div>
            <form onSubmit={createAdr} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <input
                required
                value={adrForm.title}
                onChange={(e) => setAdrForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="ADR Title (e.g. ADR-01: Use Monnify Single Pool Wallet Backing)"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold"
              />
              <textarea
                required
                rows={2}
                value={adrForm.decision}
                onChange={(e) => setAdrForm((p) => ({ ...p, decision: e.target.value }))}
                placeholder="Decision & Architectural Rationale..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5"
              />
              <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white">
                + Log Decision (ADR)
              </button>
            </form>
            <div className="space-y-2">
              {decisions.map((d) => (
                <div key={d.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-900">{d.title}</span>
                    <span className="text-[10px] text-slate-400">{fmtDate(d.approvedAt)}</span>
                  </div>
                  <p className="text-slate-600">{d.decision}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Formal Scope/Budget Change Requests */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h4 className="text-sm font-black text-slate-900">Formal Change Control Board (CRs)</h4>
              <p className="text-xs text-slate-500">Track scope, timeline, and budget change requests.</p>
            </div>
            <form onSubmit={createChangeRequest} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <input
                required
                value={crForm.title}
                onChange={(e) => setCrForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="Change Request Title (e.g. Add Offline Biometric Sync)"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold"
              />
              <textarea
                required
                rows={2}
                value={crForm.proposedChange}
                onChange={(e) => setCrForm((p) => ({ ...p, proposedChange: e.target.value }))}
                placeholder="Proposed scope / architecture change..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  value={crForm.budgetImpactNgn}
                  onChange={(e) => setCrForm((p) => ({ ...p, budgetImpactNgn: e.target.value }))}
                  placeholder="Budget Impact (NGN)"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                />
                <input
                  type="number"
                  value={crForm.timelineImpactDays}
                  onChange={(e) => setCrForm((p) => ({ ...p, timelineImpactDays: e.target.value }))}
                  placeholder="Timeline Impact (Days)"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                />
              </div>
              <button type="submit" disabled={busy} className="rounded-lg bg-orange-600 px-3 py-1.5 font-bold text-white">
                + Raise Change Request
              </button>
            </form>
            <div className="space-y-2">
              {changeRequests.map((cr) => (
                <div key={cr.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-orange-700">{cr.changeCode} · {cr.title}</span>
                    <select
                      value={cr.status}
                      onChange={(e) => void updateCrStatus(cr.id, e.target.value)}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold"
                    >
                      {['PENDING', 'APPROVED', 'IMPLEMENTED', 'REJECTED'].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <p className="text-slate-600">{cr.proposedChange}</p>
                  <div className="text-[10px] text-slate-400">
                    Impact: +{cr.timelineImpactDays}d · ₦{(Number(cr.budgetImpactMinor || 0) / 100).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
