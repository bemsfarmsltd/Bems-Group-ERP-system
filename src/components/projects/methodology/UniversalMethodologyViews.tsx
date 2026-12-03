'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Trash2,
  GanttChart,
} from 'lucide-react';
import { AssigneeAvatarChip, IssueStatusIcon, PriorityBars } from '../pmUiPrimitives';
import { ISSUE_TYPE_STYLE, postProjectAction } from './types';
import { hasProjectAction, type ProjectActorLike } from '@/lib/projects/project-permissions';

function addDaysIso(iso: string, days: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().split('T')[0];
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

/* ============================================================================
   1. INTERACTIVE DRAG-AND-DROP MONTH / WEEK CALENDAR VIEW (Per Project)
   ============================================================================ */
export function ProjectInteractiveCalendarView({
  project,
  workItems,
  onSelectWorkItem,
  onPatchWorkItem,
  onOpenNewIssue,
}: {
  project: any;
  workItems: any[];
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onOpenNewIssue?: (defaults?: { status?: string; dueDate?: string }) => void;
}) {
  const [calMode, setCalMode] = useState<'month' | 'week'>('month');
  const [calCursor, setCalCursor] = useState<Date>(() => new Date());
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const calendarDays = useMemo(() => {
    const year = calCursor.getFullYear();
    const month = calCursor.getMonth();
    if (calMode === 'week') {
      const start = new Date(calCursor);
      start.setDate(start.getDate() - start.getDay());
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const start = new Date(year, month, 1 - startOffset);
    return Array.from({ length: 35 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [calCursor, calMode]);

  const todayIso = new Date().toISOString().split('T')[0];
  const unscheduledItems = useMemo(() => workItems.filter((w) => !w.dueDate), [workItems]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarIcon className="h-4 w-4 text-orange-600" />
          <button
            type="button"
            onClick={() => {
              const d = new Date(calCursor);
              d.setDate(d.getDate() - (calMode === 'week' ? 7 : 30));
              setCalCursor(d);
            }}
            className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCalCursor(new Date())}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => {
              const d = new Date(calCursor);
              d.setDate(d.getDate() + (calMode === 'week' ? 7 : 30));
              setCalCursor(d);
            }}
            className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="ml-2 text-sm font-black text-slate-900">
            {calCursor.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
          </span>
          <span className="text-[11px] text-slate-500 ml-2">
            Drag any issue onto a date cell to reschedule, or click <strong>+</strong> on any date to create an issue due that day.
          </span>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          {(['month', 'week'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setCalMode(m)}
              className={`rounded-md px-3 py-1 text-xs font-bold capitalize ${
                calMode === m ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Unscheduled Drawer Strip so user can drag unscheduled tasks onto calendar dates */}
      {unscheduledItems.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-extrabold uppercase text-slate-500 mr-1">
            Unscheduled Issues ({unscheduledItems.length} — drag onto a calendar day):
          </span>
          {unscheduledItems.slice(0, 12).map((w) => (
            <div
              key={w.id}
              draggable
              onDragStart={() => setDraggedId(w.id)}
              onClick={() => onSelectWorkItem(w)}
              className="cursor-grab rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-800 hover:border-orange-300 inline-flex items-center gap-1 shadow-2xs"
            >
              <span className="font-mono text-orange-600">{w.itemKey}</span>
              <span className="truncate max-w-[140px]">{w.title}</span>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-7 gap-px rounded-xl border border-slate-200 bg-slate-200 overflow-hidden">
        {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((day) => (
          <div key={day} className="bg-slate-50 py-2 px-2.5 text-[10px] font-extrabold uppercase text-slate-500">
            {day}
          </div>
        ))}
        {calendarDays.map((d) => {
          const iso = d.toISOString().split('T')[0];
          const dayItems = workItems.filter((w) => w.dueDate === iso);
          const isToday = iso === todayIso;
          return (
            <div
              key={iso}
              onDragOver={(e) => e.preventDefault()}
              onDrop={async () => {
                if (!draggedId) return;
                const id = draggedId;
                setDraggedId(null);
                await onPatchWorkItem(id, { dueDate: iso });
              }}
              className={`min-h-[116px] bg-white p-2 flex flex-col gap-1 transition hover:bg-slate-50/50 ${
                isToday ? 'ring-2 ring-inset ring-orange-500 bg-orange-50/20' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-black ${isToday ? 'text-orange-600' : 'text-slate-600'}`}>
                  {d.getDate()}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenNewIssue?.({ dueDate: iso })}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-orange-600"
                  title={`Add issue to ${project.title} due ${iso}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-1 overflow-y-auto max-h-[88px]">
                {dayItems.map((w) => {
                  const typeKey = String(w.itemType || 'TASK').toUpperCase();
                  return (
                    <div
                      key={w.id}
                      draggable
                      onDragStart={() => setDraggedId(w.id)}
                      onClick={() => onSelectWorkItem(w)}
                      className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-bold text-slate-800 hover:border-orange-300 truncate flex items-center gap-1 shadow-2xs"
                    >
                      <IssueStatusIcon status={w.status} size={11} />
                      <span className="font-mono text-orange-700">{w.itemKey}</span>
                      <span
                        className={`rounded px-1 text-[8px] font-extrabold ${
                          ISSUE_TYPE_STYLE[typeKey] || ISSUE_TYPE_STYLE.TASK
                        }`}
                      >
                        {typeKey}
                      </span>
                      <span className="truncate">{w.title}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   2. INTERACTIVE DRAG-TO-SHIFT & DRAG-EDGES-TO-RESIZE TIMELINE / ROADMAP VIEW
   ============================================================================ */
export function ProjectDraggableTimelineView({
  project,
  workItems,
  milestones,
  onSelectWorkItem,
  onPatchWorkItem,
}: {
  project: any;
  workItems: any[];
  milestones: any[];
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
}) {
  const [zoom, setZoom] = useState<'week' | 'month' | 'quarter'>('month');
  const [windowStart, setWindowStart] = useState<Date>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 10);
    return d;
  });
  const [dragState, setDragState] = useState<{
    itemId: string;
    mode: 'move' | 'resize-left' | 'resize-right';
    originX: number;
    containerW: number;
    origStart: string;
    origEnd: string;
    deltaDays: number;
  } | null>(null);

  const totalDays = zoom === 'week' ? 28 : zoom === 'month' ? 75 : 160;
  const startMs = windowStart.getTime();
  const endMs = startMs + totalDays * 86400000;
  const todayPct = ((Date.now() - startMs) / (endMs - startMs)) * 100;

  const tickLabels = useMemo(() => {
    const count = 6;
    const stepDays = Math.floor(totalDays / count);
    return Array.from({ length: count }, (_, i) => {
      const d = new Date(startMs + i * stepDays * 86400000);
      return {
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        pct: (i / count) * 100,
      };
    });
  }, [startMs, totalDays]);

  const startBarDrag = (
    e: React.PointerEvent,
    itemId: string,
    mode: 'move' | 'resize-left' | 'resize-right',
    origStart: string,
    origEnd: string
  ) => {
    e.stopPropagation();
    const track = (e.currentTarget as HTMLElement).closest('.gantt-track') as HTMLElement | null;
    const containerW = track?.getBoundingClientRect().width || 600;
    const originX = e.clientX;
    setDragState({ itemId, mode, originX, containerW, origStart, origEnd, deltaDays: 0 });

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - originX;
      const days = Math.round((dx / containerW) * totalDays);
      setDragState((prev) => (prev ? { ...prev, deltaDays: days } : null));
    };

    const onUp = async (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const dx = ev.clientX - originX;
      const days = Math.round((dx / containerW) * totalDays);
      setDragState(null);
      if (days === 0) return;
      if (mode === 'move') {
        await onPatchWorkItem(itemId, {
          startDate: addDaysIso(origStart, days),
          dueDate: addDaysIso(origEnd, days),
        });
      } else if (mode === 'resize-left') {
        await onPatchWorkItem(itemId, { startDate: addDaysIso(origStart, days) });
      } else {
        await onPatchWorkItem(itemId, { dueDate: addDaysIso(origEnd, days) });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const projMilestones = useMemo(
    () => milestones.filter((m) => m.projectId === project.id),
    [milestones, project.id]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center gap-2">
          <GanttChart className="h-4 w-4 text-orange-600" />
          <div>
            <h3 className="text-sm font-black text-slate-900">
              Interactive Timeline &amp; Roadmap — {project.projectCode} · {project.title}
            </h3>
            <p className="text-[11px] text-slate-500">
              Drag any bar horizontally to shift start &amp; due dates, or drag the left/right edges to resize duration.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const d = new Date(windowStart);
              d.setDate(d.getDate() - 14);
              setWindowStart(d);
            }}
            className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const d = new Date();
              d.setDate(d.getDate() - 10);
              setWindowStart(d);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => {
              const d = new Date(windowStart);
              d.setDate(d.getDate() + 14);
              setWindowStart(d);
            }}
            className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 ml-1">
            {(['week', 'month', 'quarter'] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoom(z)}
                className={`rounded-md px-2.5 py-1 text-xs font-bold capitalize ${
                  zoom === z ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {z}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-x-auto">
        <div className="min-w-[920px]">
          <div className="grid grid-cols-12 border-b border-slate-200 bg-slate-50 text-[10px] font-extrabold uppercase text-slate-500">
            <div className="col-span-4 px-4 py-2.5 border-r border-slate-200">Issue / Deliverable &amp; Dates</div>
            <div className="col-span-8 relative px-4 py-2.5">
              <div className="relative h-4">
                {tickLabels.map((t) => (
                  <span key={t.label} style={{ left: `${t.pct}%` }} className="absolute top-0">
                    {t.label}
                  </span>
                ))}
                {todayPct >= 0 && todayPct <= 100 && (
                  <span
                    style={{ left: `${todayPct}%` }}
                    className="absolute -top-0.5 -translate-x-1/2 rounded bg-orange-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white"
                  >
                    TODAY
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {workItems.map((w, idx) => {
              const rawStart =
                w.startDate || w.createdAt?.split('T')[0] || addDaysIso(new Date().toISOString().split('T')[0], idx * 2);
              const rawEnd = w.dueDate || addDaysIso(rawStart, Math.max(3, (Number(w.storyPoints) || 3) * 2));
              const activeDrag = dragState && dragState.itemId === w.id ? dragState : null;
              const itemStart =
                activeDrag && (activeDrag.mode === 'move' || activeDrag.mode === 'resize-left')
                  ? addDaysIso(rawStart, activeDrag.deltaDays)
                  : rawStart;
              const itemEnd =
                activeDrag && (activeDrag.mode === 'move' || activeDrag.mode === 'resize-right')
                  ? addDaysIso(rawEnd, activeDrag.deltaDays)
                  : rawEnd;

              const sMs = new Date(itemStart).getTime();
              const eMs = Math.max(sMs + 86400000, new Date(itemEnd).getTime());
              const rawLeft = ((sMs - startMs) / (endMs - startMs)) * 100;
              const rawRight = ((eMs - startMs) / (endMs - startMs)) * 100;
              const leftPct = Math.max(0, Math.min(94, rawLeft));
              const widthPct = Math.max(5, Math.min(100 - leftPct, rawRight - leftPct));
              const isDone = ['DONE', 'ACCEPTED'].includes(w.status);

              return (
                <div key={w.id} className="grid grid-cols-12 items-center hover:bg-slate-50/70">
                  <div className="col-span-4 px-4 py-2.5 border-r border-slate-200 space-y-1">
                    <div
                      onClick={() => onSelectWorkItem(w)}
                      className="flex items-center gap-1.5 min-w-0 cursor-pointer hover:text-orange-600"
                    >
                      <PriorityBars priority={w.priority} />
                      <span className="font-mono text-[11px] font-black text-orange-700 shrink-0">{w.itemKey}</span>
                      <span className="text-xs font-bold text-slate-900 truncate">{w.title}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                      <input
                        type="date"
                        value={itemStart}
                        onChange={(e) => void onPatchWorkItem(w.id, { startDate: e.target.value })}
                        className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px]"
                      />
                      <span>→</span>
                      <input
                        type="date"
                        value={itemEnd}
                        onChange={(e) => void onPatchWorkItem(w.id, { dueDate: e.target.value })}
                        className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px]"
                      />
                    </div>
                  </div>

                  <div className="col-span-8 relative px-4 py-4">
                    {todayPct >= 0 && todayPct <= 100 && (
                      <div
                        style={{ left: `${todayPct}%` }}
                        className="absolute top-0 bottom-0 w-px bg-orange-400/70 pointer-events-none"
                      />
                    )}
                    <div className="gantt-track relative h-7 w-full rounded-lg bg-slate-100/80 select-none">
                      <div
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        onPointerDown={(e) => startBarDrag(e, w.id, 'move', rawStart, rawEnd)}
                        title="Drag bar to shift dates, or drag edges to resize"
                        className={`group absolute top-1 bottom-1 rounded-md border px-2 flex items-center justify-between gap-2 shadow-2xs cursor-grab active:cursor-grabbing ${
                          isDone
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : 'border-orange-300 bg-orange-50 text-orange-900'
                        }`}
                      >
                        <span
                          onPointerDown={(e) => startBarDrag(e, w.id, 'resize-left', rawStart, rawEnd)}
                          className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize rounded-l-md hover:bg-orange-500"
                          title="Drag left edge to change start date"
                        />
                        <span className="text-[10px] font-bold truncate pl-1">
                          {w.itemKey} · {w.title} ({isDone ? '100%' : w.status.replace(/_/g, ' ')})
                        </span>
                        {w.assignee?.legalName && (
                          <div className="shrink-0 pr-1">
                            <AssigneeAvatarChip name={w.assignee.legalName} size={17} />
                          </div>
                        )}
                        <span
                          onPointerDown={(e) => startBarDrag(e, w.id, 'resize-right', rawStart, rawEnd)}
                          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize rounded-r-md hover:bg-orange-500"
                          title="Drag right edge to change due date"
                        />
                      </div>

                      {projMilestones.map((m) => {
                        if (!m.dueDate) return null;
                        const mPct = ((new Date(m.dueDate).getTime() - startMs) / (endMs - startMs)) * 100;
                        if (mPct < 0 || mPct > 100) return null;
                        return (
                          <div
                            key={m.id}
                            style={{ left: `${mPct}%` }}
                            title={`Stage Gate / Milestone: ${m.title} (${m.dueDate})`}
                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3 w-3 rotate-45 border border-slate-800 bg-amber-400"
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   3. SPLIT-SCREEN DRAG-INTO-SPRINT / CYCLE PLANNER + ISSUE BLUEPRINTS STUDIO
   ============================================================================ */
export function ProjectSplitCycleAndBlueprintsView({
  project,
  sprints,
  workItems,
  actorPermissions,
  onSelectWorkItem,
  onPatchWorkItem,
  onRefresh,
}: {
  project: any;
  sprints: any[];
  workItems: any[];
  actorPermissions?: ProjectActorLike | null;
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  const canManageSprints =
    !actorPermissions || hasProjectAction(actorPermissions, 'issues', 'manage_sprints_milestones');
  const [selectedSprintId, setSelectedSprintId] = useState<string>(
    sprints.find((s) => s.status === 'ACTIVE')?.id || sprints[0]?.id || ''
  );
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [showNewSprint, setShowNewSprint] = useState(false);
  const [sprintForm, setSprintForm] = useState({
    name: `Sprint ${sprints.length + 1}`,
    goal: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: addDaysIso(new Date().toISOString().split('T')[0], 14),
    capacityPoints: 40,
  });

  // Issue Blueprints state
  const [templates, setTemplates] = useState<any[]>([]);
  const [bpForm, setBpForm] = useState({
    name: '',
    defaultPriority: 'HIGH',
    subtasksText: 'Finalize specification & user story\nImplement core API & validation\nRun QA regression & peer review',
  });
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    fetch('/api/projects/templates')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.templates) setTemplates(j.templates);
      })
      .catch(() => {});
  }, []);

  const activeSprint = sprints.find((s) => s.id === selectedSprintId) || sprints[0] || null;
  const backlogItems = useMemo(
    () => workItems.filter((w) => !w.sprintId && w.status !== 'ARCHIVED'),
    [workItems]
  );
  const cycleItems = useMemo(
    () => (activeSprint ? workItems.filter((w) => w.sprintId === activeSprint.id) : []),
    [workItems, activeSprint]
  );

  const committedPts = cycleItems.reduce((s, w) => s + (Number(w.storyPoints) || 3), 0);
  const completedPts = cycleItems
    .filter((w) => ['DONE', 'ACCEPTED'].includes(w.status))
    .reduce((s, w) => s + (Number(w.storyPoints) || 3), 0);
  const capacity = activeSprint?.capacityPoints || 40;

  const handleCreateSprint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sprintForm.name.trim()) return;
    setBusy(true);
    try {
      const res = await postProjectAction({
        action: 'CREATE_SPRINT',
        projectId: project.id,
        organizationId: project.organizationId,
        ...sprintForm,
      });
      setShowNewSprint(false);
      await onRefresh();
      if (res?.sprint?.id) setSelectedSprintId(res.sprint.id);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBlueprint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bpForm.name.trim()) return;
    setBusy(true);
    try {
      const res = await fetch('/api/projects/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizationId: project.organizationId,
          name: bpForm.name.trim(),
          projectType: project.projectType || 'SOFTWARE',
          defaultPriority: bpForm.defaultPriority,
          subtasks: bpForm.subtasksText
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean),
        }),
      });
      const json = await res.json();
      if (json?.template) {
        setTemplates((prev) => [json.template, ...prev]);
        setBpForm({ ...bpForm, name: '' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSpawnFromBlueprint = async (tpl: any) => {
    setBusy(true);
    try {
      let subtasks: string[] = [];
      try {
        subtasks = JSON.parse(tpl.subtasksJson || '[]');
      } catch {}
      await fetch('/api/projects/work-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_WORK_ITEM',
          projectId: project.id,
          title: `[${tpl.name}] Deliverable Execution`,
          itemType: 'STORY',
          priority: tpl.defaultPriority || 'HIGH',
          status: 'TODO',
          sprintId: activeSprint?.id || null,
          subtasks,
        }),
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Cycle Cockpit Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <RefreshCw className="h-4 w-4 text-orange-600" />
          <select
            value={activeSprint?.id || ''}
            onChange={(e) => setSelectedSprintId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-900"
          >
            {sprints.length === 0 ? (
              <option value="">No Cycles Created Yet</option>
            ) : (
              sprints.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name} ({sp.status})
                </option>
              ))
            )}
          </select>

          {activeSprint && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">
                {activeSprint.startDate} → {activeSprint.endDate}
              </span>
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-bold text-emerald-700">
                {committedPts} / {capacity} pts ({completedPts} done)
              </span>
            </div>
          )}
        </div>

        {canManageSprints && (
        <button
          type="button"
          onClick={() => setShowNewSprint((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
        >
          <Plus className="h-3.5 w-3.5" /> New Cycle / Sprint
        </button>
        )}
      </div>

      {showNewSprint && (
        <form
          onSubmit={handleCreateSprint}
          className="rounded-2xl border border-orange-200 bg-orange-50/40 p-4 grid grid-cols-1 gap-3 sm:grid-cols-5 items-end text-xs"
        >
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Cycle Name</label>
            <input
              required
              value={sprintForm.name}
              onChange={(e) => setSprintForm({ ...sprintForm, name: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Start Date</label>
            <input
              type="date"
              value={sprintForm.startDate}
              onChange={(e) => setSprintForm({ ...sprintForm, startDate: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">End Date</label>
            <input
              type="date"
              value={sprintForm.endDate}
              onChange={(e) => setSprintForm({ ...sprintForm, endDate: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Capacity (Pts)</label>
            <input
              type="number"
              value={sprintForm.capacityPoints}
              onChange={(e) => setSprintForm({ ...sprintForm, capacityPoints: Number(e.target.value || 40) })}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-bold"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-slate-900 py-2 font-bold text-white hover:bg-slate-800"
          >
            Create Cycle
          </button>
        </form>
      )}

      {/* Split Drag-to-Plan Board: Unscheduled Backlog (Left) <-> Cycle Scope (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={async () => {
            if (!draggedItemId) return;
            const id = draggedItemId;
            setDraggedItemId(null);
            await onPatchWorkItem(id, { sprintId: null });
          }}
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5 min-h-[340px]"
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="text-xs font-black text-slate-900">Unscheduled Backlog ({backlogItems.length})</span>
            <span className="text-[11px] font-semibold text-slate-400">Drag into cycle →</span>
          </div>
          <div className="space-y-2 max-h-[380px] overflow-y-auto">
            {backlogItems.map((w) => (
              <div
                key={w.id}
                draggable
                onDragStart={() => setDraggedItemId(w.id)}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs hover:border-orange-300"
              >
                <div onClick={() => onSelectWorkItem(w)} className="flex items-center gap-2 min-w-0 cursor-pointer">
                  <IssueStatusIcon status={w.status} size={13} />
                  <PriorityBars priority={w.priority} />
                  <span className="font-mono font-bold text-orange-700">{w.itemKey}</span>
                  <span className="font-semibold text-slate-900 truncate">{w.title}</span>
                </div>
                {activeSprint && (
                  <button
                    type="button"
                    onClick={() => void onPatchWorkItem(w.id, { sprintId: activeSprint.id })}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:border-orange-300 hover:text-orange-700 shrink-0 inline-flex items-center gap-1"
                  >
                    Add <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={async () => {
            if (!draggedItemId || !activeSprint) return;
            const id = draggedItemId;
            setDraggedItemId(null);
            await onPatchWorkItem(id, { sprintId: activeSprint.id });
          }}
          className="rounded-2xl border-2 border-dashed border-orange-200 bg-orange-50/20 p-4 shadow-2xs space-y-2.5 min-h-[340px]"
        >
          <div className="flex items-center justify-between pb-2 border-b border-orange-200/60">
            <span className="text-xs font-black text-slate-900">
              {activeSprint ? `${activeSprint.name} (${cycleItems.length} issues)` : 'Select or Create a Cycle'}
            </span>
            <span className="text-[11px] font-bold text-orange-600">Drop issues here</span>
          </div>
          <div className="space-y-2 max-h-[380px] overflow-y-auto">
            {cycleItems.map((w) => (
              <div
                key={w.id}
                draggable
                onDragStart={() => setDraggedItemId(w.id)}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-2xs"
              >
                <div onClick={() => onSelectWorkItem(w)} className="flex items-center gap-2 min-w-0 cursor-pointer">
                  <IssueStatusIcon status={w.status} size={13} />
                  <PriorityBars priority={w.priority} />
                  <span className="font-mono font-bold text-orange-700">{w.itemKey}</span>
                  <span className="font-semibold text-slate-900 truncate">{w.title}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void onPatchWorkItem(w.id, { sprintId: null })}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-600 hover:text-red-600 shrink-0 inline-flex items-center gap-1"
                >
                  <ArrowLeft className="h-3 w-3" /> Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Reusable Issue Blueprints Studio (Auto-Spawns Standard Subtasks) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
                Standard Operating Issue Templates
              </span>
              <h4 className="text-sm font-black text-slate-900">
                Reusable Issue Blueprints ({templates.length})
              </h4>
            </div>
          </div>
          {templates.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No issue blueprints created yet. Create a blueprint on the right to spawn stories with pre-populated subtasks in 1 click.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {templates.map((tpl) => {
                let subtasks: string[] = [];
                try {
                  subtasks = JSON.parse(tpl.subtasksJson || '[]');
                } catch {}
                return (
                  <div key={tpl.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-slate-900">{tpl.name}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/projects/templates?id=${encodeURIComponent(tpl.id)}`, { method: 'DELETE' });
                          setTemplates((prev) => prev.filter((x) => x.id !== tpl.id));
                        }}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Auto-spawns <strong>{subtasks.length} subtasks</strong> · Priority: {tpl.defaultPriority}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSpawnFromBlueprint(tpl)}
                      className="w-full rounded-lg bg-indigo-600 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700"
                    >
                      <Sparkles className="h-3 w-3 inline mr-1" /> Spawn Issue + {subtasks.length} Subtasks
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <form
          onSubmit={handleCreateBlueprint}
          className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-2.5 text-xs"
        >
          <h4 className="text-sm font-black text-slate-900">Create Reusable Issue Blueprint</h4>
          <input
            required
            value={bpForm.name}
            onChange={(e) => setBpForm({ ...bpForm, name: e.target.value })}
            placeholder="Blueprint Name (e.g. API Endpoint Rollout)"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-semibold"
          />
          <select
            value={bpForm.defaultPriority}
            onChange={(e) => setBpForm({ ...bpForm, defaultPriority: e.target.value })}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-bold"
          >
            <option value="URGENT">Default Priority: URGENT</option>
            <option value="HIGH">Default Priority: HIGH</option>
            <option value="MEDIUM">Default Priority: MEDIUM</option>
          </select>
          <textarea
            rows={4}
            value={bpForm.subtasksText}
            onChange={(e) => setBpForm({ ...bpForm, subtasksText: e.target.value })}
            placeholder="One auto-spawned subtask per line..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px]"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-slate-900 py-2 font-bold text-white hover:bg-slate-800"
          >
            + Save Issue Blueprint
          </button>
        </form>
      </div>
    </div>
  );
}
