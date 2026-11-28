'use client';

import React, { useState } from 'react';
import {
  Target,
  Layers,
  Plus,
  Sparkles,
  SlidersHorizontal,
  X,
  FolderKanban,
  ArrowUpRight,
  Building2,
  UserCheck,
  Wallet,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface ProjectPortfoliosOkrViewProps {
  portfolios: any[];
  goals: any[];
  projects: any[];
  subsidiaries?: any[];
  staffOptions?: any[];
  onOpenNewPortfolio: () => void;
  onOpenNewGoal: (portfolioId?: string) => void;
  onOpenNewProject?: (portfolioId?: string) => void;
  onOpenProjectHub: (project: any) => void;
  onRefresh: () => Promise<void>;
}

const HEALTH_STYLES: Record<string, { bg: string; text: string; border: string; label: string }> = {
  ON_TRACK: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0', label: 'On Track' },
  AT_RISK: { bg: '#fffbeb', text: '#b45309', border: '#fde68a', label: 'At Risk' },
  OFF_TRACK: { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca', label: 'Off Track' },
  ACHIEVED: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe', label: 'Achieved' },
};

const PORTFOLIO_STATUS_STYLES: Record<string, { bg: string; text: string; border: string; label: string }> = {
  ACTIVE: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0', label: 'Active' },
  ON_HOLD: { bg: '#fffbeb', text: '#b45309', border: '#fde68a', label: 'On Hold' },
  CLOSED: { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1', label: 'Closed' },
};

function fmtNaira(val: number) {
  return `₦${Math.round(val || 0).toLocaleString()}`;
}

export default function ProjectPortfoliosOkrView({
  portfolios,
  goals,
  projects,
  subsidiaries = [],
  staffOptions = [],
  onOpenNewPortfolio,
  onOpenNewGoal,
  onOpenNewProject,
  onOpenProjectHub,
  onRefresh,
}: ProjectPortfoliosOkrViewProps) {
  const [manualOverrideGoalId, setManualOverrideGoalId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const subNameMap = new Map(subsidiaries.map((s) => [s.id, s.legalName]));
  const staffNameMap = new Map(staffOptions.map((s) => [s.id, s.legalName]));

  const patchGovernance = async (body: Record<string, any>, key: string) => {
    setBusyId(key);
    try {
      await fetch('/api/projects/governance', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const renderGoalRow = (g: any, sharedProjects: any[]) => {
    const directGoalProjects = projects.filter((p) => p.goalId === g.id);
    // Goals inside a Portfolio automatically share the Portfolio's projects + any directly linked projects
    const effectiveProjectsMap = new Map<string, any>();
    for (const sp of sharedProjects) effectiveProjectsMap.set(sp.id, sp);
    for (const dp of directGoalProjects) effectiveProjectsMap.set(dp.id, dp);
    const effectiveProjects = Array.from(effectiveProjectsMap.values());

    const targetVal = Math.max(1, Number(g.targetValue || 100));
    const hasLinked = effectiveProjects.length > 0;
    const autoPct = hasLinked
      ? Math.round(
          effectiveProjects.reduce((sum, lp) => {
            const pPct =
              typeof lp.progressPercent === 'number'
                ? lp.progressPercent
                : lp.stats?.completionPercent ?? 0;
            return sum + Number(pPct || 0);
          }, 0) / effectiveProjects.length
        )
      : null;

    const isManualOpen = manualOverrideGoalId === g.id;
    const effectivePct =
      autoPct !== null && !isManualOpen
        ? Math.min(100, Math.max(0, autoPct))
        : Math.min(100, Math.round((Number(g.currentValue || 0) / targetVal) * 100));
    const effectiveCurrent =
      autoPct !== null && !isManualOpen
        ? Math.round((effectivePct / 100) * targetVal)
        : Number(g.currentValue || 0);

    const health = HEALTH_STYLES[String(g.status || 'ON_TRACK').toUpperCase()] || HEALTH_STYLES.ON_TRACK;
    const ownerName = g.ownerId ? staffNameMap.get(g.ownerId) : null;

    return (
      <div
        key={g.id}
        className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5 hover:border-orange-200 transition-colors"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-extrabold text-orange-700">
                {g.measurementPeriod}
              </span>
              <select
                value={String(g.status || 'ON_TRACK').toUpperCase()}
                disabled={busyId === g.id}
                onChange={(e) => void patchGovernance({ action: 'UPDATE_GOAL', id: g.id, status: e.target.value }, g.id)}
                style={{ background: health.bg, color: health.text, borderColor: health.border }}
                className="rounded-md border px-2 py-0.5 text-[10px] font-extrabold cursor-pointer outline-none"
              >
                <option value="ON_TRACK">● On Track</option>
                <option value="AT_RISK">● At Risk</option>
                <option value="OFF_TRACK">● Off Track</option>
                <option value="ACHIEVED">✓ Achieved</option>
              </select>
              {hasLinked && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  <Sparkles className="h-2.5 w-2.5" /> Auto-Synced ({effectiveProjects.length} shared project{effectiveProjects.length > 1 ? 's' : ''})
                </span>
              )}
              {ownerName && (
                <span className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  <UserCheck className="h-2.5 w-2.5 text-slate-400" /> {ownerName}
                </span>
              )}
            </div>
            <h5 className="text-sm font-extrabold text-slate-900">{g.title}</h5>
            {g.description && <p className="text-xs text-slate-600 leading-relaxed">{g.description}</p>}
          </div>

          <div className="text-right shrink-0">
            <div className="text-lg font-black text-emerald-700">
              {effectiveCurrent}
              <span className="text-xs font-bold text-slate-400">
                /{targetVal}
                {g.unit}
              </span>
            </div>
            <div className="text-[11px] font-bold text-slate-500">{effectivePct}% complete</div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="h-2 w-full overflow-hidden rounded-full bg-white border border-slate-200">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${effectivePct}%`,
                background: effectivePct >= 100 ? '#059669' : '#ea580c',
              }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500 font-medium">
              {hasLinked
                ? 'Operational progress automatically rolled up from portfolio projects'
                : 'Attach a project to this Portfolio for live automatic tracking'}
            </span>
            <button
              type="button"
              onClick={() => setManualOverrideGoalId(isManualOpen ? null : g.id)}
              className="inline-flex items-center gap-1 font-bold text-slate-600 hover:text-orange-600"
            >
              <SlidersHorizontal className="h-3 w-3" />
              {isManualOpen ? 'Done' : 'Adjust'}
            </button>
          </div>
          {isManualOpen && (
            <input
              type="range"
              min={0}
              max={targetVal}
              value={Number(g.currentValue || 0)}
              onChange={(e) =>
                void patchGovernance({ action: 'UPDATE_GOAL', id: g.id, currentValue: Number(e.target.value) }, g.id)
              }
              className="w-full accent-orange-600 cursor-pointer"
            />
          )}
        </div>
      </div>
    );
  };

  const unassignedGoals = goals.filter((g) => !g.portfolioId || !portfolios.some((p) => p.id === g.portfolioId));

  // Top-level Operational Summary KPIs
  const totalBudget = projects.reduce((s, p) => s + Number(p.budgetMinor || 0) / 100, 0);
  const totalOpenTasks = projects.reduce((s, p) => s + Number(p.stats?.openItems ?? 0), 0);
  const totalBlocked = projects.reduce((s, p) => s + Number(p.stats?.blockedItems ?? 0), 0);

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 border border-orange-200 text-orange-600">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">Portfolio Register &amp; Operational OKR Tree</h3>
            <p className="text-[11px] text-slate-500">
              Portfolios act as the strategic register; Goals/OKRs track operational delivery across the shared projects inside each Portfolio.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenNewPortfolio}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> New Portfolio
          </button>
          <button
            type="button"
            onClick={() => onOpenNewGoal()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-orange-700"
          >
            <Plus className="h-3.5 w-3.5" /> New Goal / OKR
          </button>
        </div>
      </div>

      {/* Executive Operational Telemetry Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Active Portfolios</div>
          <div className="mt-1 text-xl font-black text-slate-900">{portfolios.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Operational OKRs</div>
          <div className="mt-1 text-xl font-black text-orange-600">{goals.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Open Work / Blockers</div>
          <div className="mt-1 text-xl font-black text-slate-900">
            {totalOpenTasks} <span className="text-xs font-bold text-rose-600">({totalBlocked} blocked)</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Portfolio Budgets</div>
          <div className="mt-1 text-xl font-black text-emerald-700">{fmtNaira(totalBudget)}</div>
        </div>
      </div>

      {/* Unified Portfolio Command Cards (Portfolio -> Shared Projects + Nested Operational Goals) */}
      {portfolios.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
          No portfolios registered yet. Click <strong>+ New Portfolio</strong> to establish your first strategic program register.
        </div>
      ) : (
        <div className="space-y-5">
          {portfolios.map((pf) => {
            const portfolioProjects = projects.filter((p) => p.portfolioId === pf.id);
            const portfolioGoals = goals.filter((g) => g.portfolioId === pf.id);
            const pfStatus =
              PORTFOLIO_STATUS_STYLES[String(pf.status || 'ACTIVE').toUpperCase()] ||
              PORTFOLIO_STATUS_STYLES.ACTIVE;
            const subName = pf.organizationId ? subNameMap.get(pf.organizationId) : null;
            const ownerName = pf.ownerId ? staffNameMap.get(pf.ownerId) : null;

            const pfBudget = portfolioProjects.reduce((s, p) => s + Number(p.budgetMinor || 0) / 100, 0);
            const pfAvgProgress =
              portfolioProjects.length > 0
                ? Math.round(
                    portfolioProjects.reduce(
                      (s, p) =>
                        s +
                        Number(typeof p.progressPercent === 'number' ? p.progressPercent : p.stats?.completionPercent ?? 0),
                      0
                    ) / portfolioProjects.length
                  )
                : 0;

            return (
              <div
                key={pf.id}
                className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden"
              >
                {/* Portfolio Register Header */}
                <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-4 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-orange-600 px-2 py-0.5 text-[10px] font-extrabold text-white uppercase tracking-wide">
                        Portfolio Register
                      </span>
                      <select
                        value={String(pf.status || 'ACTIVE').toUpperCase()}
                        disabled={busyId === pf.id}
                        onChange={(e) =>
                          void patchGovernance({ action: 'UPDATE_PORTFOLIO', id: pf.id, status: e.target.value }, pf.id)
                        }
                        style={{ background: pfStatus.bg, color: pfStatus.text, borderColor: pfStatus.border }}
                        className="rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold cursor-pointer outline-none"
                      >
                        <option value="ACTIVE">● Active</option>
                        <option value="ON_HOLD">● On Hold</option>
                        <option value="CLOSED">● Closed</option>
                      </select>
                      {subName && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-700">
                          <Building2 className="h-3 w-3 text-slate-400" /> {subName}
                        </span>
                      )}
                      {ownerName && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-700">
                          <UserCheck className="h-3 w-3 text-slate-400" /> {ownerName}
                        </span>
                      )}
                    </div>
                    <h4 className="text-base font-black text-slate-900">{pf.name}</h4>
                    {pf.description && <p className="text-xs text-slate-600">{pf.description}</p>}
                  </div>

                  {/* Portfolio Live Telemetry & Quick Actions */}
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-right">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Overall Delivery</div>
                      <div className="text-sm font-black text-slate-900">
                        {pfAvgProgress}% <span className="text-[11px] font-bold text-emerald-700">({fmtNaira(pfBudget)})</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenNewGoal(pf.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-3 py-2 text-xs font-bold text-white hover:bg-orange-700"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Goal / OKR
                    </button>
                  </div>
                </div>

                {/* Body: 2-Column Operational Split (Left: Shared Projects Register | Right: Nested Operational Goals) */}
                <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Left: Shared Projects under this Portfolio (Main Projects with nested Sub-Project tree) */}
                  <div className="lg:col-span-5 space-y-3">
                    {(() => {
                      const portfolioProjectIds = new Set(portfolioProjects.map((p) => p.id));
                      const rootPortfolioProjects = portfolioProjects.filter(
                        (p) => !p.parentProjectId || !portfolioProjectIds.has(p.parentProjectId)
                      );
                      const renderNestedSubBranch = (parentId: string, depth = 1): React.ReactNode => {
                        if (depth > 100) return null;
                        const kids = portfolioProjects.filter((c) => c.parentProjectId === parentId);
                        if (kids.length === 0) return null;
                        return (
                          <div className="mt-2 ml-3 pl-3 border-l-2 border-orange-200/80 space-y-1.5">
                            {kids.map((kid) => {
                              const kPct = Math.round(
                                typeof kid.progressPercent === 'number'
                                  ? kid.progressPercent
                                  : kid.stats?.completionPercent ?? 0
                              );
                              const kOpen = Number(kid.stats?.openItems ?? 0);
                              return (
                                <div key={kid.id}>
                                  <button
                                    type="button"
                                    onClick={() => onOpenProjectHub(kid)}
                                    className="w-full text-left rounded-lg border border-slate-200/80 bg-slate-50/70 hover:border-orange-300 hover:bg-white px-2.5 py-1.5 transition group"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="rounded bg-orange-50 border border-orange-200/70 px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold text-orange-700 shrink-0">
                                          {kid.projectCode}
                                        </span>
                                        <span className="text-[11px] font-bold text-slate-800 group-hover:text-orange-700 truncate">
                                          {kid.title}
                                        </span>
                                      </div>
                                      <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                                        {kPct}% · {kOpen} open
                                      </span>
                                    </div>
                                  </button>
                                  {renderNestedSubBranch(kid.id, depth + 1)}
                                </div>
                              );
                            })}
                          </div>
                        );
                      };

                      return (
                        <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <FolderKanban className="h-3.5 w-3.5 text-orange-600" />
                        Registered Projects ({rootPortfolioProjects.length})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <select
                          value=""
                          disabled={busyId !== null}
                          onChange={(e) => {
                            if (e.target.value) {
                              void patchGovernance(
                                { action: 'LINK_PROJECT_GOAL', projectId: e.target.value, portfolioId: pf.id },
                                e.target.value
                              );
                            }
                          }}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:border-orange-300 cursor-pointer"
                        >
                          <option value="">+ Attach Existing...</option>
                          {projects
                            .filter((p) => !p.parentProjectId && p.portfolioId !== pf.id)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.projectCode} · {p.title}
                              </option>
                            ))}
                        </select>
                        {onOpenNewProject && (
                          <button
                            type="button"
                            onClick={() => onOpenNewProject(pf.id)}
                            className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] font-bold text-orange-700 hover:bg-orange-100"
                          >
                            + New
                          </button>
                        )}
                      </div>
                    </div>

                    {rootPortfolioProjects.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                        No projects attached to this portfolio yet. Create one in <strong>Projects &amp; Sub-Projects</strong> or click <strong>+ New</strong> above — all Goals inside this portfolio will share it automatically.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {rootPortfolioProjects.map((proj) => {
                          const pPct = Math.round(
                            typeof proj.progressPercent === 'number'
                              ? proj.progressPercent
                              : proj.stats?.completionPercent ?? 0
                          );
                          const openCount = Number(proj.stats?.openItems ?? 0);
                          const blockedCount = Number(proj.stats?.blockedItems ?? 0);
                          const projBudget = Number(proj.budgetMinor || 0) / 100;
                          const directSubCount = portfolioProjects.filter((c) => c.parentProjectId === proj.id).length;
                          return (
                            <div
                              key={proj.id}
                              className="rounded-xl border border-slate-200 bg-white p-3 hover:border-orange-300 transition-colors space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenProjectHub(proj)}
                                  className="text-left min-w-0 flex-1 group"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-700">
                                      {proj.projectCode}
                                    </span>
                                    <span className="text-xs font-extrabold text-slate-900 group-hover:text-orange-700 truncate">
                                      {proj.title}
                                    </span>
                                    {directSubCount > 0 && (
                                      <span className="rounded-full bg-orange-50 border border-orange-200 px-1.5 py-0.2 text-[9.5px] font-bold text-orange-700 shrink-0">
                                        {directSubCount} sub
                                      </span>
                                    )}
                                    <ArrowUpRight className="h-3 w-3 text-slate-400 shrink-0" />
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[10.5px] text-slate-500">
                                    <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                                      <CheckCircle2 className="h-3 w-3" /> {pPct}%
                                    </span>
                                    <span>· {openCount} open</span>
                                    {blockedCount > 0 && (
                                      <span className="inline-flex items-center gap-0.5 font-bold text-rose-600">
                                        <AlertTriangle className="h-3 w-3" /> {blockedCount} blocked
                                      </span>
                                    )}
                                    {projBudget > 0 && (
                                      <span className="inline-flex items-center gap-0.5 font-semibold text-slate-600">
                                        <Wallet className="h-3 w-3" /> {fmtNaira(projBudget)}
                                      </span>
                                    )}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  title="Detach project from portfolio"
                                  onClick={() =>
                                    void patchGovernance(
                                      { action: 'LINK_PROJECT_GOAL', projectId: proj.id, portfolioId: null },
                                      proj.id
                                    )
                                  }
                                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-orange-500"
                                  style={{ width: `${Math.min(100, Math.max(0, pPct))}%` }}
                                />
                              </div>
                              {renderNestedSubBranch(proj.id, 1)}
                            </div>
                          );
                        })}
                      </div>
                    )}
                        </>
                      );
                    })()}
                  </div>

                  {/* Right: Operational Goals / OKRs inside this Portfolio */}
                  <div className="lg:col-span-7 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Target className="h-3.5 w-3.5 text-orange-600" />
                        Operational Goals &amp; OKRs ({portfolioGoals.length})
                      </span>
                    </div>

                    {portfolioGoals.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500 space-y-2">
                        <div>No operational goals inside this portfolio yet.</div>
                        <button
                          type="button"
                          onClick={() => onOpenNewGoal(pf.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-orange-700 hover:border-orange-300"
                        >
                          <Plus className="h-3 w-3" /> Add Goal / OKR to {pf.name}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {portfolioGoals.map((g) => renderGoalRow(g, portfolioProjects))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Standalone / Unassigned Goals Fallback */}
      {unassignedGoals.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Unassigned Goals ({unassignedGoals.length}) — Assign to a Portfolio
            </h4>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {unassignedGoals.map((g) => (
              <div key={g.id} className="space-y-2">
                {renderGoalRow(g, [])}
                {portfolios.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) {
                        void patchGovernance({ action: 'UPDATE_GOAL', id: g.id, portfolioId: e.target.value }, g.id);
                      }
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700"
                  >
                    <option value="">Move into Portfolio...</option>
                    {portfolios.map((pf) => (
                      <option key={pf.id} value={pf.id}>
                        {pf.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
