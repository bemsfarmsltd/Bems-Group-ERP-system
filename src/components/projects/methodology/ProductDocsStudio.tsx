'use client';

import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  FileText,
  Sparkles,
  Plus,
  CheckCircle2,
  Trash2,
  ExternalLink,
  Calculator,
  Wand2,
  FolderGit2,
  Compass,
  Users,
  Lightbulb,
  Target,
  Layers,
  Award,
  Save,
} from 'lucide-react';
import { postProjectAction } from './types';
import { hasProjectAction, type ProjectActorLike } from '@/lib/projects/project-permissions';

interface ProductDocsStudioProps {
  project: any;
  workItems: any[];
  staffOptions?: any[];
  actorPermissions?: ProjectActorLike | null;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onSelectWorkItem: (item: any) => void;
  onRefresh: () => Promise<void>;
}

const DOC_TEMPLATES: Record<string, { label: string; badge: string; markdown: string }> = {
  PRD_14: {
    label: '14-Section Enterprise PRD',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    markdown: `# 14-Section Product Requirements Document (PRD)

## 1. Executive Overview & Strategic Fit
Define the high-level product vision, subsidiary alignment, and strategic OKR contribution.

## 2. Problem Statement & Evidence
What specific customer, staff, or revenue bottleneck are we solving? Include quantitative evidence.

## 3. Target Outcomes & Success Metrics (KPIs)
- **Primary North Star Metric:** 99.9% transaction reconciliation & < 1.5s latency
- **Adoption Target:** 100% operational rollout within 30 days of Go-Live

## 4. Target Personas & User Roles
- **Executive / GMD:** Real-time portfolio oversight, stage-gate sign-off, and budget release
- **Operations & Field Staff:** Daily execution, mobile/kiosk capture, and automated reporting

## 5. In-Scope Capabilities (Must-Have MVP)
- End-to-end authentication, RBAC role guards, and audit logging
- Core workflow engine with automated state transitions & SLA alerts
- Real-time financial & operational telemetry dashboard

## 6. Out-of-Scope (Non-Goals for this Release)
- Legacy offline desktop sync (deferred to Phase 2)

## 7. User Stories & Epics (Click "⚡ Convert PRD to Backlog" to generate tickets)
- Build core data schema, migrations, and multi-tenant subsidiary isolation
- Implement primary user workflow UI in crisp enterprise light theme
- Integrate external webhook & Monnify/ERP verification endpoints
- Execute automated E2E QA regression suite and production load test

## 8. User Flows & Wireframe / Figma Links
Document step-by-step user journey from entry point to completion state.

## 9. Functional Requirements & Business Rules
Detail exact validation rules, state machine transitions, and edge-case handling.

## 10. Non-Functional Requirements (SLA, Latency, Throughput)
- Availability: 99.95% uptime SLA
- P95 API Response Time: < 300ms

## 11. Data Model, Schema & API Contract Notes
Detail primary tables, foreign key integrity, and REST/Webhook payload schemas.

## 12. Security, Privacy & Compliance Controls
Role-based access control, encrypted secrets vault, and immutable audit trail.

## 13. Dependencies, Assumptions & Launch Risks
Cross-team dependencies, third-party API availability, and mitigation plans.

## 14. Definition of Done & UAT Acceptance Criteria
- [ ] All functional & edge-case tests pass (>= 95% pass rate)
- [ ] Security & data integrity audit signed off
- [ ] Production Runbook & Rollback procedure verified`,
  },
  CHARTER: {
    label: 'Project Charter & Business Case',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    markdown: `# Project Charter & Executive Business Case

## 1. Business Need & ROI Justification
Quantify cost savings, revenue generation, or compliance risk reduction.

## 2. Project Objectives & Measurable Deliverables
- Deliverable 1: Complete technical architecture & approved prototype
- Deliverable 2: Production deployment & staff onboarding

## 3. Scope Boundaries & Assumptions
Explicitly list what is funded under this charter and key operational assumptions.

## 4. Governance, Stage Gates & Sign-Off Authority
Define milestone review cadence and executive sign-off authorities.`,
  },
  ARCHITECTURE: {
    label: 'System Architecture & RFC',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    markdown: `# Technical Architecture & Engineering RFC

## 1. System Context & Component Diagram
Describe frontend, backend services, PostgreSQL schema, queues, and external integrations.

## 2. Data Model & State Machine
Specify entity relationships, indexing strategy, and concurrency locks.

## 3. Failure Modes, Security & Scalability
Rate limiting, idempotency keys, circuit breakers, and horizontal scaling.`,
  },
  API_SPEC: {
    label: 'API & Webhook Contract',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    markdown: `# API & External Integration Specification

## 1. Endpoints & Authentication
- \`POST /api/v1/resource\` (Bearer JWT / HMAC Webhook Signature)

## 2. Request & Response Payloads
Provide sample JSON payloads, status codes (\`200\`, \`400\`, \`403\`, \`500\`), and retry policy.`,
  },
  DEPLOYMENT_PLAN: {
    label: 'Production Runbook & Rollback',
    badge: 'bg-purple-50 text-purple-700 border-purple-200',
    markdown: `# Production Cutover Runbook & Rollback SOP

## 1. Pre-Deployment Verification
- [ ] Database migrations backward-compatible
- [ ] Environment variables & secrets verified in Vault
- [ ] Zero open Critical/Blocker defects

## 2. Cutover Sequence & Smoke Tests
1. Deploy backend & run health check
2. Deploy frontend & verify key user journeys

## 3. Emergency Rollback Procedure (< 5 Minutes)
Revert release tag, restore previous container/build artifact, and notify stakeholders.`,
  },
};

const RACI_BADGES: Record<string, { label: string; desc: string; cls: string }> = {
  R: { label: 'R · Responsible', desc: 'Executes the work', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  A: { label: 'A · Accountable', desc: 'Final approver / owner', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
  C: { label: 'C · Consulted', desc: 'Provides domain input', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  I: { label: 'I · Informed', desc: 'Kept updated on progress', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
};

function parseCustomJson(item: any): Record<string, any> {
  if (!item?.customFieldsJson) return {};
  try {
    return JSON.parse(item.customFieldsJson) || {};
  } catch {
    return {};
  }
}

export default function ProductDocsStudio({
  project,
  workItems,
  staffOptions = [],
  actorPermissions,
  onPatchWorkItem,
  onSelectWorkItem,
  onRefresh,
}: ProductDocsStudioProps) {
  const can = (category: string, action: string) =>
    !actorPermissions || hasProjectAction(actorPermissions, category, action);
  const canManageCharter = can('projects', 'manage_charter_raci');
  const canManageDocs = can('product_docs', 'manage_product_docs');
  const canGenBacklog = can('product_docs', 'generate_backlog_prd');
  const canEditIssues = can('issues', 'create_edit_issue');
  const [subTab, setSubTab] = useState<'charter' | 'discovery' | 'docs' | 'rice'>('charter');

  const documents: any[] = useMemo(() => project.documents || [], [project.documents]);
  const members: any[] = useMemo(() => project.members || [], [project.members]);

  // Charter state
  const [charterForm, setCharterForm] = useState({
    description: project.description || '',
    objectives: project.objectives || '',
    deliverablesSummary: project.deliverablesSummary || '',
    sponsorId: project.sponsorId || '',
    managerId: project.managerId || '',
    teamLeadId: project.teamLeadId || '',
    baselineStartDate: project.baselineStartDate || project.startDate || '',
    baselineTargetDate: project.baselineTargetDate || project.targetDate || '',
    approvedBudgetNgn: String(project.approvedBudgetNgn || project.proposedBudgetNgn || 0),
  });
  const [savingCharter, setSavingCharter] = useState(false);

  // RACI member addition
  const [raciForm, setRaciForm] = useState({
    employeeId: '',
    projectRole: 'DEVELOPER',
    raciRole: 'R',
    allocationPercent: 100,
    targetCompletionDate: project.targetDate || '',
  });

  // Discovery / Brainstorming Sticky Canvas stored in a DISCOVERY document or local + persisted
  const discoveryDoc = useMemo(
    () => documents.find((d) => d.category === 'DISCOVERY_CANVAS'),
    [documents]
  );
  const discoveryItems: Array<{
    id: string;
    type: 'IDEA' | 'PAIN_POINT' | 'PERSONA' | 'OPPORTUNITY' | 'HYPOTHESIS';
    title: string;
    detail: string;
    votes: number;
    horizon: 'NOW' | 'NEXT' | 'LATER';
  }> = useMemo(() => {
    if (!discoveryDoc?.contentMarkdown) return [];
    try {
      const parsed = JSON.parse(discoveryDoc.contentMarkdown);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [discoveryDoc]);

  const [newSticky, setNewSticky] = useState({
    type: 'IDEA' as 'IDEA' | 'PAIN_POINT' | 'PERSONA' | 'OPPORTUNITY' | 'HYPOTHESIS',
    title: '',
    detail: '',
    horizon: 'NOW' as 'NOW' | 'NEXT' | 'LATER',
  });
  const [savingDiscovery, setSavingDiscovery] = useState(false);

  // Docs Studio state
  const visibleDocs = useMemo(
    () => documents.filter((d) => d.category !== 'DISCOVERY_CANVAS'),
    [documents]
  );
  const [selectedDocId, setSelectedDocId] = useState<string | null>(visibleDocs[0]?.id || null);
  const activeDoc = useMemo(
    () => visibleDocs.find((d) => d.id === selectedDocId) || visibleDocs[0] || null,
    [visibleDocs, selectedDocId]
  );

  const [showNewDoc, setShowNewDoc] = useState(false);
  const [docForm, setDocForm] = useState({
    title: '',
    category: 'PRD_14',
    fileUrl: '',
    contentMarkdown: DOC_TEMPLATES.PRD_14.markdown,
  });
  const [editContent, setEditContent] = useState<string>('');
  const [editTitle, setEditTitle] = useState<string>('');
  const [editUrl, setEditUrl] = useState<string>('');
  const [isEditingDoc, setIsEditingDoc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleSaveCharter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageCharter) return;
    setSavingCharter(true);
    try {
      await postProjectAction({
        action: 'UPDATE_PROJECT_CHARTER',
        projectId: project.id,
        ...charterForm,
        approvedBudgetNgn: Number(charterForm.approvedBudgetNgn || 0),
      });
      await onRefresh();
      notify('Project Charter, Business Case & Baselines saved.');
    } finally {
      setSavingCharter(false);
    }
  };

  const handleAddRaciMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!raciForm.employeeId) return;
    setBusy(true);
    try {
      await postProjectAction({
        action: 'UPSERT_PROJECT_MEMBER_RACI',
        projectId: project.id,
        ...raciForm,
      });
      setRaciForm({ ...raciForm, employeeId: '' });
      await onRefresh();
      notify('Stakeholder RACI role & allocation updated.');
    } finally {
      setBusy(false);
    }
  };

  const saveDiscoveryCanvas = async (nextItems: typeof discoveryItems) => {
    setSavingDiscovery(true);
    try {
      if (discoveryDoc) {
        await postProjectAction({
          action: 'UPDATE_DOCUMENT',
          docId: discoveryDoc.id,
          contentMarkdown: JSON.stringify(nextItems),
        });
      } else {
        await postProjectAction({
          action: 'CREATE_DOCUMENT',
          projectId: project.id,
          title: 'Product Discovery & Brainstorming Canvas',
          category: 'DISCOVERY_CANVAS',
          contentMarkdown: JSON.stringify(nextItems),
          approvalStatus: 'APPROVED',
        });
      }
      await onRefresh();
    } finally {
      setSavingDiscovery(false);
    }
  };

  const handleAddSticky = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSticky.title.trim()) return;
    const item = {
      id: `disc-${Date.now()}`,
      type: newSticky.type,
      title: newSticky.title.trim(),
      detail: newSticky.detail.trim(),
      votes: 1,
      horizon: newSticky.horizon,
    };
    await saveDiscoveryCanvas([item, ...discoveryItems]);
    setNewSticky({ type: 'IDEA', title: '', detail: '', horizon: 'NOW' });
    notify('Added card to Product Discovery Canvas.');
  };

  const handlePromoteStickyToFeature = async (sticky: (typeof discoveryItems)[number]) => {
    setBusy(true);
    try {
      await postProjectAction({
        action: 'GENERATE_BACKLOG_FROM_PRD',
        projectId: project.id,
        itemType: 'FEATURE',
        lines: [`[${sticky.horizon}] ${sticky.title} — ${sticky.detail}`],
      });
      await onRefresh();
      notify(`Promoted "${sticky.title}" into Backlog as a Feature.`);
    } finally {
      setBusy(false);
    }
  };

  const startEditingDoc = (doc: any) => {
    setSelectedDocId(doc.id);
    setEditTitle(doc.title || '');
    setEditContent(doc.contentMarkdown || '');
    setEditUrl(doc.fileUrl || '');
    setIsEditingDoc(true);
  };

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docForm.title.trim()) return;
    setBusy(true);
    try {
      const res = await postProjectAction({
        action: 'CREATE_DOCUMENT',
        projectId: project.id,
        title: docForm.title.trim(),
        category: docForm.category,
        fileUrl: docForm.fileUrl.trim() || null,
        contentMarkdown: docForm.contentMarkdown,
      });
      setShowNewDoc(false);
      setDocForm({
        title: '',
        category: 'PRD_14',
        fileUrl: '',
        contentMarkdown: DOC_TEMPLATES.PRD_14.markdown,
      });
      await onRefresh();
      if (res?.document?.id) setSelectedDocId(res.document.id);
      notify('Specification document created.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDoc = async (bumpVersion = false, approvalStatus?: string) => {
    if (!activeDoc) return;
    setBusy(true);
    try {
      await postProjectAction({
        action: 'UPDATE_DOCUMENT',
        docId: activeDoc.id,
        title: isEditingDoc ? editTitle : activeDoc.title,
        contentMarkdown: isEditingDoc ? editContent : activeDoc.contentMarkdown,
        fileUrl: isEditingDoc ? editUrl : activeDoc.fileUrl,
        approvalStatus: approvalStatus || activeDoc.approvalStatus,
        bumpVersion,
      });
      setIsEditingDoc(false);
      await onRefresh();
      notify(bumpVersion ? `Saved as immutable v${(activeDoc.version || 1) + 1}` : 'Specification updated.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateStoriesFromPrd = async () => {
    if (!activeDoc?.contentMarkdown) return;
    const rawLines = String(activeDoc.contentMarkdown)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^[-*•]\s+/.test(l) && l.length > 8);
    if (rawLines.length === 0) {
      notify('Add bullet points (- Requirement) in the document to generate backlog stories.');
      return;
    }
    setBusy(true);
    try {
      const res = await postProjectAction({
        action: 'GENERATE_BACKLOG_FROM_PRD',
        projectId: project.id,
        itemType: 'STORY',
        lines: rawLines,
      });
      await onRefresh();
      notify(`Generated ${res.count || rawLines.length} backlog stories directly from "${activeDoc.title}"!`);
    } finally {
      setBusy(false);
    }
  };

  // RICE Prioritization computation
  const riceRows = useMemo(() => {
    return workItems
      .map((w) => {
        const cf = parseCustomJson(w);
        const reach = Number(cf.riceReach ?? (w.priority === 'URGENT' ? 1000 : w.priority === 'HIGH' ? 600 : 300));
        const impact = Number(cf.riceImpact ?? (w.priority === 'URGENT' ? 3 : w.priority === 'HIGH' ? 2 : 1));
        const confidence = Number(cf.riceConfidence ?? 80);
        const effort = Math.max(0.5, Number(cf.riceEffort ?? (w.storyPoints || 3)));
        const moscow = String(cf.moscow || (w.priority === 'URGENT' || w.priority === 'HIGH' ? 'MUST_HAVE' : 'SHOULD_HAVE'));
        const score = Math.round((reach * impact * (confidence / 100)) / effort);
        return { item: w, cf, reach, impact, confidence, effort, moscow, score };
      })
      .sort((a, b) => b.score - a.score);
  }, [workItems]);

  const updateRiceField = async (item: any, field: string, value: number | string) => {
    const cf = parseCustomJson(item);
    const nextCf = { ...cf, [field]: value };
    await onPatchWorkItem(item.id, { customFieldsJson: JSON.stringify(nextCf) });
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between shadow-2xs">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="text-emerald-600 hover:text-emerald-900">
            ✕
          </button>
        </div>
      )}

      {/* Stage 1 Sub-Navigation Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-indigo-700">
              <Sparkles className="h-3 w-3" /> Stage 1 · Charter, Product Discovery &amp; Engineering Specs
            </span>
            <span className="text-[11px] font-semibold text-slate-500">
              {visibleDocs.length} Specs · {discoveryItems.length} Discovery Cards · {members.length} RACI Stakeholders
            </span>
          </div>
          <h3 className="text-sm font-black text-slate-900 mt-0.5">
            Project Charter, Stakeholder RACI, Product Discovery Canvas, 14-Section PRDs &amp; RICE Matrix
          </h3>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setSubTab('charter')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'charter' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Compass className="h-3.5 w-3.5 text-orange-600" /> Charter &amp; RACI ({members.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('discovery')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'discovery' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Lightbulb className="h-3.5 w-3.5 text-amber-500" /> Discovery &amp; Personas ({discoveryItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('docs')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'docs' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 text-indigo-600" /> 14-Section PRDs &amp; RFCs ({visibleDocs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rice')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'rice' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calculator className="h-3.5 w-3.5 text-emerald-600" /> RICE &amp; MoSCoW ({workItems.length})
          </button>
        </div>
      </div>

      {/* 1. PROJECT CHARTER, BUSINESS CASE & STAKEHOLDER RACI MATRIX */}
      {subTab === 'charter' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <form
            onSubmit={handleSaveCharter}
            className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                  PMI / PRINCE2 Project Initiation Dossier
                </span>
                <h4 className="text-base font-black text-slate-900">Project Charter, Scope &amp; Schedule Baseline</h4>
              </div>
              {canManageCharter && (
              <button
                type="submit"
                disabled={savingCharter}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" /> {savingCharter ? 'Saving...' : 'Save Charter'}
              </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Executive Sponsor (Accountable)
                </label>
                <select
                  value={charterForm.sponsorId}
                  onChange={(e) => setCharterForm({ ...charterForm, sponsorId: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="">Select Executive Sponsor...</option>
                  {staffOptions.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.legalName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Project / Product Manager
                </label>
                <select
                  value={charterForm.managerId}
                  onChange={(e) => setCharterForm({ ...charterForm, managerId: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="">Select Project Manager...</option>
                  {staffOptions.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.legalName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Engineering / Delivery Lead
                </label>
                <select
                  value={charterForm.teamLeadId}
                  onChange={(e) => setCharterForm({ ...charterForm, teamLeadId: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="">Select Technical Lead...</option>
                  {staffOptions.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.legalName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Baseline Start Date
                </label>
                <input
                  type="date"
                  value={charterForm.baselineStartDate}
                  onChange={(e) => setCharterForm({ ...charterForm, baselineStartDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Baseline Finish Date
                </label>
                <input
                  type="date"
                  value={charterForm.baselineTargetDate}
                  onChange={(e) => setCharterForm({ ...charterForm, baselineTargetDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Approved Budget Baseline (₦)
                </label>
                <input
                  type="number"
                  value={charterForm.approvedBudgetNgn}
                  onChange={(e) => setCharterForm({ ...charterForm, approvedBudgetNgn: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Business Case, Problem Statement &amp; Value Proposition
              </label>
              <textarea
                rows={3}
                value={charterForm.description}
                onChange={(e) => setCharterForm({ ...charterForm, description: e.target.value })}
                placeholder="Why is BEMS investing in this project? What problem does it solve and what is the expected ROI?"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Strategic Objectives &amp; Success Criteria (OKRs)
                </label>
                <textarea
                  rows={4}
                  value={charterForm.objectives}
                  onChange={(e) => setCharterForm({ ...charterForm, objectives: e.target.value })}
                  placeholder="- Achieve 100% automated reconciliation&#10;- Reduce processing turnaround from 3 days to 15 mins"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Key Contracted Deliverables &amp; Scope Boundaries
                </label>
                <textarea
                  rows={4}
                  value={charterForm.deliverablesSummary}
                  onChange={(e) => setCharterForm({ ...charterForm, deliverablesSummary: e.target.value })}
                  placeholder="- Web & Mobile Portals deployed&#10;- Monnify & Webhook integration live&#10;- UAT & Security Sign-Off"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800"
                />
              </div>
            </div>
          </form>

          {/* Right: Stakeholder Register & RACI Governance Matrix */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
                Governance &amp; Role Clarity
              </span>
              <h4 className="text-base font-black text-slate-900">Stakeholder Register &amp; RACI Matrix</h4>
              <p className="text-xs text-slate-500">
                Assign who is <strong>Responsible (R)</strong>, <strong>Accountable (A)</strong>,{' '}
                <strong>Consulted (C)</strong>, and <strong>Informed (I)</strong>.
              </p>
            </div>

            {canManageCharter && (
            <form onSubmit={handleAddRaciMember} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  required
                  value={raciForm.employeeId}
                  onChange={(e) => setRaciForm({ ...raciForm, employeeId: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                >
                  <option value="">+ Select Staff / Stakeholder...</option>
                  {staffOptions.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.legalName} ({s.jobTitle || s.role})
                    </option>
                  ))}
                </select>
                <select
                  value={raciForm.projectRole}
                  onChange={(e) => setRaciForm({ ...raciForm, projectRole: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                >
                  <option value="PROJECT_SPONSOR">Executive Sponsor</option>
                  <option value="PROJECT_MANAGER">Project Manager</option>
                  <option value="PRODUCT_OWNER">Product Owner / PM</option>
                  <option value="TEAM_LEAD">Technical / Team Lead</option>
                  <option value="DEVELOPER">Software Engineer</option>
                  <option value="DESIGNER">Product Designer (UI/UX)</option>
                  <option value="QA_ENGINEER">QA / Test Engineer</option>
                  <option value="OPERATIONS_OFFICER">Operations Officer</option>
                  <option value="APPROVER">Gate Approver</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                  {(['R', 'A', 'C', 'I'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setRaciForm({ ...raciForm, raciRole: code })}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-black transition ${
                        raciForm.raciRole === code ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">Allocation:</span>
                  <input
                    type="number"
                    min={5}
                    max={100}
                    value={raciForm.allocationPercent}
                    onChange={(e) => setRaciForm({ ...raciForm, allocationPercent: Number(e.target.value || 100) })}
                    className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center text-xs font-bold"
                  />
                  <span className="text-xs font-bold text-slate-600">%</span>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Assign RACI
                </button>
              </div>
            </form>
            )}

            <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
              {members.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                  No stakeholders assigned to the RACI matrix yet. Select a staff member above.
                </div>
              ) : (
                members.map((m: any) => {
                  const raci = RACI_BADGES[m.raciRole || 'R'] || RACI_BADGES.R;
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-slate-900">
                            {m.employee?.legalName || 'Team Member'}
                          </span>
                          <span className={`rounded-md border px-2 py-0.5 text-[10px] font-black ${raci.cls}`}>
                            {raci.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {String(m.projectRole || 'MEMBER').replace(/_/g, ' ')} ·{' '}
                          <strong className="text-slate-700">{m.allocationPercent || 100}% allocation</strong>
                        </div>
                      </div>
                      {canManageCharter && (
                      <div className="flex items-center gap-1">
                        {(['R', 'A', 'C', 'I'] as const).map((code) => (
                          <button
                            key={code}
                            type="button"
                            onClick={async () => {
                              await postProjectAction({
                                action: 'UPSERT_PROJECT_MEMBER_RACI',
                                projectId: project.id,
                                employeeId: m.employeeId,
                                raciRole: code,
                              });
                              await onRefresh();
                            }}
                            className={`h-6 w-6 rounded text-[10px] font-black transition ${
                              (m.raciRole || 'R') === code
                                ? 'bg-orange-600 text-white'
                                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {code}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={async () => {
                            await postProjectAction({ action: 'REMOVE_PROJECT_MEMBER', memberId: m.id });
                            await onRefresh();
                          }}
                          className="ml-1 text-slate-400 hover:text-rose-600 p-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. PRODUCT DISCOVERY, USER PERSONAS & BRAINSTORMING CANVAS */}
      {subTab === 'discovery' && (
        <div className="space-y-4">
          {canManageDocs && (
          <form
            onSubmit={handleAddSticky}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs grid grid-cols-1 gap-3 md:grid-cols-12 items-end"
          >
            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Discovery Type</label>
              <select
                value={newSticky.type}
                onChange={(e) => setNewSticky({ ...newSticky, type: e.target.value as any })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold"
              >
                <option value="IDEA">💡 Product Idea</option>
                <option value="PAIN_POINT">🔥 User Pain Point</option>
                <option value="PERSONA">👤 Target Persona</option>
                <option value="OPPORTUNITY">🎯 Market Opportunity</option>
                <option value="HYPOTHESIS">🧪 Experiment Hypothesis</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Headline / Persona / Idea</label>
              <input
                required
                value={newSticky.title}
                onChange={(e) => setNewSticky({ ...newSticky, title: e.target.value })}
                placeholder="e.g. Offline Kiosk Biometric Queue..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Evidence, Jobs-to-be-Done or Success Metric
              </label>
              <input
                value={newSticky.detail}
                onChange={(e) => setNewSticky({ ...newSticky, detail: e.target.value })}
                placeholder="Why does this matter? What evidence supports it?"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              />
            </div>
            <div className="md:col-span-1">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Horizon</label>
              <select
                value={newSticky.horizon}
                onChange={(e) => setNewSticky({ ...newSticky, horizon: e.target.value as any })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-bold"
              >
                <option value="NOW">NOW</option>
                <option value="NEXT">NEXT</option>
                <option value="LATER">LATER</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={savingDiscovery}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add to Canvas
              </button>
            </div>
          </form>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {(['NOW', 'NEXT', 'LATER'] as const).map((horizon) => {
              const cards = discoveryItems.filter((c) => c.horizon === horizon);
              return (
                <div key={horizon} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <span className="text-xs font-black text-slate-900">
                      {horizon === 'NOW'
                        ? '🔥 NOW · Validated for Immediate Build'
                        : horizon === 'NEXT'
                        ? '🚀 NEXT · Discovery & Prototype Validation'
                        : '🔭 LATER · Long-Term Strategic Bet'}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-700">
                      {cards.length}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {cards.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                        Drop discovery ideas, personas, or hypotheses into {horizon}.
                      </div>
                    ) : (
                      cards.map((card) => (
                        <div
                          key={card.id}
                          className="rounded-xl border border-slate-200 bg-amber-50/40 p-3.5 space-y-2 hover:border-orange-300 transition"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                              {card.type.replace('_', ' ')}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {canManageDocs ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      saveDiscoveryCanvas(
                                        discoveryItems.map((c) => (c.id === card.id ? { ...c, votes: c.votes + 1 } : c))
                                      )
                                    }
                                    className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-black text-orange-600 hover:bg-orange-50"
                                  >
                                    ▲ {card.votes}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => saveDiscoveryCanvas(discoveryItems.filter((c) => c.id !== card.id))}
                                    className="text-slate-400 hover:text-rose-600"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              ) : (
                                <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-500">
                                  ▲ {card.votes}
                                </span>
                              )}
                            </div>
                          </div>
                          <h5 className="text-xs font-black text-slate-900">{card.title}</h5>
                          {card.detail && <p className="text-[11px] text-slate-600 leading-relaxed">{card.detail}</p>}
                          <div className="pt-1 flex items-center justify-between border-t border-slate-200/60">
                            <span className="text-[10px] font-semibold text-slate-400">Validated Discovery</span>
                            {canGenBacklog && (
                            <button
                              type="button"
                              onClick={() => handlePromoteStickyToFeature(card)}
                              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-indigo-600 hover:text-indigo-800"
                            >
                              <Wand2 className="h-3 w-3" /> Promote to Backlog →
                            </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. 14-SECTION PRD, ARCHITECTURE RFC & RUNBOOK STUDIO */}
      {subTab === 'docs' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                Project Specs &amp; Runbooks
              </span>
              {canManageDocs && (
              <button
                type="button"
                onClick={() => setShowNewDoc(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-orange-700"
              >
                <Plus className="h-3.5 w-3.5" /> New Spec / PRD
              </button>
              )}
            </div>

            {canManageDocs && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {Object.entries(DOC_TEMPLATES).map(([key, tpl]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setDocForm({
                      title: `${project.title} — ${tpl.label}`,
                      category: key,
                      fileUrl: '',
                      contentMarkdown: tpl.markdown,
                    });
                    setShowNewDoc(true);
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-700 hover:border-orange-300 hover:bg-orange-50/50 transition"
                >
                  + {tpl.label}
                </button>
              ))}
            </div>
            )}

            <div className="space-y-2 pt-2 max-h-[520px] overflow-y-auto">
              {visibleDocs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                  No PRDs, Architecture RFCs, or Runbooks yet. Click any template pill above to generate a 14-section specification.
                </div>
              ) : (
                visibleDocs.map((doc) => {
                  const tpl = DOC_TEMPLATES[doc.category] || DOC_TEMPLATES.PRD_14;
                  const active = activeDoc?.id === doc.id;
                  return (
                    <div
                      key={doc.id}
                      onClick={() => {
                        setSelectedDocId(doc.id);
                        setIsEditingDoc(false);
                      }}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        active
                          ? 'border-orange-500 bg-orange-50/40 shadow-2xs'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${tpl.badge}`}>
                          {tpl.label}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            doc.approvalStatus === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : doc.approvalStatus === 'IN_REVIEW'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          v{doc.version || 1} · {doc.approvalStatus || 'DRAFT'}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-slate-900 mt-1.5 line-clamp-1">{doc.title}</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                        {String(doc.contentMarkdown || '').replace(/[#*-]/g, '').slice(0, 120)}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            {!activeDoc ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <FileText className="h-10 w-10 text-slate-300 mb-2" />
                <h4 className="text-sm font-black text-slate-800">Select or Create a 14-Section Product Spec</h4>
                <p className="text-xs text-slate-500 max-w-md mt-1">
                  Write structured PRDs, Architecture RFCs, API Contracts, and Production Cutover Runbooks—then convert bulleted requirements into backlog stories in 1 click.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${
                          (DOC_TEMPLATES[activeDoc.category] || DOC_TEMPLATES.PRD_14).badge
                        }`}
                      >
                        {(DOC_TEMPLATES[activeDoc.category] || DOC_TEMPLATES.PRD_14).label}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        Immutable Version v{activeDoc.version || 1}
                      </span>
                      {canManageDocs ? (
                        <select
                          value={activeDoc.approvalStatus || 'DRAFT'}
                          onChange={(e) => handleSaveDoc(false, e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800"
                        >
                          <option value="DRAFT">Status: DRAFT</option>
                          <option value="IN_REVIEW">Status: IN_REVIEW</option>
                          <option value="APPROVED">Status: APPROVED ✓</option>
                        </select>
                      ) : (
                        <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700">
                          Status: {activeDoc.approvalStatus || 'DRAFT'}
                        </span>
                      )}
                    </div>
                    {isEditingDoc ? (
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-black text-slate-900"
                      />
                    ) : (
                      <h3 className="text-base font-black text-slate-900">{activeDoc.title}</h3>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canGenBacklog && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleGenerateStoriesFromPrd}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 shadow-2xs"
                    >
                      <Wand2 className="h-3.5 w-3.5" /> ⚡ Convert PRD Bullets to Backlog Stories
                    </button>
                    )}
                    {canManageDocs && (!isEditingDoc ? (
                      <button
                        type="button"
                        onClick={() => startEditingDoc(activeDoc)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        Edit Spec
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSaveDoc(false)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSaveDoc(true)}
                          className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
                        >
                          Publish v{(activeDoc.version || 1) + 1}
                        </button>
                      </>
                    ))}
                  </div>
                </div>

                {(activeDoc.fileUrl || isEditingDoc) && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                    {isEditingDoc ? (
                      <input
                        value={editUrl}
                        onChange={(e) => setEditUrl(e.target.value)}
                        placeholder="External Figma Prototype / Swagger / Google Doc / Confluence URL..."
                        className="w-full bg-transparent text-xs text-slate-800 outline-none"
                      />
                    ) : (
                      <>
                        <span className="text-xs font-semibold text-slate-600 truncate">
                          Linked Design / Spec Artifact: <strong>{activeDoc.fileUrl}</strong>
                        </span>
                        <a
                          href={activeDoc.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:underline shrink-0"
                        >
                          Open External Link <ExternalLink className="h-3 w-3" />
                        </a>
                      </>
                    )}
                  </div>
                )}

                {isEditingDoc ? (
                  <textarea
                    rows={20}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800 leading-relaxed focus:border-orange-500 focus:bg-white outline-none"
                  />
                ) : (
                  <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4 whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed max-h-[540px] overflow-y-auto">
                    {activeDoc.contentMarkdown || 'No content yet. Click "Edit Spec" to write specification.'}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. RICE & MoSCoW PRODUCT PRIORITIZATION MATRIX */}
      {subTab === 'rice' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black text-slate-900">
                RICE &amp; MoSCoW Product Feature Prioritization Engine
              </h4>
              <p className="text-xs text-slate-500">
                Score every Epic, Feature, and Story by <strong>Reach × Impact × Confidence ÷ Effort</strong> and classify by <strong>MoSCoW</strong> (Must, Should, Could, Won&apos;t).
              </p>
            </div>
            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-[11px] font-extrabold text-indigo-700">
              Formula: (Reach × Impact × Confidence%) ÷ Effort
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 bg-slate-50">
                  <th className="py-2.5 px-3">Rank</th>
                  <th className="py-2.5 px-3">Feature / Work Item</th>
                  <th className="py-2.5 px-3">MoSCoW</th>
                  <th className="py-2.5 px-3">Reach (Users/mo)</th>
                  <th className="py-2.5 px-3">Impact (0.5–3x)</th>
                  <th className="py-2.5 px-3">Confidence (%)</th>
                  <th className="py-2.5 px-3">Effort (Pts)</th>
                  <th className="py-2.5 px-3 text-right">RICE Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {riceRows.map((row, idx) => (
                  <tr key={row.item.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 font-black text-slate-500">#{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => onSelectWorkItem(row.item)}
                        className="font-bold text-slate-900 hover:text-orange-600 text-left"
                      >
                        <span className="text-orange-600 font-mono mr-1.5">{row.item.itemKey}</span>
                        {row.item.title}
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        disabled={!canEditIssues}
                        value={row.moscow}
                        onChange={(e) => updateRiceField(row.item, 'moscow', e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold disabled:opacity-60"
                      >
                        <option value="MUST_HAVE">MUST HAVE</option>
                        <option value="SHOULD_HAVE">SHOULD HAVE</option>
                        <option value="COULD_HAVE">COULD HAVE</option>
                        <option value="WONT_HAVE">WON&apos;T HAVE</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        disabled={!canEditIssues}
                        defaultValue={row.reach}
                        onBlur={(e) => updateRiceField(row.item, 'riceReach', Number(e.target.value || 100))}
                        className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        disabled={!canEditIssues}
                        defaultValue={String(row.impact)}
                        onChange={(e) => updateRiceField(row.item, 'riceImpact', Number(e.target.value))}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold disabled:opacity-60"
                      >
                        <option value="3">3.0x (Massive)</option>
                        <option value="2">2.0x (High)</option>
                        <option value="1">1.0x (Medium)</option>
                        <option value="0.5">0.5x (Low)</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        disabled={!canEditIssues}
                        defaultValue={String(row.confidence)}
                        onChange={(e) => updateRiceField(row.item, 'riceConfidence', Number(e.target.value))}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold disabled:opacity-60"
                      >
                        <option value="100">100% (High)</option>
                        <option value="80">80% (Medium)</option>
                        <option value="50">50% (Low)</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        disabled={!canEditIssues}
                        step="0.5"
                        min="0.5"
                        defaultValue={row.effort}
                        onBlur={(e) => updateRiceField(row.item, 'riceEffort', Math.max(0.5, Number(e.target.value || 1)))}
                        className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="inline-flex items-center rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-xs font-black text-orange-700">
                        {row.score.toLocaleString()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Document Modal */}
      {showNewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateDoc}
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">Create Product / Engineering Specification</h3>
              <button type="button" onClick={() => setShowNewDoc(false)} className="text-slate-400 hover:text-slate-700">
                ✕
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Document Title</label>
                <input
                  required
                  value={docForm.title}
                  onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                  placeholder="e.g. SmartAIRS v2.0 14-Section PRD"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Template Type</label>
                <select
                  value={docForm.category}
                  onChange={(e) => {
                    const cat = e.target.value;
                    setDocForm({
                      ...docForm,
                      category: cat,
                      contentMarkdown: (DOC_TEMPLATES[cat] || DOC_TEMPLATES.PRD_14).markdown,
                    });
                  }}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  {Object.entries(DOC_TEMPLATES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                External Figma / Swagger / Google Doc Link (Optional)
              </label>
              <input
                value={docForm.fileUrl}
                onChange={(e) => setDocForm({ ...docForm, fileUrl: e.target.value })}
                placeholder="https://www.figma.com/file/..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Specification Markdown (Bullet points can be converted to Backlog Stories in 1 click)
              </label>
              <textarea
                rows={12}
                value={docForm.contentMarkdown}
                onChange={(e) => setDocForm({ ...docForm, contentMarkdown: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewDoc(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                Create Specification
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
