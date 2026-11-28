'use client';

import React, { useState } from 'react';
import { Target, Layers, Plus, Sparkles, SlidersHorizontal, X, FolderKanban, ArrowUpRight } from 'lucide-react';

interface ProjectPortfoliosOkrViewProps {
  portfolios: any[];
  goals: any[];
  projects: any[];
  onOpenNewPortfolio: () => void;
  onOpenNewGoal: () => void;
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

export default function ProjectPortfoliosOkrView({
  portfolios,
  goals,
  projects,
  onOpenNewPortfolio,
  onOpenNewGoal,
  onOpenProjectHub,
  onRefresh,
}: ProjectPortfoliosOkrViewProps) {
  const [manualOverrideGoalId, setManualOverrideGoalId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const updateGoal = async (id: string, patch: { currentValue?: number; status?: string }) => {
    setBusyId(id);
    try {
      await fetch('/api/projects/governance', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'UPDATE_GOAL', id, ...patch }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const linkProjectToGoal = async (projectId: string, goalId: string | null) => {
    setBusyId(projectId);
    try {
      await fetch('/api/projects/governance', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'LINK_PROJECT_GOAL', projectId, goalId }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 border border-orange-200 text-orange-600">
            <Target className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">Portfolios &amp; Auto-Synced OKR Tree</h3>
            <p className="text-[11px] text-slate-500">
              OKRs automatically roll up progress from linked projects &amp; completed tasks (no manual dragging needed).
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
            onClick={onOpenNewGoal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-orange-700"
          >
            <Plus className="h-3.5 w-3.5" /> New Goal / OKR
          </button>
        </div>
      </div>

      {/* Interactive OKR Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {goals.length === 0 ? (
          <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
            No strategic goals yet. Create an OKR to track live auto-synced progress from linked projects.
          </div>
        ) : (
          goals.map((g) => {
            const linkedProjects = projects.filter((p) => p.goalId === g.id);
            const targetVal = Math.max(1, Number(g.targetValue || 100));

            // Auto-calculate progress from linked projects' live task completion
            const hasLinked = linkedProjects.length > 0;
            const autoPct = hasLinked
              ? Math.round(
                  linkedProjects.reduce((sum, lp) => {
                    const pPct =
                      typeof lp.progressPercent === 'number'
                        ? lp.progressPercent
                        : lp.stats?.completionPercent ?? 0;
                    return sum + Number(pPct || 0);
                  }, 0) / linkedProjects.length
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

            return (
              <div
                key={g.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-orange-200 transition-colors space-y-4"
              >
                {/* Top Meta Row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-extrabold text-orange-700">
                        {g.measurementPeriod}
                      </span>
                      <select
                        value={String(g.status || 'ON_TRACK').toUpperCase()}
                        disabled={busyId === g.id}
                        onChange={(e) => void updateGoal(g.id, { status: e.target.value })}
                        style={{
                          background: health.bg,
                          color: health.text,
                          borderColor: health.border,
                        }}
                        className="rounded-md border px-2 py-0.5 text-[10px] font-extrabold cursor-pointer outline-none"
                      >
                        <option value="ON_TRACK">● On Track</option>
                        <option value="AT_RISK">● At Risk</option>
                        <option value="OFF_TRACK">● Off Track</option>
                        <option value="ACHIEVED">✓ Achieved</option>
                      </select>
                      {hasLinked && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <Sparkles className="h-2.5 w-2.5" /> Auto-Synced ({linkedProjects.length})
                        </span>
                      )}
                    </div>
                    <h4 className="text-[15px] font-extrabold text-slate-900 leading-snug">{g.title}</h4>
                    {g.description && (
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">{g.description}</p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-xl font-black text-emerald-700">
                      {effectiveCurrent}
                      <span className="text-xs font-bold text-slate-400">
                        /{targetVal}
                        {g.unit}
                      </span>
                    </div>
                    <div className="text-[11px] font-bold text-slate-500">{effectivePct}% complete</div>
                  </div>
                </div>

                {/* Progress Bar (Auto-synced by default; optional manual override toggle) */}
                <div className="space-y-1.5">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 border border-slate-200/70">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${effectivePct}%`,
                        background:
                          effectivePct >= 100
                            ? '#059669'
                            : effectivePct >= 40
                            ? '#ea580c'
                            : '#f97316',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-500">
                      {hasLinked
                        ? `Calculated automatically from ${linkedProjects.length} linked project${linkedProjects.length > 1 ? 's' : ''}`
                        : 'Link a project below for automatic progress roll-up'}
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
                    <div className="pt-1">
                      <input
                        type="range"
                        min={0}
                        max={targetVal}
                        value={Number(g.currentValue || 0)}
                        onChange={(e) => void updateGoal(g.id, { currentValue: Number(e.target.value) })}
                        className="w-full accent-orange-600 cursor-pointer"
                      />
                    </div>
                  )}
                </div>

                {/* Linked Projects */}
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                      Linked Projects ({linkedProjects.length})
                    </span>
                    <select
                      value=""
                      disabled={busyId !== null}
                      onChange={(e) => {
                        if (e.target.value) void linkProjectToGoal(e.target.value, g.id);
                      }}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-orange-300 cursor-pointer"
                    >
                      <option value="">+ Link Project...</option>
                      {projects
                        .filter((p) => p.goalId !== g.id)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.projectCode} · {p.title}
                          </option>
                        ))}
                    </select>
                  </div>

                  {linkedProjects.length === 0 ? (
                    <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 px-3 py-2 text-[11px] text-slate-500">
                      No projects linked yet — create a project in <strong>Projects &amp; Sub-Projects</strong> and link it here.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {linkedProjects.map((lp) => {
                        const lpPct = Math.round(
                          typeof lp.progressPercent === 'number'
                            ? lp.progressPercent
                            : lp.stats?.completionPercent ?? 0
                        );
                        return (
                          <div
                            key={lp.id}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:border-orange-300"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenProjectHub(lp)}
                              className="inline-flex items-center gap-1.5 hover:text-orange-700"
                            >
                              <FolderKanban className="h-3.5 w-3.5 text-orange-600" />
                              <span>{lp.projectCode} · {lp.title}</span>
                              <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                                {lpPct}%
                              </span>
                              <ArrowUpRight className="h-3 w-3 text-slate-400" />
                            </button>
                            <button
                              type="button"
                              title="Unlink project from goal"
                              onClick={() => void linkProjectToGoal(lp.id, null)}
                              className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Portfolios & Strategic Programs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-orange-600" />
            <h4 className="text-sm font-extrabold text-slate-900">
              Portfolios &amp; Strategic Programs ({portfolios.length})
            </h4>
          </div>
        </div>
        {portfolios.length === 0 ? (
          <p className="text-xs text-slate-500">No portfolios yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {portfolios.map((pf) => {
              const portfolioProjects = projects.filter((p) => p.portfolioId === pf.id);
              const pfStatus =
                PORTFOLIO_STATUS_STYLES[String(pf.status || 'ACTIVE').toUpperCase()] ||
                PORTFOLIO_STATUS_STYLES.ACTIVE;
              return (
                <div
                  key={pf.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 hover:border-orange-200 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-extrabold text-slate-900">{pf.name}</div>
                    <span
                      style={{
                        background: pfStatus.bg,
                        color: pfStatus.text,
                        borderColor: pfStatus.border,
                      }}
                      className="rounded-full border px-2 py-0.5 text-[10px] font-extrabold shrink-0"
                    >
                      {pfStatus.label}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 line-clamp-2">
                    {pf.description || 'Strategic program portfolio'}
                  </div>
                  <div className="pt-1 flex items-center justify-between text-[11px] font-bold text-orange-700">
                    <span>{portfolioProjects.length} linked project{portfolioProjects.length === 1 ? '' : 's'}</span>
                  </div>
                  {portfolioProjects.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {portfolioProjects.map((pp) => (
                        <button
                          key={pp.id}
                          type="button"
                          onClick={() => onOpenProjectHub(pp)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:border-orange-300 hover:text-orange-700"
                        >
                          {pp.projectCode} · {pp.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
