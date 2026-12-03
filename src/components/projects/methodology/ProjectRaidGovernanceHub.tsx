'use client';

import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  GitPullRequest,
  Scale,
  Activity,
  Plus,
  CheckCircle2,
  GitBranch,
  FileWarning,
} from 'lucide-react';
import { postProjectAction } from './types';
import { hasProjectAction, type ProjectActorLike } from '@/lib/projects/project-permissions';

interface ProjectRaidGovernanceHubProps {
  project: any;
  workItems: any[];
  depEdges: any[];
  staffOptions: any[];
  actorPermissions?: ProjectActorLike | null;
  onRefresh: () => Promise<void>;
}

const PROB_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const IMPACT_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export default function ProjectRaidGovernanceHub({
  project,
  workItems,
  depEdges,
  staffOptions,
  actorPermissions,
  onRefresh,
}: ProjectRaidGovernanceHubProps) {
  const can = (category: string, action: string) =>
    !actorPermissions || hasProjectAction(actorPermissions, category, action);
  const canManageRisks = can('raid_governance', 'manage_risks_loops');
  const canCreateCr = can('raid_governance', 'create_change_request');
  const canDecideCr = can('raid_governance', 'decide_change_request');
  const canLogDecisions = can('product_docs', 'log_decisions');
  const canPublishStatus = can('raid_governance', 'publish_status_update');
  const [subTab, setSubTab] = useState<'raid' | 'changes' | 'decisions' | 'status'>('raid');
  const [busy, setBusy] = useState(false);

  const risks: any[] = useMemo(() => project.risks || [], [project.risks]);
  const changeRequests: any[] = useMemo(() => project.changeRequests || [], [project.changeRequests]);
  const decisions: any[] = useMemo(() => project.decisions || [], [project.decisions]);
  const statusUpdates: any[] = useMemo(() => project.statusUpdates || [], [project.statusUpdates]);

  // RAID creation state
  const [riskForm, setRiskForm] = useState({
    recordType: 'RISK',
    title: '',
    category: 'TECHNICAL',
    probability: 'MEDIUM',
    impact: 'HIGH',
    severity: 'HIGH',
    ownerId: '',
    mitigationPlan: '',
    contingencyPlan: '',
  });

  // Change Request state
  const [crForm, setCrForm] = useState({
    title: '',
    existingScope: '',
    proposedChange: '',
    reason: '',
    budgetImpactNgn: '0',
    timelineImpactDays: '0',
    riskImpact: 'MEDIUM',
  });

  // ADR Decision state
  const [adrForm, setAdrForm] = useState({
    title: '',
    decision: '',
    reason: '',
    alternatives: '',
    impactSummary: '',
  });

  // Weekly Executive Status Report state
  const [statusForm, setStatusForm] = useState({
    healthStatus: project.healthStatus || 'ON_TRACK',
    summary: '',
  });

  const handleCreateRaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!riskForm.title.trim()) return;
    setBusy(true);
    try {
      await postProjectAction({
        action: 'CREATE_RISK',
        projectId: project.id,
        ...riskForm,
      });
      setRiskForm({
        ...riskForm,
        title: '',
        mitigationPlan: '',
        contingencyPlan: '',
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crForm.title.trim() || !crForm.proposedChange.trim()) return;
    setBusy(true);
    try {
      await postProjectAction({
        action: 'CREATE_CHANGE_REQUEST',
        projectId: project.id,
        ...crForm,
      });
      setCrForm({
        title: '',
        existingScope: '',
        proposedChange: '',
        reason: '',
        budgetImpactNgn: '0',
        timelineImpactDays: '0',
        riskImpact: 'MEDIUM',
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAdr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adrForm.title.trim() || !adrForm.decision.trim()) return;
    setBusy(true);
    try {
      await postProjectAction({
        action: 'CREATE_DECISION',
        projectId: project.id,
        ...adrForm,
      });
      setAdrForm({ title: '', decision: '', reason: '', alternatives: '', impactSummary: '' });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateStatusReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusForm.summary.trim()) return;
    setBusy(true);
    try {
      await postProjectAction({
        action: 'CREATE_STATUS_UPDATE',
        projectId: project.id,
        healthStatus: statusForm.healthStatus,
        summary: statusForm.summary.trim(),
      });
      setStatusForm({ ...statusForm, summary: '' });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Stage 4 Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-rose-700">
            <ShieldAlert className="h-3 w-3" /> Stage 4 · PMO RAID Governance, Change Control &amp; Status Reporting
          </span>
          <h3 className="text-sm font-black text-slate-900 mt-0.5">
            RAID Register &amp; Risk Heatmap, Change Control Board (CRs), ADR Decision Log &amp; Executive Status Updates
          </h3>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setSubTab('raid')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'raid' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5 text-rose-600" /> RAID &amp; Risk Heatmap ({risks.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('changes')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'changes' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitPullRequest className="h-3.5 w-3.5 text-orange-600" /> Change Control ({changeRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('decisions')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'decisions' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Scale className="h-3.5 w-3.5 text-indigo-600" /> ADR Decisions ({decisions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('status')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'status' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Activity className="h-3.5 w-3.5 text-emerald-600" /> Executive Status Reports ({statusUpdates.length})
          </button>
        </div>
      </div>

      {/* 1. RAID LOG & 4x4 PROBABILITY × IMPACT RISK HEATMAP */}
      {subTab === 'raid' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Probability × Impact Risk Matrix */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-rose-600">
                ISO 31000 / PMI Risk Matrix
              </span>
              <h4 className="text-sm font-black text-slate-900">Probability × Impact Risk Heatmap</h4>
              <p className="text-xs text-slate-500">
                Visual distribution of open project Risks, Assumptions, Issues, and Blockers.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="grid grid-cols-5 gap-1.5 text-[10px] font-extrabold uppercase text-slate-400 text-center">
                <div className="text-left">Prob \ Impact</div>
                {IMPACT_LEVELS.map((imp) => (
                  <div key={imp}>{imp}</div>
                ))}
              </div>
              {[...PROB_LEVELS].reverse().map((prob, pIdx) => (
                <div key={prob} className="grid grid-cols-5 gap-1.5 items-center">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">{prob}</div>
                  {IMPACT_LEVELS.map((imp, iIdx) => {
                    const cellRisks = risks.filter(
                      (r) =>
                        String(r.probability || 'MEDIUM').toUpperCase() === prob &&
                        String(r.impact || 'HIGH').toUpperCase() === imp &&
                        r.status !== 'CLOSED'
                    );
                    const score = (4 - pIdx) * (iIdx + 1);
                    const cellColor =
                      score >= 9
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : score >= 4
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800';
                    return (
                      <div
                        key={`${prob}-${imp}`}
                        className={`h-14 rounded-xl border flex flex-col items-center justify-center ${cellColor}`}
                      >
                        <span className="text-sm font-black">{cellRisks.length}</span>
                        <span className="text-[9px] font-bold opacity-75">items</span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Log New RAID Item Form */}
            {canManageRisks && (
            <form onSubmit={handleCreateRaid} className="border-t border-slate-100 pt-4 space-y-2.5">
              <h5 className="text-xs font-black text-slate-900">+ Log RAID Entry (Risk / Assumption / Issue / Blocker)</h5>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={riskForm.recordType}
                  onChange={(e) => setRiskForm({ ...riskForm, recordType: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold"
                >
                  <option value="RISK">⚠️ RISK</option>
                  <option value="ASSUMPTION">📌 ASSUMPTION</option>
                  <option value="ISSUE">🔥 ACTIVE ISSUE</option>
                  <option value="BLOCKER">🛑 DELIVERY BLOCKER</option>
                </select>
                <select
                  value={riskForm.category}
                  onChange={(e) => setRiskForm({ ...riskForm, category: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
                >
                  <option value="TECHNICAL">Technical / Architecture</option>
                  <option value="SCHEDULE">Schedule / Timeline</option>
                  <option value="FINANCIAL">Budget / Financial</option>
                  <option value="VENDOR">Vendor / Third-Party</option>
                  <option value="SECURITY">Security / Compliance</option>
                  <option value="OPERATIONAL">Field Operations</option>
                </select>
              </div>
              <input
                required
                value={riskForm.title}
                onChange={(e) => setRiskForm({ ...riskForm, title: e.target.value })}
                placeholder="Describe risk, assumption, or issue..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold"
              />
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[9px] font-bold uppercase text-slate-400">Probability</label>
                  <select
                    value={riskForm.probability}
                    onChange={(e) => setRiskForm({ ...riskForm, probability: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold"
                  >
                    {PROB_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[9px] font-bold uppercase text-slate-400">Impact</label>
                  <select
                    value={riskForm.impact}
                    onChange={(e) => setRiskForm({ ...riskForm, impact: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold"
                  >
                    {IMPACT_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[9px] font-bold uppercase text-slate-400">Mitigation Owner</label>
                  <select
                    value={riskForm.ownerId}
                    onChange={(e) => setRiskForm({ ...riskForm, ownerId: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold"
                  >
                    <option value="">Current User</option>
                    {staffOptions.map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.legalName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <textarea
                rows={2}
                value={riskForm.mitigationPlan}
                onChange={(e) => setRiskForm({ ...riskForm, mitigationPlan: e.target.value })}
                placeholder="Mitigation & Contingency Plan..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                + Record in RAID Log
              </button>
            </form>
            )}
          </div>

          {/* Right: RAID Register Table */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">Active RAID Register ({risks.length})</h4>
                <p className="text-xs text-slate-500">
                  Track mitigation plans, owners, and resolution status across Risks, Assumptions, Issues &amp; Dependencies ({depEdges.length} task dependencies).
                </p>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
              {risks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
                  No risks, assumptions, or issues logged yet. Use the form on the left to populate the RAID log.
                </div>
              ) : (
                risks.map((r: any) => (
                  <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          {r.riskCode}
                        </span>
                        <span className="rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-extrabold text-rose-700">
                          {r.recordType || 'RISK'} · {r.category}
                        </span>
                        <span className="text-[11px] font-bold text-slate-600">
                          Prob: <strong>{r.probability}</strong> × Impact: <strong>{r.impact}</strong>
                        </span>
                      </div>
                      {canManageRisks ? (
                        <select
                          value={r.status || 'OPEN'}
                          onChange={async (e) => {
                            await postProjectAction({
                              action: 'UPDATE_RISK_STATUS',
                              riskId: r.id,
                              status: e.target.value,
                            });
                            await onRefresh();
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold"
                        >
                          <option value="OPEN">OPEN</option>
                          <option value="MITIGATING">MITIGATING</option>
                          <option value="RESOLVED">RESOLVED</option>
                          <option value="CLOSED">CLOSED</option>
                        </select>
                      ) : (
                        <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700">
                          {r.status || 'OPEN'}
                        </span>
                      )}
                    </div>
                    <h5 className="text-xs font-black text-slate-900">{r.title}</h5>
                    {r.mitigationPlan && (
                      <div className="rounded-lg bg-white border border-slate-200/80 p-2.5 text-[11px] text-slate-700">
                        <strong className="text-slate-900">Mitigation Plan:</strong> {r.mitigationPlan}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500 flex items-center justify-between">
                      <span>Owner: <strong>{r.owner?.legalName || 'Project Lead'}</strong></span>
                      <span>Logged {new Date(r.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. FORMAL CHANGE CONTROL BOARD (CR-001) */}
      {subTab === 'changes' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {canCreateCr && (
          <form
            onSubmit={handleCreateCr}
            className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3"
          >
            <h4 className="text-sm font-black text-slate-900">Submit Formal Change Request (CR)</h4>
            <p className="text-xs text-slate-500">
              Any change to baseline scope, budget, or delivery schedule goes through the Change Control Board.
            </p>
            <input
              required
              value={crForm.title}
              onChange={(e) => setCrForm({ ...crForm, title: e.target.value })}
              placeholder="Change Title (e.g. Add Biometric Offline Sync)"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
            <textarea
              rows={2}
              value={crForm.existingScope}
              onChange={(e) => setCrForm({ ...crForm, existingScope: e.target.value })}
              placeholder="Current Baseline Scope..."
              className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
            />
            <textarea
              required
              rows={3}
              value={crForm.proposedChange}
              onChange={(e) => setCrForm({ ...crForm, proposedChange: e.target.value })}
              placeholder="Proposed Scope / Technical Change..."
              className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Budget Impact (₦)</label>
                <input
                  type="number"
                  value={crForm.budgetImpactNgn}
                  onChange={(e) => setCrForm({ ...crForm, budgetImpactNgn: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Schedule Impact (+Days)</label>
                <input
                  type="number"
                  value={crForm.timelineImpactDays}
                  onChange={(e) => setCrForm({ ...crForm, timelineImpactDays: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
            >
              Submit Change Request
            </button>
          </form>
          )}

          <div className={`${canCreateCr ? 'lg:col-span-7' : 'lg:col-span-12'} rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3`}>
            <h4 className="text-sm font-black text-slate-900">Change Control Board Register ({changeRequests.length})</h4>
            {changeRequests.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
                No scope or budget change requests submitted yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {changeRequests.map((cr: any) => {
                  const budgetNgn = Number(cr.budgetImpactMinor || 0) / 100;
                  return (
                    <div key={cr.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                            {cr.changeCode}
                          </span>
                          <span className="text-xs font-black text-slate-900">{cr.title}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                              cr.status === 'APPROVED'
                                ? 'bg-emerald-50 text-emerald-700'
                                : cr.status === 'REJECTED'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {cr.status}
                          </span>
                          {cr.status === 'PENDING' && canDecideCr && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await postProjectAction({
                                    action: 'UPDATE_CHANGE_REQUEST_STATUS',
                                    id: cr.id,
                                    status: 'APPROVED',
                                  });
                                  await onRefresh();
                                }}
                                className="rounded-md bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await postProjectAction({
                                    action: 'UPDATE_CHANGE_REQUEST_STATUS',
                                    id: cr.id,
                                    status: 'REJECTED',
                                  });
                                  await onRefresh();
                                }}
                                className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[10px] font-bold text-rose-600 hover:bg-rose-50"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-700">{cr.proposedChange}</p>
                      <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-slate-500 pt-1">
                        <span>
                          Budget Delta: <strong className="text-slate-800">₦{budgetNgn.toLocaleString()}</strong>
                        </span>
                        <span>
                          Schedule Delta: <strong className="text-slate-800">+{cr.timelineImpactDays || 0} days</strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. ADR ARCHITECTURE & PRODUCT DECISION LOG */}
      {subTab === 'decisions' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {canLogDecisions && (
          <form
            onSubmit={handleCreateAdr}
            className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3"
          >
            <h4 className="text-sm font-black text-slate-900">Record Architecture / Product Decision (ADR)</h4>
            <input
              required
              value={adrForm.title}
              onChange={(e) => setAdrForm({ ...adrForm, title: e.target.value })}
              placeholder="ADR-001: Use Monnify Single Account Backing"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
            <textarea
              required
              rows={3}
              value={adrForm.decision}
              onChange={(e) => setAdrForm({ ...adrForm, decision: e.target.value })}
              placeholder="Final Decision Taken..."
              className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
            />
            <textarea
              rows={2}
              value={adrForm.reason}
              onChange={(e) => setAdrForm({ ...adrForm, reason: e.target.value })}
              placeholder="Context & Business/Technical Rationale..."
              className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
            />
            <textarea
              rows={2}
              value={adrForm.alternatives}
              onChange={(e) => setAdrForm({ ...adrForm, alternatives: e.target.value })}
              placeholder="Alternatives Considered & Rejected..."
              className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Record Immutable Decision
            </button>
          </form>
          )}

          <div className={`${canLogDecisions ? 'lg:col-span-7' : 'lg:col-span-12'} rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3`}>
            <h4 className="text-sm font-black text-slate-900">ADR &amp; Executive Decision Ledger ({decisions.length})</h4>
            {decisions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
                No ADR decisions recorded yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {decisions.map((d: any, i: number) => (
                  <div key={d.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700">
                        ADR-{String(decisions.length - i).padStart(3, '0')} · APPROVED
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {d.approvedAt ? new Date(d.approvedAt).toLocaleDateString() : 'Active'}
                      </span>
                    </div>
                    <h5 className="text-xs font-black text-slate-900">{d.title}</h5>
                    <p className="text-xs text-slate-700">{d.decision}</p>
                    {d.reason && (
                      <p className="text-[11px] text-slate-500">
                        <strong>Rationale:</strong> {d.reason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. WEEKLY EXECUTIVE STATUS REPORTS */}
      {subTab === 'status' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {canPublishStatus && (
          <form
            onSubmit={handleCreateStatusReport}
            className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3"
          >
            <h4 className="text-sm font-black text-slate-900">Publish Weekly Executive Status Report</h4>
            <p className="text-xs text-slate-500">
              Update the project&apos;s RAG health indicator and publish a permanent status briefing to the GMD &amp; Portfolio board.
            </p>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">RAG Health Status</label>
              <select
                value={statusForm.healthStatus}
                onChange={(e) => setStatusForm({ ...statusForm, healthStatus: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
              >
                <option value="ON_TRACK">🟢 ON TRACK — Delivering to baseline</option>
                <option value="AT_RISK">🟠 AT RISK — Minor variance / mitigation active</option>
                <option value="OFF_TRACK">🔴 OFF TRACK — Executive escalation required</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Executive Narrative (Accomplishments, Next Milestones &amp; Escalations)
              </label>
              <textarea
                required
                rows={5}
                value={statusForm.summary}
                onChange={(e) => setStatusForm({ ...statusForm, summary: e.target.value })}
                placeholder="1. Key milestones completed this week...&#10;2. Focus for next 7 days...&#10;3. Risks or budget decisions needed..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Publish Status Report
            </button>
          </form>
          )}

          <div className={`${canPublishStatus ? 'lg:col-span-7' : 'lg:col-span-12'} rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3`}>
            <h4 className="text-sm font-black text-slate-900">Historical Executive Status Timeline ({statusUpdates.length})</h4>
            {statusUpdates.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
                No executive status reports published yet.
              </div>
            ) : (
              <div className="space-y-3">
                {statusUpdates.map((u: any) => (
                  <div key={u.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                          u.healthStatus === 'ON_TRACK'
                            ? 'bg-emerald-50 text-emerald-700'
                            : u.healthStatus === 'AT_RISK'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {u.healthStatus}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {u.author?.legalName || 'Project Lead'} · {new Date(u.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">{u.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
