'use client';

import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  Plus,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  GitBranch,
  Flame,
  CheckSquare,
  X,
} from 'lucide-react';
import { DeepMethodologyProps, MILESTONE_STATUS_STYLE, daysBetween, fmtDate } from './types';
import { hasProjectAction } from '@/lib/projects/project-permissions';
import { BulkWorkTable } from './JiraBoardEngine';
import MethodologyReports from './MethodologyReports';
import { IssueStatusIcon } from '../pmUiPrimitives';

type ZoomLevel = 'DAY' | 'WEEK' | 'MONTH' | 'QUARTER';

const GATE_EXIT_CRITERIA = [
  'Technical / Scope Specification Approved',
  'Budget & Resource Allocation Verified',
  'QA / Deliverable Inspection Passed',
  'Sponsor / GMD Formal Sign-Off',
];

export default function WaterfallWorkspace(props: DeepMethodologyProps) {
  const canManageMilestones =
    props.canManage !== false &&
    (!props.actorPermissions || hasProjectAction(props.actorPermissions, 'issues', 'manage_sprints_milestones'));
  const {
    project,
    workItems,
    milestones,
    depEdges,
    columns,
    staffOptions,
    sprints,
    subView,
    projFinance,
    onSelectWorkItem,
    onPatchWorkItem,
    onQuickCreateInline,
    onBulkUpdate,
    onRefresh,
  } = props;

  const projMilestones = useMemo(
    () =>
      milestones
        .filter((m) => m.projectId === project.id)
        .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999'))),
    [milestones, project.id]
  );

  const [zoom, setZoom] = useState<ZoomLevel>('WEEK');
  const [criticalPathOnly, setCriticalPathOnly] = useState(false);
  const [collapsedPhases, setCollapsedPhases] = useState<Record<string, boolean>>({});
  const [phaseDrafts, setPhaseDrafts] = useState<Record<string, string>>({});
  const [gateWarning, setGateWarning] = useState<{ milestone: any; openCount: number } | null>(null);
  const [activeGateChecklistId, setActiveGateChecklistId] = useState<string | null>(null);
  const gateCheckKey = `bems_waterfall_gate_checks_${project.id}`;
  const [gateChecks, setGateChecks] = useState<Record<string, boolean[]>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const s = localStorage.getItem(gateCheckKey);
        if (s) return JSON.parse(s);
      } catch {}
    }
    return {};
  });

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

  const isCriticalItem = (w: any) =>
    w.priority === 'URGENT' ||
    w.priority === 'HIGH' ||
    w.status === 'BLOCKED' ||
    (w.blocksLinks && w.blocksLinks.length > 0) ||
    (w.blockedByLinks && w.blockedByLinks.length > 0);

  const displayedItems = useMemo(
    () => (criticalPathOnly ? workItems.filter(isCriticalItem) : workItems),
    [workItems, criticalPathOnly]
  );

  // Gantt Calendar Window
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
      return Math.max(2, Math.min(98, ((ts - minTs) / spanMs) * 100));
    };

    return { ticks, todayPct, toPct };
  }, [project, projMilestones, workItems, zoom]);

  const toggleGateCheck = (msId: string, idx: number) => {
    const current = gateChecks[msId] || [false, false, false, false];
    const nextArr = current.map((v, i) => (i === idx ? !v : v));
    const next = { ...gateChecks, [msId]: nextArr };
    setGateChecks(next);
    try {
      localStorage.setItem(gateCheckKey, JSON.stringify(next));
    } catch {}
  };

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

  const unassignedDeliverables = displayedItems.filter((w) => !w.milestoneId);

  return (
    <div className="space-y-4">
      {/* Waterfall MS-Project Control Bar */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
            <ShieldCheck className="h-3 w-3" /> WATERFALL MASTER WBS &amp; SPLIT-SCREEN GANTT
          </span>
          <span className="text-slate-600">
            Baseline: <strong>{fmtDate(project.baselineStartDate || project.startDate)}</strong> →{' '}
            <strong>{fmtDate(project.baselineTargetDate || project.targetDate)}</strong> · Stage-Gate Completion:{' '}
            <strong className="text-emerald-700">{weightedPct}%</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCriticalPathOnly((v) => !v)}
            className={`inline-flex items-center gap-1 h-7 rounded-lg border px-2.5 text-[11px] font-bold transition ${
              criticalPathOnly
                ? 'border-red-300 bg-red-600 text-white'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Flame className="h-3 w-3" /> {criticalPathOnly ? 'Critical Path Only: ON' : 'Highlight Critical Path'}
          </button>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
            {(['DAY', 'WEEK', 'MONTH', 'QUARTER'] as ZoomLevel[]).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoom(z)}
                className={`rounded-md px-2 py-0.5 transition ${
                  zoom === z ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {z}
              </button>
            ))}
          </div>
          {canManageMilestones && (
          <button
            type="button"
            onClick={() => setShowPhaseModal(true)}
            className="inline-flex items-center gap-1 h-7 rounded-lg bg-orange-600 px-2.5 text-[11px] font-bold text-white hover:bg-orange-700"
          >
            <Plus className="h-3 w-3" /> + Add Phase Gate
          </button>
          )}
        </div>
      </div>

      {/* Stage-Gate Pipeline with Exit Criteria Checklists */}
      {projMilestones.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {projMilestones.map((m, idx) => {
            const linked = workItems.filter((w) => w.milestoneId === m.id);
            const done = linked.filter((w) => w.status === 'DONE').length;
            const checks = gateChecks[m.id] || [false, false, false, false];
            const checksDone = checks.filter(Boolean).length;
            return (
              <div
                key={m.id}
                className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2 bg-white shadow-2xs ${
                  m.status === 'COMPLETED' ? 'border-emerald-300 bg-emerald-50/30' : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-black uppercase text-emerald-700">
                      ◆ GATE {idx + 1}.0 · {m.weightPercent}%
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
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{m.deliverablesSummary}</p>
                  )}
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-2 text-[10px]">
                  <div className="flex items-center justify-between text-slate-500">
                    <span>Due {fmtDate(m.dueDate)}</span>
                    <span className="font-bold text-slate-700">{done}/{linked.length} deliverables</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveGateChecklistId(activeGateChecklistId === m.id ? null : m.id)}
                    className="w-full flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <span className="inline-flex items-center gap-1">
                      <CheckSquare className="h-3 w-3 text-emerald-600" /> Gate Sign-Off Criteria
                    </span>
                    <span>{checksDone}/4</span>
                  </button>
                  {activeGateChecklistId === m.id && (
                    <div className="space-y-1 rounded-lg border border-slate-200 bg-white p-2">
                      {GATE_EXIT_CRITERIA.map((crit, cIdx) => (
                        <label key={cIdx} className="flex items-center gap-1.5 cursor-pointer text-[10px] text-slate-700">
                          <input
                            type="checkbox"
                            checked={Boolean(checks[cIdx])}
                            onChange={() => toggleGateCheck(m.id, cIdx)}
                          />
                          <span className={checks[cIdx] ? 'line-through text-slate-400' : ''}>{crit}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sub-View 1: MS Project Split-Screen WBS Grid + Calendar Gantt with Diamond Milestones */}
      {subView === 'primary' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
            {/* Split-Screen Header */}
            <div className="grid grid-cols-12 border-b border-slate-200 bg-slate-50 text-[10px] font-extrabold uppercase text-slate-500 min-w-[980px]">
              <div className="col-span-3 px-3.5 py-3 border-r border-slate-200">WBS Code &amp; Task Name</div>
              <div className="col-span-1 px-2 py-3 border-r border-slate-200 text-center">Dur.</div>
              <div className="col-span-1 px-2 py-3 border-r border-slate-200">Finish</div>
              <div className="col-span-1 px-2 py-3 border-r border-slate-200">Pred.</div>
              <div className="col-span-1 px-2 py-3 border-r border-slate-200 text-center">% Done</div>
              <div className="col-span-5 relative px-3 py-3">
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

            <div className="divide-y divide-slate-100 min-w-[980px]">
              {projMilestones.map((m, pIdx) => {
                const children = displayedItems.filter((w) => w.milestoneId === m.id);
                const collapsed = Boolean(collapsedPhases[m.id]);
                const phaseEndPct = ganttWindow.toPct(m.dueDate);
                const prevEndPct =
                  pIdx > 0
                    ? ganttWindow.toPct(projMilestones[pIdx - 1].dueDate)
                    : ganttWindow.toPct(project.startDate);
                const barLeft = Math.min(prevEndPct, phaseEndPct);
                const barWidth = Math.max(4, Math.abs(phaseEndPct - prevEndPct));
                const phaseDoneCount = children.filter((c) => c.status === 'DONE').length;
                const phasePct = children.length > 0 ? Math.round((phaseDoneCount / children.length) * 100) : m.status === 'COMPLETED' ? 100 : 0;

                return (
                  <React.Fragment key={m.id}>
                    {/* Phase Summary Row + Diamond Milestone Marker ◆ */}
                    <div className="grid grid-cols-12 items-center bg-slate-50/90 text-xs font-bold">
                      <div className="col-span-3 px-3.5 py-2.5 border-r border-slate-200 flex items-center gap-1.5 min-w-0">
                        <button type="button" onClick={() => setCollapsedPhases((p) => ({ ...p, [m.id]: !collapsed }))}>
                          {collapsed ? <ChevronRight className="h-3.5 w-3.5 text-slate-400" /> : <ChevronDown className="h-3.5 w-3.5 text-slate-400" />}
                        </button>
                        <span className="font-mono text-[10px] font-black text-emerald-700">{pIdx + 1}.0</span>
                        <span className="text-slate-900 truncate">{m.title}</span>
                      </div>
                      <div className="col-span-1 px-2 py-2.5 border-r border-slate-200 text-center text-[11px] text-slate-600">
                        Gate
                      </div>
                      <div className="col-span-1 px-2 py-2.5 border-r border-slate-200 text-[10px] text-slate-600">
                        {String(m.dueDate || '—').slice(5, 10)}
                      </div>
                      <div className="col-span-1 px-2 py-2.5 border-r border-slate-200 font-mono text-[10px] text-slate-500">
                        {pIdx > 0 ? `${pIdx}.0 FS` : '—'}
                      </div>
                      <div className="col-span-1 px-2 py-2.5 border-r border-slate-200 text-center text-[11px] text-emerald-700">
                        {phasePct}%
                      </div>
                      <div className="col-span-5 relative h-10 px-3 flex items-center">
                        <div style={{ left: `${ganttWindow.todayPct}%` }} className="absolute top-0 bottom-0 w-px bg-orange-500/80 z-10" />
                        {/* Summary Bracket Bar */}
                        <div
                          style={{ left: `${barLeft}%`, width: `${barWidth}%` }}
                          className="absolute h-2.5 rounded-xs bg-slate-800"
                        />
                        {/* Diamond Gate Marker ◆ at Phase End */}
                        <div
                          style={{ left: `${phaseEndPct}%` }}
                          title={`Stage-Gate ${pIdx + 1}.0: ${m.title}`}
                          className={`absolute -translate-x-1/2 h-3.5 w-3.5 rotate-45 border-2 border-white shadow ${
                            m.status === 'COMPLETED' ? 'bg-emerald-600' : 'bg-orange-600'
                          }`}
                        />
                      </div>
                    </div>

                    {/* Child WBS Deliverable Rows */}
                    {!collapsed &&
                      children.map((w, cIdx) => {
                        const startPct = ganttWindow.toPct(w.startDate || project.startDate);
                        const endPct = ganttWindow.toPct(w.dueDate || m.dueDate);
                        const wLeft = Math.min(startPct, endPct);
                        const wWidth = Math.max(4, Math.abs(endPct - startPct));
                        const durDays = daysBetween(w.startDate || project.startDate, w.dueDate || m.dueDate) ?? 7;
                        const preds = (w.blockedByLinks || []).map((l: any) => l.sourceItem?.itemKey).filter(Boolean).join(', ');
                        const isCrit = isCriticalItem(w);
                        const wPct =
                          w.status === 'DONE'
                            ? 100
                            : w.status === 'QA_TESTING'
                            ? 85
                            : w.status === 'IN_REVIEW'
                            ? 70
                            : w.status === 'IN_PROGRESS'
                            ? 45
                            : 10;

                        return (
                          <div key={w.id} className={`grid grid-cols-12 items-center hover:bg-slate-50 text-xs ${isCrit ? 'bg-red-50/20' : ''}`}>
                            <div
                              onClick={() => onSelectWorkItem(w)}
                              className="col-span-3 pl-8 pr-3 py-2 border-r border-slate-200 flex items-center gap-1.5 cursor-pointer min-w-0"
                            >
                              <IssueStatusIcon status={w.status} size={12} />
                              <span className="font-mono text-[10px] font-bold text-slate-400">{pIdx + 1}.{cIdx + 1}</span>
                              <span className="font-semibold text-slate-800 truncate">{w.title}</span>
                            </div>
                            <div className="col-span-1 px-2 py-2 border-r border-slate-200 text-center text-[10px] text-slate-500">
                              {Math.max(1, durDays)}d
                            </div>
                            <div className="col-span-1 px-2 py-2 border-r border-slate-200 text-[10px] text-slate-500">
                              {String(w.dueDate || m.dueDate || '—').slice(5, 10)}
                            </div>
                            <div className="col-span-1 px-2 py-2 border-r border-slate-200 font-mono text-[10px] text-orange-700 truncate">
                              {preds || `${pIdx + 1}.0`}
                            </div>
                            <div className="col-span-1 px-2 py-2 border-r border-slate-200 text-center text-[10px] font-bold text-slate-700">
                              {wPct}%
                            </div>
                            <div className="col-span-5 relative h-9 px-3 flex items-center">
                              <div style={{ left: `${ganttWindow.todayPct}%` }} className="absolute top-0 bottom-0 w-px bg-orange-500/40" />
                              {/* Baseline Ghost Bar */}
                              <div
                                style={{ left: `${wLeft}%`, width: `${wWidth}%` }}
                                className="absolute top-2 h-1.5 rounded-full bg-slate-200"
                              />
                              {/* Actual Progress Bar */}
                              <div
                                style={{ left: `${wLeft}%`, width: `${wWidth}%` }}
                                className={`absolute bottom-2 h-3 rounded-full overflow-hidden ${
                                  isCrit ? 'bg-red-100 border border-red-300' : 'bg-blue-100 border border-blue-300'
                                }`}
                              >
                                <div
                                  className={`h-full ${
                                    w.status === 'DONE'
                                      ? 'bg-emerald-600'
                                      : isCrit
                                      ? 'bg-red-600'
                                      : 'bg-blue-600'
                                  }`}
                                  style={{ width: `${wPct}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}

                    {/* Inline Add WBS Deliverable under Phase */}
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
                        <div className="col-span-12 pl-8 pr-4 py-1.5 flex items-center gap-2">
                          <input
                            value={phaseDrafts[m.id] || ''}
                            onChange={(e) => setPhaseDrafts((p) => ({ ...p, [m.id]: e.target.value }))}
                            placeholder={`+ Add WBS deliverable under ${pIdx + 1}.0 ${m.title}...`}
                            className="flex-1 rounded-md border border-transparent hover:border-slate-200 focus:border-orange-300 bg-slate-50/50 focus:bg-white px-2.5 py-1 text-[11px] outline-none"
                          />
                        </div>
                      </form>
                    )}
                  </React.Fragment>
                );
              })}

              {/* Unassigned WBS Items */}
              {unassignedDeliverables.map((w, uIdx) => (
                <div key={w.id} className="grid grid-cols-12 items-center hover:bg-slate-50 text-xs">
                  <div onClick={() => onSelectWorkItem(w)} className="col-span-3 px-3.5 py-2 border-r border-slate-200 flex items-center gap-1.5 cursor-pointer">
                    <IssueStatusIcon status={w.status} size={12} />
                    <span className="font-mono text-[10px] font-bold text-orange-700">0.{uIdx + 1}</span>
                    <span className="font-semibold text-slate-800 truncate">{w.title}</span>
                  </div>
                  <div className="col-span-4 px-3 py-2 border-r border-slate-200">
                    {projMilestones.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) void onPatchWorkItem(w.id, { milestoneId: e.target.value });
                        }}
                        className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                      >
                        <option value="">Assign to WBS Phase →</option>
                        {projMilestones.map((m, idx) => (
                          <option key={m.id} value={m.id}>{idx + 1}.0 {m.title}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="col-span-5 px-3 py-2 text-[10px] text-slate-400">Assign to a Phase Gate to schedule on Gantt</div>
                </div>
              ))}
            </div>
          </div>

          {/* Finish-to-Start Dependency Chain Strip */}
          {depEdges.length > 0 && (
            <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-black text-red-800">
                <GitBranch className="h-4 w-4" /> Finish-to-Start Predecessor Chain ({depEdges.length})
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
          items={displayedItems}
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
              <AlertTriangle className="h-4 w-4" /> Stage-Gate Sign-Off Guardrail
            </div>
            <p className="text-slate-600">
              <strong>{gateWarning.milestone.title}</strong> still has{' '}
              <strong className="text-red-600">{gateWarning.openCount} unfinished WBS deliverable(s)</strong>. Are you sure you want to force-approve and close this Gate?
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
