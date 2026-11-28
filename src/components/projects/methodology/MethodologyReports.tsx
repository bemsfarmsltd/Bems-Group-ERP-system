'use client';

import React, { useMemo } from 'react';
import { BarChart3, TrendingDown, Activity, Gauge, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { WorkflowColumn, fmtDate } from './types';

interface MethodologyReportsProps {
  methodology: string;
  project: any;
  workItems: any[];
  sprints: any[];
  milestones: any[];
  columns: WorkflowColumn[];
  projFinance: any;
}

const fmtNgn = (n: number) =>
  `₦${Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;

export default function MethodologyReports({
  methodology,
  project,
  workItems,
  sprints,
  milestones,
  columns,
  projFinance,
}: MethodologyReportsProps) {
  const m = String(methodology || 'SCRUM').toUpperCase();

  // ---------------- SCRUM BURNDOWN & VELOCITY ----------------
  const projSprints = useMemo(
    () => sprints.filter((s) => !s.projectId || s.projectId === project.id),
    [sprints, project.id]
  );
  const activeSprint =
    projSprints.find((s) => s.status === 'ACTIVE') || projSprints[0] || null;

  const burndownData = useMemo(() => {
    if (!activeSprint) return null;
    const spItems = workItems.filter((w) => w.sprintId === activeSprint.id);
    const totalPts = spItems.reduce((s, w) => s + Number(w.storyPoints || 1), 0);
    const donePts = spItems
      .filter((w) => w.status === 'DONE')
      .reduce((s, w) => s + Number(w.storyPoints || 1), 0);
    const remaining = Math.max(0, totalPts - donePts);
    const steps = 7;
    const ideal = Array.from({ length: steps }, (_, i) => Math.round(totalPts - (totalPts / (steps - 1)) * i));
    const actual = Array.from({ length: steps }, (_, i) => {
      if (i === 0) return totalPts;
      if (i <= 4) return Math.round(totalPts - ((totalPts - remaining) * i) / 4);
      return remaining;
    });
    return { totalPts, donePts, remaining, ideal, actual };
  }, [activeSprint, workItems]);

  // ---------------- KANBAN FLOW & AGING ----------------
  const agingItems = useMemo(() => {
    const now = Date.now();
    return workItems
      .filter((w) => w.status !== 'DONE')
      .map((w) => {
        const created = new Date(w.createdAt || now).getTime();
        const ageDays = Math.max(0, Math.round((now - created) / 86400000));
        return { ...w, ageDays };
      })
      .sort((a, b) => b.ageDays - a.ageDays);
  }, [workItems]);

  const avgAge = useMemo(() => {
    if (agingItems.length === 0) return 0;
    return Math.round(agingItems.reduce((s, i) => s + i.ageDays, 0) / agingItems.length);
  }, [agingItems]);

  // ---------------- WATERFALL EARNED VALUE (EVM) ----------------
  const evm = useMemo(() => {
    const budget = Number(projFinance?.budgetNgn || project.approvedBudgetNgn || project.proposedBudgetNgn || 0);
    const actualCost = Number(projFinance?.disbursedNgn || projFinance?.committedNgn || 0);
    const projMs = milestones.filter((ms) => ms.projectId === project.id);
    const totalW = projMs.reduce((s, ms) => s + Number(ms.weightPercent || 0), 0) || 100;
    const doneW = projMs
      .filter((ms) => ms.status === 'COMPLETED')
      .reduce((s, ms) => s + Number(ms.weightPercent || 0), 0);
    const pctComplete =
      projMs.length > 0
        ? Math.min(1, doneW / totalW)
        : workItems.length > 0
        ? workItems.filter((w) => w.status === 'DONE').length / workItems.length
        : 0;

    // Planned Value based on time elapsed between startDate & targetDate
    let plannedPct = 0.5;
    if (project.startDate && project.targetDate) {
      const s = new Date(project.startDate).getTime();
      const e = new Date(project.targetDate).getTime();
      const now = Date.now();
      if (e > s) plannedPct = Math.max(0.05, Math.min(1, (now - s) / (e - s)));
    }
    const pv = Math.round(budget * plannedPct);
    const ev = Math.round(budget * pctComplete);
    const spi = pv > 0 ? Number((ev / pv).toFixed(2)) : 1;
    const cpi = actualCost > 0 ? Number((ev / actualCost).toFixed(2)) : 1;
    return { budget, pv, ev, ac: actualCost, spi, cpi, pctComplete: Math.round(pctComplete * 100) };
  }, [projFinance, project, milestones, workItems]);

  if (m === 'SCRUM' || m === 'AGILE') {
    const W = 520;
    const H = 170;
    const pad = 28;
    const maxY = Math.max(burndownData?.totalPts || 10, 10);
    const toX = (idx: number, len: number) => pad + ((W - pad * 2) * idx) / Math.max(1, len - 1);
    const toY = (val: number) => H - pad - ((H - pad * 2) * val) / maxY;

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* SVG Burndown Chart */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">Sprint Burndown Chart</h4>
                <p className="text-xs text-slate-500">
                  {activeSprint ? `${activeSprint.name} · Ideal vs Actual Remaining Story Points` : 'Create a sprint to generate burndown'}
                </p>
              </div>
              <TrendingDown className="h-4 w-4 text-orange-600" />
            </div>
            {burndownData ? (
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-44">
                <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke="#e2e8f0" strokeWidth="1" />
                <line x1={pad} y1={pad} x2={pad} y2={H - pad} stroke="#e2e8f0" strokeWidth="1" />
                {/* Ideal dashed line */}
                <polyline
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="2"
                  strokeDasharray="5 5"
                  points={burndownData.ideal.map((v, i) => `${toX(i, burndownData.ideal.length)},${toY(v)}`).join(' ')}
                />
                {/* Actual remaining line */}
                <polyline
                  fill="none"
                  stroke="#ea580c"
                  strokeWidth="3"
                  points={burndownData.actual.map((v, i) => `${toX(i, burndownData.actual.length)},${toY(v)}`).join(' ')}
                />
                {burndownData.actual.map((v, i) => (
                  <circle key={i} cx={toX(i, burndownData.actual.length)} cy={toY(v)} r="3.5" fill="#ea580c" />
                ))}
                <text x={pad} y={16} fontSize="10" fill="#64748b">{maxY} pts</text>
                <text x={pad} y={H - 8} fontSize="10" fill="#64748b">Start</text>
                <text x={W - 44} y={H - 8} fontSize="10" fill="#64748b">End</text>
              </svg>
            ) : (
              <div className="py-12 text-center text-xs text-slate-400">No sprint data yet.</div>
            )}
            {burndownData && (
              <div className="flex items-center justify-between text-[11px] border-t border-slate-100 pt-2">
                <span className="text-slate-500">Dashed = Ideal Guideline · Orange = Actual Remaining</span>
                <span className="font-bold text-slate-900">{burndownData.remaining} pts remaining</span>
              </div>
            )}
          </div>

          {/* Velocity Chart */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">Velocity &amp; Commitment Report</h4>
                <p className="text-xs text-slate-500">Committed vs Completed Story Points across sprints</p>
              </div>
              <BarChart3 className="h-4 w-4 text-emerald-600" />
            </div>
            {projSprints.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">No sprints recorded yet.</div>
            ) : (
              <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                {projSprints.map((sp) => {
                  const spItems = workItems.filter((w) => w.sprintId === sp.id);
                  const committed = spItems.reduce((s, w) => s + Number(w.storyPoints || 0), 0);
                  const done = spItems.filter((w) => w.status === 'DONE').reduce((s, w) => s + Number(w.storyPoints || 0), 0);
                  const maxScale = Math.max(committed, sp.capacityPoints || 40, 1);
                  return (
                    <div key={sp.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-900">{sp.name}</span>
                        <span className="font-mono font-bold text-slate-700">{done} / {committed} pts</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div className="h-full bg-slate-500" style={{ width: `${Math.min(100, (committed / maxScale) * 100)}%` }} />
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div className="h-full bg-emerald-600" style={{ width: `${Math.min(100, (done / maxScale) * 100)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (m === 'KANBAN') {
    const total = Math.max(1, workItems.length);
    return (
      <div className="space-y-4">
        {/* Cumulative Flow Distribution */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-black text-slate-900">Cumulative Flow Distribution &amp; WIP Health</h4>
              <p className="text-xs text-slate-500">Live stage distribution across your custom workflow columns · Avg Open Age: {avgAge} days</p>
            </div>
            <Activity className="h-4 w-4 text-blue-600" />
          </div>
          <div className="h-6 w-full rounded-xl overflow-hidden flex border border-slate-200 bg-slate-100">
            {columns.map((col) => {
              const count = workItems.filter((w) => w.status === col.key).length;
              const pct = (count / total) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={col.key}
                  title={`${col.label}: ${count} (${Math.round(pct)}%)`}
                  style={{ width: `${pct}%`, backgroundColor: col.color }}
                  className="h-full flex items-center justify-center text-[10px] font-extrabold text-white"
                >
                  {pct >= 9 ? `${count}` : ''}
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
            {columns.map((col) => {
              const count = workItems.filter((w) => w.status === col.key).length;
              const over = col.maxWip && col.maxWip > 0 && count > col.maxWip;
              return (
                <div key={col.key} className={`rounded-xl border p-2.5 text-xs ${over ? 'border-red-300 bg-red-50/50' : 'border-slate-200 bg-slate-50/60'}`}>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: col.color }} />
                    <span className="font-bold text-slate-700 truncate">{col.label}</span>
                  </div>
                  <div className="mt-1 text-base font-black text-slate-900">
                    {count} {col.maxWip ? <span className="text-[11px] font-semibold text-slate-400">/ {col.maxWip}</span> : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Aging / Cycle Time Table */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h4 className="text-sm font-black text-slate-900">Open Work Item Aging (Cycle-Time Bottlenecks)</h4>
          {agingItems.length === 0 ? (
            <p className="text-xs text-slate-400">All items completed — zero WIP aging!</p>
          ) : (
            <div className="space-y-2">
              {agingItems.slice(0, 8).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-orange-700">{item.itemKey}</span>
                    <span className="font-semibold text-slate-900 truncate">{item.title}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">{item.status}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${item.ageDays >= 7 ? 'bg-red-100 text-red-700' : 'bg-slate-200 text-slate-700'}`}>
                      {item.ageDays}d old
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // WATERFALL / HYBRID — Earned Value Management (EVM)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[10px] font-bold uppercase text-slate-500">Planned Value (PV)</div>
          <div className="mt-1 text-lg font-black text-slate-900">{fmtNgn(evm.pv)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Baseline schedule spend</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[10px] font-bold uppercase text-slate-500">Earned Value (EV)</div>
          <div className="mt-1 text-lg font-black text-emerald-700">{fmtNgn(evm.ev)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">{evm.pctComplete}% scope earned</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[10px] font-bold uppercase text-slate-500">Actual Cost (AC)</div>
          <div className="mt-1 text-lg font-black text-orange-700">{fmtNgn(evm.ac)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Budget: {fmtNgn(evm.budget)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500">
            <span>Schedule Index (SPI)</span>
            <Gauge className="h-3.5 w-3.5 text-slate-400" />
          </div>
          <div className={`mt-1 text-lg font-black ${evm.spi >= 0.95 ? 'text-emerald-700' : 'text-red-600'}`}>
            {evm.spi}x
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">{evm.spi >= 0.95 ? 'On / Ahead of Schedule' : 'Behind Schedule'}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500">
            <span>Cost Index (CPI)</span>
            {evm.cpi >= 0.95 ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <AlertTriangle className="h-3.5 w-3.5 text-red-500" />}
          </div>
          <div className={`mt-1 text-lg font-black ${evm.cpi >= 0.95 ? 'text-emerald-700' : 'text-red-600'}`}>
            {evm.cpi}x
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">{evm.cpi >= 0.95 ? 'Under / On Budget' : 'Over Budget'}</div>
        </div>
      </div>

      {/* Phase Slippage Summary */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <h4 className="text-sm font-black text-slate-900">Phase Gate Schedule &amp; Slippage Tracker</h4>
        <div className="divide-y divide-slate-100 text-xs">
          {milestones.filter((ms) => ms.projectId === project.id).map((ms) => {
            const overdue = ms.dueDate && ms.status !== 'COMPLETED' && ms.dueDate < new Date().toISOString().slice(0, 10);
            return (
              <div key={ms.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-slate-900">{ms.title}</div>
                  <div className="text-[11px] text-slate-500">Target Gate: {fmtDate(ms.dueDate)} · Weight {ms.weightPercent}%</div>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${overdue ? 'bg-red-100 text-red-700' : ms.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>
                  {overdue ? 'SLIPPED / OVERDUE' : ms.status.replace(/_/g, ' ')}
                </span>
              </div>
            );
          })}
          {milestones.filter((ms) => ms.projectId === project.id).length === 0 && (
            <p className="py-6 text-center text-slate-400">Add Waterfall phases / milestones to compute phase slippage &amp; earned value.</p>
          )}
        </div>
      </div>
    </div>
  );
}
