'use client';

import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  Plus,
  Calendar,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  GitBranch,
  X,
} from 'lucide-react';
import { DeepMethodologyProps, MILESTONE_STATUS_STYLE, fmtDate } from './types';
import { BulkWorkTable } from './JiraBoardEngine';
import MethodologyReports from './MethodologyReports';
import { IssueStatusIcon, PriorityBars } from '../pmUiPrimitives';

type ZoomLevel = 'DAY' | 'WEEK' | 'MONTH' | 'QUARTER';

export default function WaterfallWorkspace(props: DeepMethodologyProps) {
  const { project, workItems, milestones, depEdges, columns, staffOptions, sprints, subView, projFinance, onSelectWorkItem, onPatchWorkItem, onQuickCreateInline, onBulkUpdate, onRefresh } = props;

  const projMilestones = useMemo(
    () =>
      milestones
        .filter((m) => m.projectId === project.id)
        .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999'))),
    [milestones, project.id]
  );

  const [zoom, setZoom] = useState<ZoomLevel>('WEEK');
  const [collapsedPhases, setCollapsedPhases] = useState<Record<string, boolean>>({});
  const [phaseDrafts, setPhaseDrafts] = useState<Record<string, string>>({});
  const [gateWarning, setGateWarning] = useState<{ milestone: any; openCount: number } | null>(null);
  const [showPhaseModal, setShowPhaseModal] = useState(false);
  const [phaseForm, setPhaseForm] = useState({
    title: '',
    dueDate: project.targetDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    weightPercent: '25',
    deliverablesSummary: '',
  });
  const [savingPhase, setSavingPhase] = useState(false);

  const totalWeight = projMilestones.reduce((s, m) => s + Number(m.weightPercent || 0), 0) || 100;
  const completedWeight = projMilestones
    .filter((m) => m.status === 'COMPLETED')
    .reduce((s, m) => s + Number(m.weightPercent || 0), 0);
  const weightedPct = Math.min(100, Math.round((completedWeight / totalWeight) * 100));

  // Gantt Calendar Window calculation
  const ganttWindow = useMemo(() => {
    const dates: number[] = [];
    if (project.startDate) dates.push(new Date(project.startDate).getTime());
    if (project.targetDate) dates.push(new Date(project.targetDate).getTime());
    projMilestones.forEach((m) => {
      if (m.dueDate) dates.push(new Date(m.dueDate).getTime());
    });
    workItems.forEach((w) => {
      if (w.startDate) dates.push(new Date(w.startDate).getTime());
      if (w.dueDate) dates.push(new Date(w.dueDate).getTime());
    });
    const now = Date.now();
    const minTs = dates.length > 0 ? Math.min(...dates, now) - 7 * 86400000 : now - 14 * 86400000;
    const maxTs = dates.length > 0 ? Math.max(...dates, now + 30 * 86400000) + 14 * 86400000 : now + 60 * 86400000;
    const spanMs = Math.max(14 * 86400000, maxTs - minTs);

    const tickCount = zoom === 'DAY' ? 14 : zoom === 'WEEK' ? 8 : zoom === 'MONTH' ? 6 : 4;
    const ticks = Array.from({ length: tickCount }, (_, i) => {
      const ts = minTs + (spanMs * i) / (tickCount - 1);
      const d = new Date(ts);
      const label =
        zoom === 'DAY'
          ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
          : zoom === 'WEEK'
          ? `Wk ${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}`
          : zoom === 'MONTH'
          ? d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })
          : `Q${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`;
      return { pct: (i / (tickCount - 1)) * 100, label };
    });

    const todayPct = Math.max(0, Math.min(100, ((now - minTs) / spanMs) * 100));
    const toPct = (dateStr?: string | null, fallbackTs?: number) => {
      const ts = dateStr ? new Date(dateStr).getTime() : fallbackTs ?? now;
      if (Number.isNaN(ts)) return 50;
      return Math.max(0, Math.min(100, ((ts - minTs) / spanMs) * 100));
    };

    return { minTs, maxTs, spanMs, ticks, todayPct, toPct };
  }, [project, projMilestones, workItems, zoom]);

  const createPhase = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPhase(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_MILESTONE',
          projectId: project.id,
          ...phaseForm,
          weightPercent: Number(phaseForm.weightPercent || 25),
        }),
      });
      setShowPhaseModal(false);
      setPhaseForm({
        title: '',
        dueDate: project.targetDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
        weightPercent: '25',
        deliverablesSummary: '',
      });
      await onRefresh();
    } finally {
      setSavingPhase(false);
    }
  };

  const commitGateStatus = async (milestoneId: string, status: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_MILESTONE_STATUS', milestoneId, status }),
    });
    setGateWarning(null);
    await onRefresh();
  };

  const handleGateChange = (milestone: any, nextStatus: string) => {
    if (nextStatus === 'COMPLETED') {
      const openDeliverables = workItems.filter((w) => w.milestoneId === milestone.id && w.status !== 'DONE').length;
      if (openDeliverables > 0) {
        setGateWarning({ milestone, openCount: openDeliverables });
        return;
      }
    }
    void commitGateStatus(milestone.id, nextStatus);
  };

  const unassignedDeliverables = workItems.filter((w) => !w.milestoneId);

  return (
    <div className="space-y-4">
      {/* Waterfall Stage-Gate Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
              <ShieldCheck className="h-3 w-3" /> WATERFALL WBS, GANTT &amp; STAGE-GATES
            </span>
            <h3 className="text-base font-black text-slate-900 mt-1">Sequential Phase Gates &amp; Baseline Schedule</h3>
            <p className="text-xs text-slate-500">
              Baseline: {fmtDate(project.baselineStartDate || project.startDate)} → {fmtDate(project.baselineTargetDate || project.targetDate)} · Weighted Completion: <strong>{weightedPct}%</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Zoom Controls */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
              {(['DAY', 'WEEK', 'MONTH', 'QUARTER'] as ZoomLevel[]).map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  className={`rounded-md px-2.5 py-1 transition ${
                    zoom === z ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {z}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowPhaseModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add Phase / Gate
            </button>
          </div>
        </div>

        {/* Stage-Gate Cards */}
        {projMilestones.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {projMilestones.map((m, idx) => {
              const linked = workItems.filter((w) => w.milestoneId === m.id);
              const done = linked.filter((w) => w.status === 'DONE').length;
              return (
                <div
                  key={m.id}
                  className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2 ${
                    m.status === 'COMPLETED' ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase text-slate-500">
                        WBS {idx + 1}.0 · {m.weightPercent}%
                      </span>
                      <select
                        value={m.status}
                        onChange={(e) => handleGateChange(m, e.target.value)}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          MILESTONE_STATUS_STYLE[m.status] || MILESTONE_STATUS_STYLE.NOT_STARTED
                        }`}
                      >
                        {['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'DELAYED'].map((st) => (
                          <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                        ))}
                      </select>
                    </div>
                    <h4 className="text-xs font-black text-slate-900 mt-1">{m.title}</h4>
                    {m.deliverablesSummary && (
                      <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{m.deliverablesSummary}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200/70 pt-2 text-[10px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" /> {fmtDate(m.dueDate)}
                    </span>
                    <span className="font-bold text-slate-700">{done}/{linked.length} done</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sub-View 1: Calendar-Scaled Zoomable Gantt + WBS Hierarchy */}
      {subView === 'primary' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
            {/* Gantt Header Row */}
            <div className="grid grid-cols-12 border-b border-slate-200 bg-slate-50 text-[10px] font-extrabold uppercase text-slate-500 min-w-[820px]">
              <div className="col-span-4 px-4 py-3 border-r border-slate-200">WBS Phase / Deliverable</div>
              <div className="col-span-2 px-3 py-3 border-r border-slate-200">Dates &amp; Status</div>
              <div className="col-span-6 relative px-3 py-3">
                <div className="relative h-4">
                  {ganttWindow.ticks.map((t, i) => (
                    <span
                      key={i}
                      style={{ left: `${t.pct}%` }}
                      className="absolute -translate-x-1/2 whitespace-nowrap text-[9px] font-bold text-slate-500"
                    >
                      {t.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* WBS Phases + Child Deliverables */}
            <div className="divide-y divide-slate-100 min-w-[820px]">
              {projMilestones.map((m, pIdx) => {
                const children = workItems.filter((w) => w.milestoneId === m.id);
                const collapsed = Boolean(collapsedPhases[m.id]);
                const phaseEndPct = ganttWindow.toPct(m.dueDate);
                const prevEndPct = pIdx > 0 ? ganttWindow.toPct(projMilestones[pIdx - 1].dueDate) : ganttWindow.toPct(project.startDate);
                const barLeft = Math.min(prevEndPct, phaseEndPct);
                const barWidth = Math.max(4, Math.abs(phaseEndPct - prevEndPct));

                return (
                  <React.Fragment key={m.id}>
                    {/* Phase Summary Row */}
                    <div className="grid grid-cols-12 items-center bg-slate-50/70 text-xs">
                      <div className="col-span-4 px-4 py-2.5 border-r border-slate-200 flex items-center gap-2">
                        <button type="button" onClick={() => setCollapsedPhases((p) => ({ ...p, [m.id]: !collapsed }))}>
                          {collapsed ? <ChevronRight className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                        </button>
                        <span className="font-mono text-[10px] font-black text-emerald-700">{pIdx + 1}.0</span>
                        <span className="font-black text-slate-900 truncate">{m.title}</span>
                      </div>
                      <div className="col-span-2 px-3 py-2.5 border-r border-slate-200 text-[11px] font-semibold text-slate-600">
                        Gate: {fmtDate(m.dueDate)}
                      </div>
                      <div className="col-span-6 relative h-10 px-3 flex items-center">
                        {/* Today Line */}
                        <div style={{ left: `${ganttWindow.todayPct}%` }} className="absolute top-0 bottom-0 w-px bg-orange-500/70 z-10" />
                        {/* Phase Bar */}
                        <div
                          style={{ left: `${barLeft}%`, width: `${barWidth}%` }}
                          className={`absolute h-4 rounded-md ${
                            m.status === 'COMPLETED' ? 'bg-emerald-600' : m.status === 'DELAYED' ? 'bg-red-500' : 'bg-slate-800'
                          } opacity-90 flex items-center justify-end pr-1.5`}
                        >
                          <span className="text-[9px] font-bold text-white">{m.weightPercent}%</span>
                        </div>
                      </div>
                    </div>

                    {/* Child Deliverables under Phase */}
                    {!collapsed &&
                      children.map((w, cIdx) => {
                        const startPct = ganttWindow.toPct(w.startDate || project.startDate);
                        const endPct = ganttWindow.toPct(w.dueDate || m.dueDate);
                        const wLeft = Math.min(startPct, endPct);
                        const wWidth = Math.max(3, Math.abs(endPct - startPct));
                        const overdue = w.dueDate && w.status !== 'DONE' && w.dueDate < new Date().toISOString().slice(0, 10);
                        return (
                          <div key={w.id} className="grid grid-cols-12 items-center hover:bg-slate-50 text-xs">
                            <div
                              onClick={() => onSelectWorkItem(w)}
                              className="col-span-4 pl-10 pr-4 py-2 border-r border-slate-200 flex items-center gap-2 cursor-pointer"
                            >
                              <IssueStatusIcon status={w.status} size={13} />
                              <span className="font-mono text-[10px] font-bold text-slate-400">{pIdx + 1}.{cIdx + 1}</span>
                              <span className="font-semibold text-slate-800 truncate">{w.title}</span>
                            </div>
                            <div className="col-span-2 px-3 py-2 border-r border-slate-200 flex items-center justify-between gap-1 text-[10px]">
                              <span className={overdue ? 'font-bold text-red-600' : 'text-slate-500'}>{fmtDate(w.dueDate)}</span>
                              <PriorityBars priority={w.priority} />
                            </div>
                            <div className="col-span-6 relative h-9 px-3 flex items-center">
                              <div style={{ left: `${ganttWindow.todayPct}%` }} className="absolute top-0 bottom-0 w-px bg-orange-500/50" />
                              {/* Baseline ghost bar */}
                              <div
                                style={{ left: `${wLeft}%`, width: `${wWidth}%` }}
                                className={`absolute h-3 rounded-full ${
                                  w.status === 'DONE'
                                    ? 'bg-emerald-500'
                                    : overdue || w.status === 'BLOCKED'
                                    ? 'bg-red-500'
                                    : 'bg-orange-500'
                                }`}
                              />
                            </div>
                          </div>
                        );
                      })}

                    {/* Inline Add Deliverable under this Phase */}
                    {!collapsed && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const t = (phaseDrafts[m.id] || '').trim();
                          if (!t) return;
                          await onQuickCreateInline({ title: t, status: 'TODO', milestoneId: m.id });
                          setPhaseDrafts((p) => ({ ...p, [m.id]: '' }));
                        }}
                        className="grid grid-cols-12 bg-white text-xs"
                      >
                        <div className="col-span-12 pl-10 pr-4 py-1.5 flex items-center gap-2">
                          <input
                            value={phaseDrafts[m.id] || ''}
                            onChange={(e) => setPhaseDrafts((p) => ({ ...p, [m.id]: e.target.value }))}
                            placeholder={`+ Add deliverable under ${m.title} (press Enter)...`}
                            className="flex-1 rounded-lg border border-transparent hover:border-slate-200 focus:border-orange-300 bg-slate-50/50 focus:bg-white px-2.5 py-1 text-[11px] outline-none"
                          />
                          {(phaseDrafts[m.id] || '').trim() && (
                            <button type="submit" className="rounded-lg bg-orange-600 px-2.5 py-1 text-[11px] font-bold text-white">
                              Add
                            </button>
                          )}
                        </div>
                      </form>
                    )}
                  </React.Fragment>
                );
              })}

              {/* Unassigned Deliverables */}
              {unassignedDeliverables.length > 0 && (
                <>
                  <div className="grid grid-cols-12 bg-slate-50/50 px-4 py-2 text-[11px] font-bold text-slate-500">
                    Unassigned Deliverables (Not linked to a Phase yet — {unassignedDeliverables.length})
                  </div>
                  {unassignedDeliverables.map((w) => (
                    <div key={w.id} className="grid grid-cols-12 items-center hover:bg-slate-50 text-xs">
                      <div onClick={() => onSelectWorkItem(w)} className="col-span-4 px-4 py-2 border-r border-slate-200 flex items-center gap-2 cursor-pointer">
                        <IssueStatusIcon status={w.status} size={13} />
                        <span className="font-mono font-bold text-orange-700">{w.itemKey}</span>
                        <span className="font-semibold text-slate-800 truncate">{w.title}</span>
                      </div>
                      <div className="col-span-2 px-3 py-2 border-r border-slate-200 text-[10px] text-slate-500">
                        {fmtDate(w.dueDate)}
                      </div>
                      <div className="col-span-6 px-3 py-2">
                        {projMilestones.length > 0 && (
                          <select
                            value=""
                            onChange={(e) => {
                              if (e.target.value) void onPatchWorkItem(w.id, { milestoneId: e.target.value });
                            }}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                          >
                            <option value="">Assign to Phase →</option>
                            {projMilestones.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
                          </select>
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* Critical Path Dependency Arrows Strip */}
          {depEdges.length > 0 && (
            <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-black text-red-800">
                <GitBranch className="h-4 w-4" /> Critical-Path Dependencies ({depEdges.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {depEdges.map((edge, i) => (
                  <div key={i} className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold">
                    <span className="font-mono font-bold text-orange-700">{edge.fromKey}</span>
                    <span className="text-[10px] font-bold text-red-600">{edge.type} →</span>
                    <span className="font-mono font-bold text-slate-800">{edge.toKey}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {subView === 'secondary' && (
        <BulkWorkTable
          items={workItems}
          columns={columns}
          staffOptions={staffOptions}
          sprints={sprints}
          milestones={milestones}
          onSelectWorkItem={onSelectWorkItem}
          onPatchWorkItem={onPatchWorkItem}
          onBulkUpdate={onBulkUpdate}
        />
      )}

      {subView === 'tertiary' && (
        <MethodologyReports
          methodology="WATERFALL"
          project={project}
          workItems={workItems}
          sprints={sprints}
          milestones={milestones}
          columns={columns}
          projFinance={projFinance}
        />
      )}

      {/* Stage-Gate Sign-off Guardrail Modal */}
      {gateWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-5 shadow-xl space-y-3 text-xs">
            <div className="flex items-center gap-2 text-amber-700 font-black text-sm">
              <AlertTriangle className="h-4 w-4" /> Stage-Gate Sign-Off Warning
            </div>
            <p className="text-slate-600">
              <strong>{gateWarning.milestone.title}</strong> still has{' '}
              <strong className="text-red-600">{gateWarning.openCount} unfinished deliverable(s)</strong>. Are you sure you want to force-approve and close this Gate?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setGateWarning(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void commitGateStatus(gateWarning.milestone.id, 'COMPLETED')}
                className="rounded-lg bg-amber-600 px-3.5 py-1.5 font-bold text-white"
              >
                Force Sign-Off Gate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Phase Modal */}
      {showPhaseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <form onSubmit={createPhase} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-slate-900">Add Waterfall Phase / Stage-Gate</h4>
              <button type="button" onClick={() => setShowPhaseModal(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <input required value={phaseForm.title} onChange={(e) => setPhaseForm((p) => ({ ...p, title: e.target.value }))} placeholder="Phase Title (e.g. Phase 1: Site Survey & Spec)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={phaseForm.dueDate} onChange={(e) => setPhaseForm((p) => ({ ...p, dueDate: e.target.value }))} className="rounded-lg border border-slate-200 px-2.5 py-1.5" />
              <input type="number" min={1} max={100} value={phaseForm.weightPercent} onChange={(e) => setPhaseForm((p) => ({ ...p, weightPercent: e.target.value }))} placeholder="Weight %" className="rounded-lg border border-slate-200 px-2.5 py-1.5" />
            </div>
            <textarea rows={2} value={phaseForm.deliverablesSummary} onChange={(e) => setPhaseForm((p) => ({ ...p, deliverablesSummary: e.target.value }))} placeholder="Exit criteria / sign-off deliverables..." className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowPhaseModal(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold">Cancel</button>
              <button type="submit" disabled={savingPhase} className="rounded-lg bg-orange-600 px-4 py-1.5 font-bold text-white">{savingPhase ? 'Adding...' : 'Create Gate'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
