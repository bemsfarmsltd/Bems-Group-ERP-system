'use client';

import React, { useMemo, useState } from 'react';
import {
  Play,
  CheckCircle2,
  Plus,
  Search,
  AlertTriangle,
  Flame,
  Calendar,
  Flag,
  Layers,
  Kanban,
  GitBranch,
  BarChart3,
  Clock,
  SlidersHorizontal,
  ArrowRight,
  Sparkles,
  Rocket,
  ShieldCheck,
} from 'lucide-react';
import { IssueStatusIcon, PriorityBars, AssigneeAvatarChip } from './pmUiPrimitives';

export type MethodologyKey = 'SCRUM' | 'KANBAN' | 'AGILE' | 'WATERFALL' | 'HYBRID';

export interface MethodologyWorkspaceProps {
  project: any;
  workItems: any[];
  milestones: any[];
  sprints: any[];
  releases: any[];
  depEdges: Array<{ fromKey: string; fromTitle: string; toKey: string; toTitle: string; type: string }>;
  subView: string;
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onOpenNewIssue: (defaults?: { status?: string; sprintId?: string; milestoneId?: string }) => void;
  onRefresh: () => Promise<void>;
}

const BOARD_COLUMNS = [
  { key: 'BACKLOG', label: 'Backlog', accent: 'bg-slate-400', defaultWip: 0 },
  { key: 'TODO', label: 'To Do', accent: 'bg-slate-600', defaultWip: 8 },
  { key: 'IN_PROGRESS', label: 'In Progress', accent: 'bg-blue-600', defaultWip: 4 },
  { key: 'IN_REVIEW', label: 'In Review', accent: 'bg-amber-500', defaultWip: 3 },
  { key: 'QA_TESTING', label: 'QA / Verify', accent: 'bg-purple-600', defaultWip: 3 },
  { key: 'DONE', label: 'Done', accent: 'bg-emerald-600', defaultWip: 0 },
] as const;

const SPRINT_BOARD_COLUMNS = BOARD_COLUMNS.filter((c) => c.key !== 'BACKLOG');

const ISSUE_TYPE_STYLE: Record<string, string> = {
  EPIC: 'bg-purple-50 text-purple-700 border-purple-200',
  FEATURE: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  STORY: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  TASK: 'bg-blue-50 text-blue-700 border-blue-200',
  BUG: 'bg-red-50 text-red-700 border-red-200',
  SUBTASK: 'bg-slate-100 text-slate-700 border-slate-200',
};

const MILESTONE_STATUS_STYLE: Record<string, string> = {
  NOT_STARTED: 'bg-slate-100 text-slate-600 border-slate-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 border-blue-200',
  IN_REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DELAYED: 'bg-red-50 text-red-700 border-red-200',
};

const fmtDate = (d?: string | null) => {
  if (!d) return '—';
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return String(d).slice(0, 10);
  return parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const daysBetween = (start?: string | null, end?: string | null) => {
  if (!start || !end) return null;
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return null;
  return Math.ceil((e - s) / 86400000);
};

// Reusable Jira-style Draggable Issue Card
function JiraIssueCard({
  item,
  onSelect,
  onPatch,
}: {
  item: any;
  onSelect: (item: any) => void;
  onPatch: (id: string, patch: Record<string, any>) => Promise<void>;
}) {
  const typeKey = String(item.itemType || 'TASK').toUpperCase();
  const isBlocked = item.status === 'BLOCKED';
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', item.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => onSelect(item)}
      className={`group cursor-pointer rounded-xl border bg-white p-3 shadow-xs transition hover:border-orange-300 hover:shadow-md ${
        isBlocked ? 'border-red-300 bg-red-50/30' : 'border-slate-200'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] font-bold text-orange-700">{item.itemKey}</span>
          <span
            className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${
              ISSUE_TYPE_STYLE[typeKey] || ISSUE_TYPE_STYLE.TASK
            }`}
          >
            {typeKey}
          </span>
        </div>
        <PriorityBars priority={item.priority} />
      </div>

      <p className="text-xs font-semibold text-slate-900 leading-snug line-clamp-2 group-hover:text-orange-700">
        {item.title}
      </p>

      {isBlocked && (
        <div className="mt-2 inline-flex items-center gap-1 rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
          <AlertTriangle className="h-3 w-3" /> Blocked
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {item.assignee?.legalName ? (
            <AssigneeAvatarChip name={item.assignee.legalName} size={20} />
          ) : (
            <span className="text-[10px] font-medium text-slate-400">Unassigned</span>
          )}
          {item.dueDate && (
            <span className="text-[10px] text-slate-500 truncate">{String(item.dueDate).slice(5, 10)}</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {Number(item.storyPoints || 0) > 0 && (
            <span
              title="Story Points"
              className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-700"
            >
              {item.storyPoints} pts
            </span>
          )}
          <select
            value={item.status}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              e.stopPropagation();
              void onPatch(item.id, { status: e.target.value });
            }}
            aria-label="Change status"
            className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px] font-semibold text-slate-600 opacity-75 hover:opacity-100"
          >
            {['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'QA_TESTING', 'BLOCKED', 'DONE'].map((st) => (
              <option key={st} value={st}>
                {st.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 1. SCRUM WORKSPACE (Active Sprint Board, Backlog & Planning, Velocity)
// ============================================================================
function ScrumWorkspace({
  project,
  workItems,
  sprints,
  subView,
  onSelectWorkItem,
  onPatchWorkItem,
  onOpenNewIssue,
  onRefresh,
}: MethodologyWorkspaceProps) {
  const projSprints = useMemo(
    () => sprints.filter((s) => !s.projectId || s.projectId === project.id),
    [sprints, project.id]
  );
  const activeSprint = useMemo(
    () => projSprints.find((s) => s.status === 'ACTIVE') || projSprints.find((s) => s.status === 'PLANNED') || null,
    [projSprints]
  );

  const [selectedSprintId, setSelectedSprintId] = useState<string>(activeSprint?.id || '');
  const [showSprintModal, setShowSprintModal] = useState(false);
  const [sprintForm, setSprintForm] = useState({
    name: `Sprint ${projSprints.length + 1}`,
    goal: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    capacityPoints: '40',
  });
  const [savingSprint, setSavingSprint] = useState(false);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  const currentSprint = useMemo(() => {
    if (selectedSprintId) {
      const found = projSprints.find((s) => s.id === selectedSprintId);
      if (found) return found;
    }
    return activeSprint;
  }, [projSprints, selectedSprintId, activeSprint]);

  const sprintItems = useMemo(
    () => (currentSprint ? workItems.filter((w) => w.sprintId === currentSprint.id) : []),
    [workItems, currentSprint]
  );

  const backlogItems = useMemo(
    () => workItems.filter((w) => !w.sprintId),
    [workItems]
  );

  const committedPts = sprintItems.reduce((sum, w) => sum + Number(w.storyPoints || 0), 0);
  const completedPts = sprintItems
    .filter((w) => w.status === 'DONE')
    .reduce((sum, w) => sum + Number(w.storyPoints || 0), 0);
  const progressPct = committedPts > 0 ? Math.round((completedPts / committedPts) * 100) : 0;
  const daysLeft = currentSprint ? daysBetween(new Date().toISOString().slice(0, 10), currentSprint.endDate) : null;

  const createSprint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSprint(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_SPRINT',
          projectId: project.id,
          organizationId: project.organizationId,
          ...sprintForm,
          capacityPoints: Number(sprintForm.capacityPoints || 40),
        }),
      });
      if (res.ok) {
        setShowSprintModal(false);
        setSprintForm({
          name: `Sprint ${projSprints.length + 2}`,
          goal: '',
          startDate: new Date().toISOString().slice(0, 10),
          endDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
          capacityPoints: '40',
        });
        await onRefresh();
      }
    } finally {
      setSavingSprint(false);
    }
  };

  const updateSprintStatus = async (sprintId: string, status: 'PLANNED' | 'ACTIVE' | 'COMPLETED') => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_SPRINT_STATUS', sprintId, status }),
    });
    await onRefresh();
  };

  const handleDropOnColumn = (colKey: string, e: React.DragEvent) => {
    e.preventDefault();
    setDragOverCol(null);
    const id = e.dataTransfer.getData('text/plain');
    if (id) {
      void onPatchWorkItem(id, {
        status: colKey,
        ...(currentSprint ? { sprintId: currentSprint.id } : {}),
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Scrum Command Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[11px] font-bold text-orange-700">
                <Flame className="h-3 w-3" /> SCRUM SPRINT ENGINE
              </span>
              {currentSprint && (
                <select
                  value={currentSprint.id}
                  onChange={(e) => setSelectedSprintId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-800"
                >
                  {projSprints.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.status})
                    </option>
                  ))}
                </select>
              )}
              {currentSprint && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    currentSprint.status === 'ACTIVE'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : currentSprint.status === 'COMPLETED'
                      ? 'bg-slate-100 text-slate-600'
                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                  }`}
                >
                  {currentSprint.status}
                </span>
              )}
            </div>
            <h3 className="text-base font-black text-slate-900">
              {currentSprint ? currentSprint.name : 'No Sprint Scheduled Yet'}
            </h3>
            <p className="text-xs text-slate-500">
              {currentSprint
                ? currentSprint.goal || `${fmtDate(currentSprint.startDate)} → ${fmtDate(currentSprint.endDate)}`
                : 'Create your first 2-week Sprint to pull issues from the Product Backlog and track Story Points & Velocity.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {currentSprint && currentSprint.status === 'PLANNED' && (
              <button
                type="button"
                onClick={() => updateSprintStatus(currentSprint.id, 'ACTIVE')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Play className="h-3.5 w-3.5" /> Start Sprint
              </button>
            )}
            {currentSprint && currentSprint.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => updateSprintStatus(currentSprint.id, 'COMPLETED')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Complete Sprint
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSprintModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" /> New Sprint
            </button>
            <button
              type="button"
              onClick={() => onOpenNewIssue({ sprintId: currentSprint?.id || '', status: 'TODO' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add Story / Task
            </button>
          </div>
        </div>

        {/* Sprint Metrics Strip */}
        {currentSprint && (
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-slate-100 pt-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Sprint Progress</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-lg font-black text-slate-900">{progressPct}%</span>
                <span className="text-[11px] font-semibold text-slate-500">
                  {completedPts}/{committedPts} pts
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full rounded-full bg-orange-600 transition-all" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Sprint Capacity</div>
              <div className="mt-1 text-lg font-black text-slate-900">
                {committedPts} <span className="text-xs font-semibold text-slate-500">/ {currentSprint.capacityPoints || 40} pts</span>
              </div>
              <div className={`mt-1 text-[10px] font-bold ${committedPts > (currentSprint.capacityPoints || 40) ? 'text-red-600' : 'text-emerald-700'}`}>
                {committedPts > (currentSprint.capacityPoints || 40) ? 'Overcommitted' : 'Within capacity'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Time Remaining</div>
              <div className="mt-1 text-lg font-black text-slate-900">
                {daysLeft === null ? '—' : daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d left`}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">Ends {fmtDate(currentSprint.endDate)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Sprint Issues</div>
              <div className="mt-1 text-lg font-black text-slate-900">{sprintItems.length}</div>
              <div className="mt-1 text-[10px] text-slate-500">
                {sprintItems.filter((w) => w.status === 'BLOCKED').length} blocked · {backlogItems.length} in backlog
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sub-View 1: Active Sprint Board */}
      {subView === 'primary' && (
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3">
          {SPRINT_BOARD_COLUMNS.map((col) => {
            const colItems = (currentSprint ? sprintItems : workItems).filter((w) => w.status === col.key);
            const colPts = colItems.reduce((s, w) => s + Number(w.storyPoints || 0), 0);
            return (
              <div
                key={col.key}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverCol(col.key);
                }}
                onDragLeave={() => setDragOverCol(null)}
                onDrop={(e) => handleDropOnColumn(col.key, e)}
                className={`rounded-2xl border bg-slate-50/80 p-3 min-h-[380px] flex flex-col transition ${
                  dragOverCol === col.key ? 'border-orange-400 bg-orange-50/40' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${col.accent}`} />
                    <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700">{col.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {colItems.length}
                    </span>
                    {colPts > 0 && (
                      <span className="text-[10px] font-bold text-slate-400">{colPts}p</span>
                    )}
                  </div>
                </div>
                <div className="space-y-2.5 flex-1">
                  {colItems.map((item) => (
                    <JiraIssueCard key={item.id} item={item} onSelect={onSelectWorkItem} onPatch={onPatchWorkItem} />
                  ))}
                  {colItems.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-[11px] text-slate-400">
                      Drop issue here
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenNewIssue({ status: col.key, sprintId: currentSprint?.id || '' })}
                  className="mt-3 w-full rounded-lg border border-dashed border-slate-300 py-1.5 text-[11px] font-semibold text-slate-500 hover:border-orange-300 hover:text-orange-700 hover:bg-white"
                >
                  + Add to {col.label}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Sub-View 2: Backlog & Sprint Planning */}
      {subView === 'secondary' && (
        <div className="space-y-4">
          {projSprints.map((sp) => {
            const spItems = workItems.filter((w) => w.sprintId === sp.id);
            const spPts = spItems.reduce((s, w) => s + Number(w.storyPoints || 0), 0);
            return (
              <div key={sp.id} className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-slate-900">{sp.name}</span>
                    <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {sp.status}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {fmtDate(sp.startDate)} → {fmtDate(sp.endDate)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                    <span>{spItems.length} issues</span>
                    <span className="rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] text-orange-700">
                      {spPts} / {sp.capacityPoints || 40} pts
                    </span>
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {spItems.length === 0 ? (
                    <div className="px-4 py-5 text-center text-xs text-slate-400">
                      No issues assigned to {sp.name} yet. Move items from the Product Backlog below.
                    </div>
                  ) : (
                    spItems.map((w) => (
                      <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0 cursor-pointer" onClick={() => onSelectWorkItem(w)}>
                          <IssueStatusIcon status={w.status} size={14} />
                          <span className="font-mono font-bold text-orange-700">{w.itemKey}</span>
                          <span className="font-semibold text-slate-900 truncate">{w.title}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <PriorityBars priority={w.priority} />
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            {w.storyPoints || 0} pts
                          </span>
                          <button
                            type="button"
                            onClick={() => void onPatchWorkItem(w.id, { sprintId: null })}
                            className="rounded border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                          >
                            Move to Backlog
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}

          {/* Product Backlog */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-slate-600" />
                <span className="text-xs font-black text-slate-900">Product Backlog ({backlogItems.length})</span>
              </div>
              <button
                type="button"
                onClick={() => onOpenNewIssue({ status: 'BACKLOG' })}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
              >
                <Plus className="h-3 w-3" /> Add Backlog Item
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {backlogItems.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-400">
                  Product Backlog is empty. Add stories, tasks, or bugs to plan your next sprint.
                </div>
              ) : (
                backlogItems.map((w) => (
                  <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0 cursor-pointer" onClick={() => onSelectWorkItem(w)}>
                      <IssueStatusIcon status={w.status} size={14} />
                      <span className="font-mono font-bold text-orange-700">{w.itemKey}</span>
                      <span className="font-semibold text-slate-900 truncate">{w.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <PriorityBars priority={w.priority} />
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        {w.storyPoints || 0} pts
                      </span>
                      {projSprints.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) void onPatchWorkItem(w.id, { sprintId: e.target.value, status: w.status === 'BACKLOG' ? 'TODO' : w.status });
                          }}
                          className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] font-bold text-orange-700"
                        >
                          <option value="">Assign to Sprint →</option>
                          {projSprints.map((sp) => (
                            <option key={sp.id} value={sp.id}>{sp.name}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sub-View 3: Velocity & Sprint Reports */}
      {subView === 'tertiary' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-black text-slate-900">Sprint Velocity &amp; Commitment Report</h4>
              <p className="text-xs text-slate-500">Committed vs Completed Story Points across all project sprints.</p>
            </div>
            <BarChart3 className="h-5 w-5 text-orange-600" />
          </div>
          {projSprints.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">
              Create and complete sprints to track team velocity over time.
            </div>
          ) : (
            <div className="space-y-3">
              {projSprints.map((sp) => {
                const spItems = workItems.filter((w) => w.sprintId === sp.id);
                const committed = spItems.reduce((s, w) => s + Number(w.storyPoints || 0), 0);
                const done = spItems.filter((w) => w.status === 'DONE').reduce((s, w) => s + Number(w.storyPoints || 0), 0);
                const maxScale = Math.max(committed, sp.capacityPoints || 40, 1);
                return (
                  <div key={sp.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900">{sp.name} <span className="text-slate-400 font-normal">({sp.status})</span></span>
                      <span className="font-mono font-bold text-slate-700">{done} / {committed} pts completed</span>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="w-20 font-semibold text-slate-500">Committed</span>
                        <div className="flex-1 h-2.5 rounded-full bg-slate-200 overflow-hidden">
                          <div className="h-full rounded-full bg-slate-500" style={{ width: `${Math.min(100, (committed / maxScale) * 100)}%` }} />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="w-20 font-semibold text-emerald-700">Completed</span>
                        <div className="flex-1 h-2.5 rounded-full bg-slate-200 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, (done / maxScale) * 100)}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* New Sprint Modal */}
      {showSprintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <form onSubmit={createSprint} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3">
            <h4 className="text-sm font-black text-slate-900">Create Scrum Sprint ({project.projectCode})</h4>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Sprint Name</label>
              <input
                required
                value={sprintForm.name}
                onChange={(e) => setSprintForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Sprint Goal</label>
              <input
                value={sprintForm.goal}
                onChange={(e) => setSprintForm((p) => ({ ...p, goal: e.target.value }))}
                placeholder="e.g. Ship v1 authentication & dashboard"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Start Date</label>
                <input
                  required
                  type="date"
                  value={sprintForm.startDate}
                  onChange={(e) => setSprintForm((p) => ({ ...p, startDate: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">End Date</label>
                <input
                  required
                  type="date"
                  value={sprintForm.endDate}
                  onChange={(e) => setSprintForm((p) => ({ ...p, endDate: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Capacity (Pts)</label>
                <input
                  type="number"
                  min={1}
                  value={sprintForm.capacityPoints}
                  onChange={(e) => setSprintForm((p) => ({ ...p, capacityPoints: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSprintModal(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={savingSprint} className="rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-white">
                {savingSprint ? 'Creating...' : 'Create Sprint'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. KANBAN WORKSPACE (Continuous Flow Board + WIP Limits + Quick Filters)
// ============================================================================
function KanbanWorkspace({
  project,
  workItems,
  subView,
  onSelectWorkItem,
  onPatchWorkItem,
  onOpenNewIssue,
}: MethodologyWorkspaceProps) {
  const storageKey = `bems_kanban_wip_${project.id}`;
  const [wipLimits, setWipLimits] = useState<Record<string, number>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) return JSON.parse(saved);
      } catch {}
    }
    return { TODO: 8, IN_PROGRESS: 4, IN_REVIEW: 3, QA_TESTING: 3 };
  });
  const [editingWip, setEditingWip] = useState(false);
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [blockedOnly, setBlockedOnly] = useState(false);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    return workItems.filter((w) => {
      if (blockedOnly && w.status !== 'BLOCKED') return false;
      if (priorityFilter !== 'ALL' && w.priority !== priorityFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!String(w.title || '').toLowerCase().includes(q) && !String(w.itemKey || '').toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [workItems, search, priorityFilter, blockedOnly]);

  const activeWipCount = workItems.filter((w) => ['IN_PROGRESS', 'IN_REVIEW', 'QA_TESTING'].includes(w.status)).length;
  const blockedCount = workItems.filter((w) => w.status === 'BLOCKED').length;
  const doneCount = workItems.filter((w) => w.status === 'DONE').length;

  const updateWipLimit = (colKey: string, val: number) => {
    const next = { ...wipLimits, [colKey]: Math.max(0, val) };
    setWipLimits(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  };

  return (
    <div className="space-y-4">
      {/* Kanban Flow Control Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
              <Kanban className="h-3 w-3" /> KANBAN CONTINUOUS FLOW
            </span>
            <span className="text-xs font-semibold text-slate-600">
              Active WIP: <strong className="text-slate-900">{activeWipCount}</strong> · Blocked:{' '}
              <strong className={blockedCount > 0 ? 'text-red-600' : 'text-slate-900'}>{blockedCount}</strong> · Throughput (Done):{' '}
              <strong className="text-emerald-700">{doneCount}</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingWip((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold ${
                editingWip ? 'border-orange-300 bg-orange-50 text-orange-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" /> WIP Limits
            </button>
            <button
              type="button"
              onClick={() => onOpenNewIssue({ status: 'TODO' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
            >
              <Plus className="h-3.5 w-3.5" /> New Card
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter cards by title or key..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
          <button
            type="button"
            onClick={() => setBlockedOnly((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
              blockedOnly ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            Blocked Only ({blockedCount})
          </button>
        </div>

        {editingWip && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-orange-200 bg-orange-50/40 p-3">
            {BOARD_COLUMNS.filter((c) => c.key !== 'BACKLOG' && c.key !== 'DONE').map((col) => (
              <div key={col.key} className="flex items-center justify-between gap-2 bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                <span className="text-[11px] font-bold text-slate-700">{col.label}</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={wipLimits[col.key] ?? col.defaultWip}
                  onChange={(e) => updateWipLimit(col.key, Number(e.target.value))}
                  className="w-12 rounded border border-slate-200 px-1.5 py-0.5 text-xs font-bold text-right"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Kanban Columns */}
      {subView === 'primary' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {BOARD_COLUMNS.map((col) => {
            const colItems = filteredItems.filter((w) => w.status === col.key);
            const limit = wipLimits[col.key] ?? col.defaultWip;
            const exceeded = limit > 0 && colItems.length > limit;
            return (
              <div
                key={col.key}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverCol(col.key);
                }}
                onDragLeave={() => setDragOverCol(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  const id = e.dataTransfer.getData('text/plain');
                  if (id) void onPatchWorkItem(id, { status: col.key });
                }}
                className={`rounded-2xl border p-3 min-h-[420px] flex flex-col transition ${
                  exceeded
                    ? 'border-red-300 bg-red-50/40'
                    : dragOverCol === col.key
                    ? 'border-orange-400 bg-orange-50/40'
                    : 'border-slate-200 bg-slate-50/80'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`h-2 w-2 rounded-full shrink-0 ${exceeded ? 'bg-red-600' : col.accent}`} />
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-700 truncate">
                      {col.label}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      exceeded
                        ? 'bg-red-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    {colItems.length}{limit > 0 ? `/${limit}` : ''}
                  </span>
                </div>
                {exceeded && (
                  <div className="mb-2 rounded-lg bg-red-100 px-2 py-1 text-[10px] font-bold text-red-700">
                    WIP limit exceeded — finish before pulling more
                  </div>
                )}
                <div className="space-y-2.5 flex-1">
                  {colItems.map((item) => (
                    <JiraIssueCard key={item.id} item={item} onSelect={onSelectWorkItem} onPatch={onPatchWorkItem} />
                  ))}
                  {colItems.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-[11px] text-slate-400">
                      Empty column
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenNewIssue({ status: col.key })}
                  className="mt-3 w-full rounded-lg border border-dashed border-slate-300 py-1.5 text-[11px] font-semibold text-slate-500 hover:border-orange-300 hover:text-orange-700 hover:bg-white"
                >
                  + Add
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <DeliverablesTable items={filteredItems} onSelect={onSelectWorkItem} onPatch={onPatchWorkItem} />
      )}
    </div>
  );
}

// ============================================================================
// 3. AGILE WORKSPACE (Iterative Releases + Feature Lanes + Lightweight Board)
// ============================================================================
function AgileWorkspace({
  project,
  workItems,
  releases,
  subView,
  onSelectWorkItem,
  onPatchWorkItem,
  onOpenNewIssue,
}: MethodologyWorkspaceProps) {
  const projReleases = useMemo(
    () => releases.filter((r) => !r.projectId || r.projectId === project.id),
    [releases, project.id]
  );
  const doneCount = workItems.filter((w) => w.status === 'DONE').length;
  const pct = workItems.length > 0 ? Math.round((doneCount / workItems.length) * 100) : 0;

  const groupedByType = useMemo(() => {
    const groups: Record<string, any[]> = { EPIC: [], FEATURE: [], STORY: [], TASK: [], BUG: [] };
    workItems.forEach((w) => {
      const k = String(w.itemType || 'TASK').toUpperCase();
      if (!groups[k]) groups[k] = [];
      groups[k].push(w);
    });
    return groups;
  }, [workItems]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
              <Sparkles className="h-3 w-3" /> AGILE ITERATIVE DELIVERY
            </span>
            <h3 className="text-base font-black text-slate-900 mt-1">Feature &amp; Release Delivery Stream</h3>
            <p className="text-xs text-slate-500">
              Lightweight iterative delivery focused on Epics, User Stories, and Releases without rigid Scrum ceremony overhead.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-lg font-black text-slate-900">{pct}%</div>
              <div className="text-[10px] font-semibold text-slate-500">{doneCount}/{workItems.length} delivered</div>
            </div>
            <button
              type="button"
              onClick={() => onOpenNewIssue({ status: 'TODO' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add Story / Feature
            </button>
          </div>
        </div>

        {/* Releases Strip */}
        {projReleases.length > 0 && (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 border-t border-slate-100 pt-4">
            {projReleases.map((rel) => (
              <div key={rel.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-xs font-black text-slate-900">
                    <Rocket className="h-3.5 w-3.5 text-orange-600" /> {rel.version || rel.name}
                  </span>
                  <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                    {rel.status}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">Target: {fmtDate(rel.releaseDate || rel.targetDate)}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {subView === 'primary' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.entries(groupedByType).map(([type, items]) => {
            if (items.length === 0 && !['EPIC', 'STORY', 'TASK', 'BUG'].includes(type)) return null;
            const typeDone = items.filter((i) => i.status === 'DONE').length;
            return (
              <div key={type} className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                  <span className={`rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase ${ISSUE_TYPE_STYLE[type] || ISSUE_TYPE_STYLE.TASK}`}>
                    {type}S ({items.length})
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500">{typeDone} done</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {items.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-400">No {type.toLowerCase()}s yet.</div>
                  ) : (
                    items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50 text-xs">
                        <div className="flex items-center gap-2 min-w-0 cursor-pointer" onClick={() => onSelectWorkItem(item)}>
                          <IssueStatusIcon status={item.status} size={13} />
                          <span className="font-mono font-bold text-orange-700">{item.itemKey}</span>
                          <span className="font-semibold text-slate-900 truncate">{item.title}</span>
                        </div>
                        <select
                          value={item.status}
                          onChange={(e) => void onPatchWorkItem(item.id, { status: e.target.value })}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                        >
                          {['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'QA_TESTING', 'BLOCKED', 'DONE'].map((st) => (
                            <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                          ))}
                        </select>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <DeliverablesTable items={workItems} onSelect={onSelectWorkItem} onPatch={onPatchWorkItem} />
      )}
    </div>
  );
}

// ============================================================================
// 4. WATERFALL WORKSPACE (Sequential Stage-Gates + Gantt Schedule + Blockers)
// ============================================================================
function WaterfallWorkspace({
  project,
  workItems,
  milestones,
  depEdges,
  subView,
  onSelectWorkItem,
  onPatchWorkItem,
  onOpenNewIssue,
  onRefresh,
}: MethodologyWorkspaceProps) {
  const projMilestones = useMemo(
    () =>
      milestones
        .filter((m) => m.projectId === project.id)
        .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999'))),
    [milestones, project.id]
  );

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

  const createPhase = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPhase(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_MILESTONE',
          projectId: project.id,
          ...phaseForm,
          weightPercent: Number(phaseForm.weightPercent || 25),
        }),
      });
      if (res.ok) {
        setShowPhaseModal(false);
        setPhaseForm({
          title: '',
          dueDate: project.targetDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
          weightPercent: '25',
          deliverablesSummary: '',
        });
        await onRefresh();
      }
    } finally {
      setSavingPhase(false);
    }
  };

  const advanceGate = async (milestoneId: string, status: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_MILESTONE_STATUS', milestoneId, status }),
    });
    await onRefresh();
  };

  return (
    <div className="space-y-4">
      {/* Waterfall Stage-Gate Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
              <ShieldCheck className="h-3 w-3" /> WATERFALL STAGE-GATE &amp; GANTT
            </span>
            <h3 className="text-base font-black text-slate-900 mt-1">Sequential Phase Gates &amp; Baseline Schedule</h3>
            <p className="text-xs text-slate-500">
              Baseline: {fmtDate(project.startDate)} → {fmtDate(project.targetDate)} · Weighted Gate Completion: <strong>{weightedPct}%</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPhaseModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" /> Add Phase / Stage-Gate
            </button>
            <button
              type="button"
              onClick={() => onOpenNewIssue({ status: 'TODO' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add Deliverable
            </button>
          </div>
        </div>

        {/* Horizontal Sequential Stage-Gate Pipeline */}
        {projMilestones.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
            <p className="text-xs font-semibold text-slate-700">No Waterfall Phases / Stage-Gates defined yet.</p>
            <p className="text-[11px] text-slate-500 mt-1">
              Click <strong>+ Add Phase / Stage-Gate</strong> to establish Phase 1 (Requirements), Phase 2 (Design/Procurement), Phase 3 (Execution), Phase 4 (Sign-off).
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {projMilestones.map((m, idx) => {
              const linked = workItems.filter((w) => w.milestoneId === m.id);
              const linkedDone = linked.filter((w) => w.status === 'DONE').length;
              const isComplete = m.status === 'COMPLETED';
              return (
                <div
                  key={m.id}
                  className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                    isComplete ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                        Gate {idx + 1} · {m.weightPercent}%
                      </span>
                      <select
                        value={m.status}
                        onChange={(e) => void advanceGate(m.id, e.target.value)}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          MILESTONE_STATUS_STYLE[m.status] || MILESTONE_STATUS_STYLE.NOT_STARTED
                        }`}
                      >
                        {['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'DELAYED'].map((st) => (
                          <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                        ))}
                      </select>
                    </div>
                    <h4 className="text-xs font-black text-slate-900 mt-1.5">{m.title}</h4>
                    {m.deliverablesSummary && (
                      <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{m.deliverablesSummary}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200/70 pt-2 text-[10px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" /> {fmtDate(m.dueDate)}
                    </span>
                    <span className="font-bold text-slate-700">
                      {linkedDone}/{linked.length} deliverables
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Gantt / Schedule Timeline Table or Deliverables Register */}
      {subView === 'primary' ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
              <span className="text-xs font-black text-slate-900">Phase &amp; Deliverable Gantt Schedule</span>
              <span className="text-[11px] text-slate-500">
                Window: {fmtDate(project.startDate)} → {fmtDate(project.targetDate)}
              </span>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/50 text-[10px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-4 w-64">Deliverable / Task</th>
                  <th className="py-2.5 px-3 w-32">Status</th>
                  <th className="py-2.5 px-3 w-28">Due Date</th>
                  <th className="py-2.5 px-4">Timeline Progress Bar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      No deliverables scheduled yet. Click &ldquo;+ Add Deliverable&rdquo; above.
                    </td>
                  </tr>
                ) : (
                  workItems.map((w) => {
                    const pct =
                      w.status === 'DONE'
                        ? 100
                        : w.status === 'QA_TESTING'
                        ? 85
                        : w.status === 'IN_REVIEW'
                        ? 70
                        : w.status === 'IN_PROGRESS'
                        ? 45
                        : w.status === 'TODO'
                        ? 15
                        : 5;
                    return (
                      <tr key={w.id} className="hover:bg-slate-50">
                        <td onClick={() => onSelectWorkItem(w)} className="py-2.5 px-4 cursor-pointer">
                          <div className="font-mono text-[10px] font-bold text-orange-700">{w.itemKey}</div>
                          <div className="font-semibold text-slate-900">{w.title}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={w.status}
                            onChange={(e) => void onPatchWorkItem(w.id, { status: e.target.value })}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700"
                          >
                            {['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'QA_TESTING', 'BLOCKED', 'DONE'].map((st) => (
                              <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{fmtDate(w.dueDate)}</td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  w.status === 'DONE'
                                    ? 'bg-emerald-600'
                                    : w.status === 'BLOCKED'
                                    ? 'bg-red-500'
                                    : 'bg-orange-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-bold text-slate-500 w-8 text-right">{pct}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Critical Path Blockers Strip */}
          {depEdges.length > 0 && (
            <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-black text-red-800">
                <GitBranch className="h-4 w-4" /> Critical-Path Dependencies ({depEdges.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {depEdges.map((edge, idx) => (
                  <div key={idx} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800">
                    <span className="font-mono font-bold text-orange-700">{edge.fromKey}</span>
                    <ArrowRight className="h-3 w-3 text-red-500" />
                    <span className="font-mono font-bold text-slate-700">{edge.toKey}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <DeliverablesTable items={workItems} onSelect={onSelectWorkItem} onPatch={onPatchWorkItem} />
      )}

      {/* Add Phase Modal */}
      {showPhaseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <form onSubmit={createPhase} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3">
            <h4 className="text-sm font-black text-slate-900">Add Waterfall Phase / Stage-Gate</h4>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Phase / Gate Title</label>
              <input
                required
                value={phaseForm.title}
                onChange={(e) => setPhaseForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Phase 1: Site Survey & Technical Sign-Off"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Target Gate Date</label>
                <input
                  type="date"
                  value={phaseForm.dueDate}
                  onChange={(e) => setPhaseForm((p) => ({ ...p, dueDate: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Weight (%)</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={phaseForm.weightPercent}
                  onChange={(e) => setPhaseForm((p) => ({ ...p, weightPercent: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Gate Exit Criteria / Deliverables</label>
              <textarea
                rows={2}
                value={phaseForm.deliverablesSummary}
                onChange={(e) => setPhaseForm((p) => ({ ...p, deliverablesSummary: e.target.value }))}
                placeholder="What must be approved before entering the next phase?"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowPhaseModal(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={savingPhase} className="rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-white">
                {savingPhase ? 'Adding...' : 'Create Stage-Gate'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 5. HYBRID WORKSPACE (Executive Waterfall Stage-Gates + Agile Execution Board)
// ============================================================================
function HybridWorkspace(props: MethodologyWorkspaceProps) {
  const projMilestones = useMemo(
    () => props.milestones.filter((m) => m.projectId === props.project.id),
    [props.milestones, props.project.id]
  );

  return (
    <div className="space-y-4">
      {/* Executive Stage-Gate Summary Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 border border-purple-200 px-2.5 py-0.5 text-[11px] font-bold text-purple-700">
              <Flag className="h-3 w-3" /> HYBRID DUAL-TRACK
            </span>
            <span className="text-xs font-semibold text-slate-600">
              Executive Waterfall Stage-Gates ({projMilestones.length}) + Agile Sprint/Board Delivery
            </span>
          </div>
        </div>
        {projMilestones.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {projMilestones.map((m, idx) => (
              <div key={m.id} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-slate-400">GATE {idx + 1} · {m.weightPercent}%</div>
                  <div className="font-bold text-slate-900 truncate">{m.title}</div>
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${MILESTONE_STATUS_STYLE[m.status] || MILESTONE_STATUS_STYLE.NOT_STARTED}`}>
                  {m.status.replace(/_/g, ' ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Agile / Scrum Execution Track underneath */}
      {props.subView === 'primary' ? (
        <KanbanWorkspace {...props} subView="primary" />
      ) : (
        <ScrumWorkspace {...props} subView="secondary" />
      )}
    </div>
  );
}

// Shared Deliverables / Issues Table
function DeliverablesTable({
  items,
  onSelect,
  onPatch,
}: {
  items: any[];
  onSelect: (item: any) => void;
  onPatch: (id: string, patch: Record<string, any>) => Promise<void>;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
            <th className="py-2.5 px-4">Key</th>
            <th className="py-2.5 px-4">Title</th>
            <th className="py-2.5 px-4">Type</th>
            <th className="py-2.5 px-4">Status</th>
            <th className="py-2.5 px-4">Priority</th>
            <th className="py-2.5 px-4">Assignee</th>
            <th className="py-2.5 px-4">Due</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.length === 0 ? (
            <tr>
              <td colSpan={7} className="py-8 text-center text-slate-400">
                No work items in this project yet.
              </td>
            </tr>
          ) : (
            items.map((w) => (
              <tr key={w.id} className="hover:bg-slate-50">
                <td onClick={() => onSelect(w)} className="py-2.5 px-4 font-mono font-bold text-orange-700 cursor-pointer">
                  {w.itemKey}
                </td>
                <td onClick={() => onSelect(w)} className="py-2.5 px-4 font-semibold text-slate-900 cursor-pointer">
                  {w.title}
                </td>
                <td className="py-2.5 px-4">
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${ISSUE_TYPE_STYLE[String(w.itemType || 'TASK').toUpperCase()] || ISSUE_TYPE_STYLE.TASK}`}>
                    {w.itemType || 'TASK'}
                  </span>
                </td>
                <td className="py-2.5 px-4">
                  <div className="inline-flex items-center gap-1.5">
                    <IssueStatusIcon status={w.status} size={13} />
                    <select
                      value={w.status}
                      onChange={(e) => void onPatch(w.id, { status: e.target.value })}
                      className="bg-transparent text-xs font-semibold"
                    >
                      {['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'QA_TESTING', 'BLOCKED', 'DONE'].map((s) => (
                        <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                      ))}
                    </select>
                  </div>
                </td>
                <td className="py-2.5 px-4">
                  <PriorityBars priority={w.priority} />
                </td>
                <td className="py-2.5 px-4 text-slate-700">{w.assignee?.legalName || 'Unassigned'}</td>
                <td className="py-2.5 px-4 text-slate-500">{fmtDate(w.dueDate)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

// ============================================================================
// MAIN DISPATCHER
// ============================================================================
export function getMethodologyTabs(methodology: string, counts: { issues: number; sprints: number; milestones: number }) {
  const m = String(methodology || 'SCRUM').toUpperCase() as MethodologyKey;
  if (m === 'SCRUM') {
    return [
      { id: 'primary', label: `Active Sprint Board`, icon: Flame },
      { id: 'secondary', label: `Backlog & Planning (${counts.issues})`, icon: Layers },
      { id: 'tertiary', label: `Velocity (${counts.sprints})`, icon: BarChart3 },
    ];
  }
  if (m === 'KANBAN') {
    return [
      { id: 'primary', label: `Kanban Board · WIP (${counts.issues})`, icon: Kanban },
      { id: 'secondary', label: `Flow Table`, icon: Layers },
    ];
  }
  if (m === 'AGILE') {
    return [
      { id: 'primary', label: `Iterative Delivery (${counts.issues})`, icon: Sparkles },
      { id: 'secondary', label: `Product Backlog`, icon: Layers },
    ];
  }
  if (m === 'WATERFALL') {
    return [
      { id: 'primary', label: `Stage-Gates & Gantt (${counts.milestones})`, icon: ShieldCheck },
      { id: 'secondary', label: `Deliverables Register (${counts.issues})`, icon: Clock },
    ];
  }
  return [
    { id: 'primary', label: `Hybrid Dual-Track (${counts.issues})`, icon: Flag },
    { id: 'secondary', label: `Backlog & Sprints`, icon: Layers },
  ];
}

export default function ProjectMethodologyWorkspace(props: MethodologyWorkspaceProps) {
  const m = String(props.project?.methodology || 'SCRUM').toUpperCase() as MethodologyKey;
  if (m === 'SCRUM') return <ScrumWorkspace {...props} />;
  if (m === 'KANBAN') return <KanbanWorkspace {...props} />;
  if (m === 'AGILE') return <AgileWorkspace {...props} />;
  if (m === 'WATERFALL') return <WaterfallWorkspace {...props} />;
  return <HybridWorkspace {...props} />;
}
