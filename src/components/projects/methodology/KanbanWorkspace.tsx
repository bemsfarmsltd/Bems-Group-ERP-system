'use client';

import React, { useMemo, useState } from 'react';
import { Kanban, ShieldAlert, Clock, CheckCircle2, Plus } from 'lucide-react';
import { DeepMethodologyProps, ISSUE_TYPE_STYLE } from './types';
import { BulkWorkTable } from './JiraBoardEngine';
import MethodologyReports from './MethodologyReports';
import { PriorityBars, AssigneeAvatarChip } from '../pmUiPrimitives';

const DEFAULT_STAGE_POLICIES: Record<string, string> = {
  BACKLOG: 'Triaged & problem statement clear',
  TODO: 'Acceptance criteria & assignee ready',
  IN_PROGRESS: 'Active coding/execution (Max WIP enforced)',
  IN_REVIEW: 'PR opened & peer review requested',
  QA_TESTING: 'Deployed to Staging & test cases passing',
  DONE: 'Verified in Production & DoD met',
};

export default function KanbanWorkspace(props: DeepMethodologyProps) {
  const {
    project,
    workItems,
    columns,
    milestones,
     staffOptions,
    sprints,
    subView,
    projFinance,
    onSelectWorkItem,
    onPatchWorkItem,
    onQuickCreateInline,
    onBulkUpdate,
  } = props;

  const policyStorageKey = `bems_kanban_policies_${project.id}`;
  const [policies, setPolicies] = useState<Record<string, string>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const s = localStorage.getItem(policyStorageKey);
        if (s) return JSON.parse(s);
      } catch {}
    }
    return DEFAULT_STAGE_POLICIES;
  });
  const [classOfServiceMode, setClassOfServiceMode] = useState(true);
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, string>>({});

  const activeWip = workItems.filter((w) => !['BACKLOG', 'DONE'].includes(w.status)).length;
  const blocked = workItems.filter((w) => w.status === 'BLOCKED' || w.isBlocked).length;
  const done = workItems.filter((w) => w.status === 'DONE').length;
  const totalMaxWip = columns.reduce((s, c) => s + Number(c.maxWip || 0), 0);
  const wipUtil = totalMaxWip > 0 ? Math.min(100, Math.round((activeWip / totalMaxWip) * 100)) : 0;

  // Compute cycle-time aging in days for every item
  const now = Date.now();
  const getAgeDays = (w: any) =>
    Math.max(0, Math.round((now - new Date(w.updatedAt || w.createdAt || now).getTime()) / 86400000));

  const serviceLanes = useMemo(() => {
    if (!classOfServiceMode) {
      return [{ key: 'ALL', label: 'Standard Pull Flow', badge: 'FLOW', accent: 'border-slate-200 bg-slate-50 text-slate-700', items: workItems }];
    }
    return [
      {
        key: 'EXPEDITE',
        label: 'Class 1 · Expedite / SLA Breach & Urgent Blockers',
        badge: 'P0 EXPEDITE',
        accent: 'border-red-300 bg-red-50 text-red-700',
        items: workItems.filter((w) => w.priority === 'URGENT' || w.status === 'BLOCKED'),
      },
      {
        key: 'FIXED_DATE',
        label: 'Class 2 · Fixed Delivery Date / Hard Deadline',
        badge: 'FIXED DATE',
        accent: 'border-amber-300 bg-amber-50 text-amber-800',
        items: workItems.filter((w) => w.priority !== 'URGENT' && w.status !== 'BLOCKED' && Boolean(w.dueDate)),
      },
      {
        key: 'STANDARD',
        label: 'Class 3 · Standard Continuous Flow & Tech Debt',
        badge: 'STANDARD',
        accent: 'border-blue-200 bg-blue-50 text-blue-700',
        items: workItems.filter((w) => w.priority !== 'URGENT' && w.status !== 'BLOCKED' && !w.dueDate),
      },
    ].filter((l) => l.items.length > 0 || l.key === 'STANDARD');
  }, [workItems, classOfServiceMode]);

  const updatePolicy = (colKey: string, val: string) => {
    const next = { ...policies, [colKey]: val };
    setPolicies(next);
    try {
      localStorage.setItem(policyStorageKey, JSON.stringify(next));
    } catch {}
  };

  return (
    <div className="space-y-4">
      {/* Lean Kanban Service Flow & Policy Bar */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-extrabold text-blue-700">
            <Kanban className="h-3 w-3" /> LEAN KANBAN PULL SYSTEM
          </span>
          <span className="text-slate-600">
            Active WIP: <strong className="text-slate-900">{activeWip}</strong> ({wipUtil}% capacity) · Stalled/Blocked:{' '}
            <strong className={blocked > 0 ? 'text-red-600' : 'text-slate-900'}>{blocked}</strong> · Throughput:{' '}
            <strong className="text-emerald-700">{done} delivered</strong>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setClassOfServiceMode((v) => !v)}
            className={`h-7 rounded-lg border px-2.5 text-[11px] font-bold transition ${
              classOfServiceMode
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {classOfServiceMode ? 'Class-of-Service Lanes: ON' : 'Class-of-Service Lanes: OFF'}
          </button>
        </div>
      </div>

      {/* Sub-View 1: Lean Kanban Board with Stage Exit Policies & Card Aging Heatmaps */}
      {subView === 'primary' && (
        <div className="space-y-4">
          {/* Column Headers with Explicit Exit Policies ("Definition of Done") */}
          <div className="flex gap-3 overflow-x-auto pb-3">
            {columns.map((col) => {
              const colItems = workItems.filter((w) => w.status === col.key);
              const overWip = Boolean(col.maxWip && col.maxWip > 0 && colItems.length > col.maxWip);
              return (
                <div
                  key={col.key}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData('text/plain');
                    if (id) void onPatchWorkItem(id, { status: col.key });
                  }}
                  className={`w-76 shrink-0 rounded-2xl border p-3 flex flex-col min-h-[420px] ${
                    overWip ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-slate-50/80'
                  }`}
                >
                  {/* Column Header + WIP Limit */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: col.color }} />
                      <span className="text-xs font-extrabold uppercase tracking-wide text-slate-800">{col.label}</span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        overWip ? 'bg-red-600 text-white' : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      {colItems.length}{col.maxWip ? ` / ${col.maxWip} WIP` : ''}
                    </span>
                  </div>

                  {/* Editable Stage Exit Policy Box */}
                  <input
                    value={policies[col.key] ?? DEFAULT_STAGE_POLICIES[col.key] ?? 'Stage exit criteria...'}
                    onChange={(e) => updatePolicy(col.key, e.target.value)}
                    title="Click to edit stage exit policy (Definition of Done)"
                    className="mt-1.5 mb-2.5 w-full rounded-md border border-slate-200/80 bg-white/80 px-2 py-1 text-[10px] font-medium text-slate-500 focus:border-blue-300 focus:text-slate-800 outline-none"
                  />

                  {/* Cards Grouped by Class-of-Service */}
                  <div className="space-y-3 flex-1">
                    {serviceLanes.map((lane) => {
                      const laneColItems = lane.items.filter((w) => w.status === col.key);
                      if (laneColItems.length === 0) return null;
                      return (
                        <div key={lane.key} className="space-y-2">
                          {classOfServiceMode && (
                            <div className={`rounded-md border px-2 py-0.5 text-[9px] font-extrabold uppercase ${lane.accent}`}>
                              {lane.badge} ({laneColItems.length})
                            </div>
                          )}
                          {laneColItems.map((item) => {
                            const age = getAgeDays(item);
                            const ageBadge =
                              item.status === 'DONE'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : age >= 5
                                ? 'bg-red-100 text-red-700 border-red-300 animate-pulse'
                                : age >= 2
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                            return (
                              <div
                                key={item.id}
                                draggable
                                onDragStart={(e) => e.dataTransfer.setData('text/plain', item.id)}
                                onClick={() => onSelectWorkItem(item)}
                                className="cursor-pointer rounded-xl border border-slate-200 bg-white p-3 shadow-2xs hover:border-blue-400 transition space-y-2"
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono text-[10px] font-bold text-orange-700">{item.itemKey}</span>
                                    <span className={`rounded border px-1.5 py-0.2 text-[8.5px] font-bold uppercase ${ISSUE_TYPE_STYLE[item.itemType] || ISSUE_TYPE_STYLE.TASK}`}>
                                      {item.itemType}
                                    </span>
                                  </div>
                                  {/* Cycle-Time Aging Heat Indicator */}
                                  <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.2 text-[9px] font-extrabold ${ageBadge}`}>
                                    <Clock className="h-2.5 w-2.5" /> {item.status === 'DONE' ? 'Done' : `${age}d cycle`}
                                  </span>
                                </div>
                                <div className="text-xs font-semibold text-slate-900 line-clamp-2">{item.title}</div>
                                <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
                                  <div className="flex items-center gap-1.5">
                                    {item.assignee?.legalName ? (
                                      <AssigneeAvatarChip name={item.assignee.legalName} size={18} />
                                    ) : (
                                      <span className="text-[10px] text-slate-400">Unassigned</span>
                                    )}
                                    <PriorityBars priority={item.priority} />
                                  </div>
                                  <select
                                    value={item.status}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => {
                                      e.stopPropagation();
                                      void onPatchWorkItem(item.id, { status: e.target.value });
                                    }}
                                    className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-700"
                                  >
                                    {columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                                    <option value="BLOCKED">Blocked</option>
                                  </select>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  {/* Quick Pull Input */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const t = (inlineDrafts[col.key] || '').trim();
                      if (!t) return;
                      await onQuickCreateInline({ title: t, status: col.key });
                      setInlineDrafts((p) => ({ ...p, [col.key]: '' }));
                    }}
                    className="mt-2.5 flex gap-1"
                  >
                    <input
                      value={inlineDrafts[col.key] || ''}
                      onChange={(e) => setInlineDrafts((p) => ({ ...p, [col.key]: e.target.value }))}
                      placeholder={`+ Pull card into ${col.label}...`}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] outline-none focus:border-blue-400"
                    />
                  </form>
                </div>
              );
            })}
          </div>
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
          methodology="KANBAN"
          project={project}
          workItems={workItems}
          sprints={sprints}
          milestones={milestones}
          columns={columns}
          projFinance={projFinance}
        />
      )}
    </div>
  );
}
