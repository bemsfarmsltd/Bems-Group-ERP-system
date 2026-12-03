'use client';

import React, { useMemo, useState } from 'react';
import {
  Flame,
  Play,
  CheckCircle2,
  Plus,
  Layers,
  Edit3,
  Users,
  MessageSquarePlus,
  ArrowRight,
  X,
} from 'lucide-react';
import { DeepMethodologyProps, daysBetween, fmtDate } from './types';
import { hasProjectAction } from '@/lib/projects/project-permissions';
import JiraBoardEngine from './JiraBoardEngine';
import MethodologyReports from './MethodologyReports';
import { IssueStatusIcon, PriorityBars, AssigneeAvatarChip } from '../pmUiPrimitives';

const POKER_POINTS = [1, 2, 3, 5, 8, 13] as const;

export default function ScrumWorkspace(props: DeepMethodologyProps) {
  const canManageSprints =
    props.canManage !== false &&
    (!props.actorPermissions || hasProjectAction(props.actorPermissions, 'issues', 'manage_sprints_milestones'));
  const {
    project,
    workItems,
    sprints,
    columns,
    swimlane,
    cardPrefs,
    milestones,
    staffOptions,
    subView,
    projFinance,
    onSelectWorkItem,
    onPatchWorkItem,
    onQuickCreateInline,
    onRefresh,
  } = props;

  const subtreeEntries = props.subtreeProjects || [];
  const hasSubProjects = subtreeEntries.length > 1;
  const subtreeIdSet = useMemo(() => {
    const ids = new Set<string>([project.id]);
    subtreeEntries.forEach((entry) => ids.add(entry.project.id));
    return ids;
  }, [project.id, subtreeEntries]);

  const projectCodeById = useMemo(() => {
    const map = new Map<string, string>();
    subtreeEntries.forEach((entry) => {
      if (entry.project?.id) map.set(entry.project.id, entry.project.projectCode || entry.project.title || '');
    });
    return map;
  }, [subtreeEntries]);

  const projSprints = useMemo(
    () => sprints.filter((s) => !s.projectId || subtreeIdSet.has(s.projectId)),
    [sprints, subtreeIdSet]
  );
  const defaultSprint =
    projSprints.find((s) => s.status === 'ACTIVE') || projSprints.find((s) => s.status === 'PLANNED') || null;

  const [selectedSprintId, setSelectedSprintId] = useState<string>(
    hasSubProjects ? '__ALL__' : defaultSprint?.id || ''
  );

  React.useEffect(() => {
    setSelectedSprintId(hasSubProjects ? '__ALL__' : defaultSprint?.id || '');
  }, [project.id, hasSubProjects]);
  const [selectedEpicId, setSelectedEpicId] = useState<string>('');
  const [standupMode, setStandupMode] = useState(false);
  const [standupMemberIdx, setStandupMemberIdx] = useState(0);

  // Retrospective State (persisted per project/sprint in localStorage + convertible to real Backlog tasks)
  const retroStorageKey = `bems_scrum_retro_${project.id}`;
  const [retroItems, setRetroItems] = useState<Array<{ id: string; col: 'WELL' | 'IMPROVE' | 'ACTION'; text: string }>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const s = localStorage.getItem(retroStorageKey);
        if (s) return JSON.parse(s);
      } catch {}
    }
    return [
      { id: 'r1', col: 'WELL', text: 'API contract & schema finalized ahead of sprint mid-point' },
      { id: 'r2', col: 'IMPROVE', text: 'Break large 13-pt stories into smaller <=5-pt tasks before sprint start' },
      { id: 'r3', col: 'ACTION', text: 'Add automated regression smoke test before staging promotion' },
    ];
  });
  const [retroDrafts, setRetroDrafts] = useState<Record<string, string>>({});

  const [showSprintModal, setShowSprintModal] = useState(false);
  const [editingSprint, setEditingSprint] = useState<any | null>(null);
  const [sprintForm, setSprintForm] = useState({
    name: `Sprint ${projSprints.length + 1}`,
    goal: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    capacityPoints: '40',
  });
  const [rolloverSprint, setRolloverSprint] = useState<any | null>(null);
  const [rolloverTargetId, setRolloverTargetId] = useState<string>('');
  const [quickBacklogTitle, setQuickBacklogTitle] = useState('');
  const [saving, setSaving] = useState(false);

  const currentSprint = useMemo(() => {
    if (selectedSprintId === '__ALL__') return null;
    if (selectedSprintId) {
      const f = projSprints.find((s) => s.id === selectedSprintId);
      if (f) return f;
    }
    return hasSubProjects ? null : defaultSprint;
  }, [projSprints, selectedSprintId, defaultSprint, hasSubProjects]);

  const epics = useMemo(
    () => workItems.filter((w) => String(w.itemType || '').toUpperCase() === 'EPIC'),
    [workItems]
  );

  const epicFilteredItems = useMemo(() => {
    if (!selectedEpicId) return workItems;
    return workItems.filter((w) => w.id === selectedEpicId || w.parentId === selectedEpicId);
  }, [workItems, selectedEpicId]);

  const sprintItems = useMemo(
    () =>
      selectedSprintId === '__ALL__' || !currentSprint
        ? epicFilteredItems
        : epicFilteredItems.filter((w) => w.sprintId === currentSprint.id),
    [epicFilteredItems, currentSprint, selectedSprintId]
  );
  const backlogItems = useMemo(
    () => epicFilteredItems.filter((w) => !w.sprintId),
    [epicFilteredItems]
  );

  // Daily Standup speakers
  const standupRoster = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    sprintItems.forEach((w) => {
      if (w.assigneeId && w.assignee?.legalName) {
        map.set(w.assigneeId, { id: w.assigneeId, name: w.assignee.legalName });
      }
    });
    if (map.size === 0) {
      staffOptions.slice(0, 4).forEach((s) => map.set(s.id, { id: s.id, name: s.legalName }));
    }
    return Array.from(map.values());
  }, [sprintItems, staffOptions]);

  const currentSpeaker = standupRoster[standupMemberIdx] || null;
  const boardItems = useMemo(() => {
    if (standupMode && currentSpeaker) {
      return sprintItems.filter((w) => w.assigneeId === currentSpeaker.id);
    }
    return sprintItems;
  }, [sprintItems, standupMode, currentSpeaker]);

  const sprintColumns = useMemo(() => {
    const hasBacklogItems = boardItems.some((w) => w.status === 'BACKLOG');
    return hasBacklogItems ? columns : columns.filter((c) => c.key !== 'BACKLOG');
  }, [columns, boardItems]);
  const committedPts = sprintItems.reduce((s, w) => s + Number(w.storyPoints || 0), 0);
  const completedPts = sprintItems.filter((w) => w.status === 'DONE').reduce((s, w) => s + Number(w.storyPoints || 0), 0);
  const pct = committedPts > 0 ? Math.round((completedPts / committedPts) * 100) : 0;
  const daysLeft = currentSprint ? daysBetween(new Date().toISOString().slice(0, 10), currentSprint.endDate) : null;

  const addRetroNote = (col: 'WELL' | 'IMPROVE' | 'ACTION', text: string) => {
    if (!text.trim()) return;
    const next = [...retroItems, { id: `r_${Date.now()}`, col, text: text.trim() }];
    setRetroItems(next);
    try {
      localStorage.setItem(retroStorageKey, JSON.stringify(next));
    } catch {}
  };

  const saveSprint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = editingSprint
        ? { action: 'UPDATE_SPRINT', sprintId: editingSprint.id, ...sprintForm, capacityPoints: Number(sprintForm.capacityPoints || 40) }
        : { action: 'CREATE_SPRINT', projectId: project.id, organizationId: project.organizationId, ...sprintForm, capacityPoints: Number(sprintForm.capacityPoints || 40) };
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setShowSprintModal(false);
      setEditingSprint(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const startSprint = async (sprintId: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_SPRINT_STATUS', sprintId, status: 'ACTIVE' }),
    });
    await onRefresh();
  };

  const completeWithRollover = async () => {
    if (!rolloverSprint) return;
    setSaving(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'COMPLETE_SPRINT_WITH_ROLLOVER',
          sprintId: rolloverSprint.id,
          targetSprintId: rolloverTargetId || null,
        }),
      });
      setRolloverSprint(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Scrum Sprint & Standup Bar */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-md bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-700 shrink-0">
              <Flame className="h-3 w-3" /> SCRUM SPRINT
            </span>
            {projSprints.length > 0 ? (
              <>
                <select
                  value={currentSprint ? currentSprint.id : '__ALL__'}
                  onChange={(e) => setSelectedSprintId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-800 outline-none"
                >
                  <option value="__ALL__">
                    All {hasSubProjects ? 'Tree ' : ''}Tasks ({epicFilteredItems.length})
                  </option>
                  {projSprints.map((sp) => {
                    const pCode = sp.projectId && sp.projectId !== project.id ? projectCodeById.get(sp.projectId) : '';
                    return (
                      <option key={sp.id} value={sp.id}>
                        {pCode ? `[${pCode}] ` : ''}{sp.name} ({sp.status})
                      </option>
                    );
                  })}
                </select>
                {currentSprint ? (
                  <>
                    <span className="text-xs font-semibold text-slate-600">
                      {completedPts}/{committedPts} pts ({pct}%) ·{' '}
                      {daysLeft === null ? '—' : daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d left`}
                    </span>
                    {canManageSprints && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSprint(currentSprint);
                        setSprintForm({
                          name: currentSprint.name,
                          goal: currentSprint.goal || '',
                          startDate: String(currentSprint.startDate || '').slice(0, 10),
                          endDate: String(currentSprint.endDate || '').slice(0, 10),
                          capacityPoints: String(currentSprint.capacityPoints || 40),
                        });
                        setShowSprintModal(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:text-orange-700"
                    >
                      <Edit3 className="h-3 w-3" /> Edit
                    </button>
                    )}
                  </>
                ) : (
                  <span className="text-xs font-semibold text-slate-600">
                    Showing all {sprintItems.length} task{sprintItems.length === 1 ? '' : 's'}
                    {hasSubProjects ? ` across ${subtreeEntries.length} grouped projects` : ''}
                  </span>
                )}
              </>
            ) : (
              <span className="text-xs font-semibold text-slate-600">
                {hasSubProjects ? (
                  <>Showing all <strong>{sprintItems.length}</strong> tasks across <strong>{subtreeEntries.length}</strong> grouped projects.</>
                ) : props.canManage !== false ? (
                  <>No active sprint — click <strong>+ New Sprint</strong> to timebox stories &amp; track velocity.</>
                ) : (
                  <>No active sprint yet.</>
                )}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {props.canManage !== false && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setStandupMode((v) => !v);
                    setStandupMemberIdx(0);
                  }}
                  className={`inline-flex items-center gap-1 h-7 rounded-lg border px-2.5 text-[11px] font-bold transition ${
                    standupMode
                      ? 'border-orange-400 bg-orange-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Users className="h-3 w-3" /> {standupMode ? 'Exit Daily Standup' : 'Daily Standup Mode'}
                </button>
                {canManageSprints && currentSprint?.status === 'PLANNED' && (
                  <button type="button" onClick={() => void startSprint(currentSprint.id)} className="inline-flex items-center gap-1 h-7 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700">
                    <Play className="h-3 w-3" /> Start Sprint
                  </button>
                )}
                {canManageSprints && currentSprint?.status === 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() => {
                      setRolloverSprint(currentSprint);
                      setRolloverTargetId(projSprints.find((s) => s.status === 'PLANNED' && s.id !== currentSprint.id)?.id || '');
                    }}
                    className="inline-flex items-center gap-1 h-7 rounded-lg bg-slate-900 px-2.5 text-[11px] font-bold text-white hover:bg-slate-800"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Complete Sprint
                  </button>
                )}
                {canManageSprints && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSprint(null);
                    setSprintForm({
                      name: `Sprint ${projSprints.length + 1}`,
                      goal: '',
                      startDate: new Date().toISOString().slice(0, 10),
                      endDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
                      capacityPoints: '40',
                    });
                    setShowSprintModal(true);
                  }}
                  className="inline-flex items-center gap-1 h-7 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3 w-3" /> New Sprint
                </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Daily Standup Speaker Spotlight Bar */}
        {standupMode && currentSpeaker && (
          <div className="rounded-xl border border-orange-200 bg-orange-50/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <AssigneeAvatarChip name={currentSpeaker.name} size={26} />
              <div>
                <div className="font-black text-slate-900">
                  Daily Standup Speaker ({standupMemberIdx + 1}/{standupRoster.length}): {currentSpeaker.name}
                </div>
                <div className="text-[11px] text-slate-600">
                  Done: <strong>{boardItems.filter((w) => w.status === 'DONE').length}</strong> · In Progress:{' '}
                  <strong>{boardItems.filter((w) => w.status === 'IN_PROGRESS').length}</strong> · Blocked:{' '}
                  <strong className="text-red-600">{boardItems.filter((w) => w.status === 'BLOCKED').length}</strong>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={standupMemberIdx === 0}
                onClick={() => setStandupMemberIdx((i) => Math.max(0, i - 1))}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-700 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={standupMemberIdx >= standupRoster.length - 1}
                onClick={() => setStandupMemberIdx((i) => Math.min(standupRoster.length - 1, i + 1))}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 font-bold text-white disabled:opacity-40"
              >
                Next Speaker <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sub-View 1: Active Sprint Board */}
      {subView === 'primary' && (
        <JiraBoardEngine
          items={boardItems}
          columns={sprintColumns}
          swimlane={swimlane}
          milestones={milestones}
          subtreeProjects={props.subtreeProjects}
          rootProjectId={project.id}
          cardPrefs={cardPrefs}
          defaultSprintId={currentSprint?.id}
          onSelectWorkItem={onSelectWorkItem}
          onPatchWorkItem={onPatchWorkItem}
          onQuickCreateInline={onQuickCreateInline}
        />
      )}

      {/* Sub-View 2: Split-Pane Epics + Sprints + Product Backlog with Planning Poker Quick-Estimate */}
      {subView === 'secondary' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5 h-fit">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wide text-slate-700">Epics ({epics.length})</span>
              {selectedEpicId && (
                <button type="button" onClick={() => setSelectedEpicId('')} className="text-[10px] font-bold text-orange-700">
                  Show All
                </button>
              )}
            </div>
            {epics.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-4 text-center">Create an issue with type EPIC to group stories here.</p>
            ) : (
              epics.map((ep) => {
                const children = workItems.filter((w) => w.parentId === ep.id);
                const done = children.filter((w) => w.status === 'DONE').length;
                const epPct = children.length > 0 ? Math.round((done / children.length) * 100) : 0;
                const active = selectedEpicId === ep.id;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => setSelectedEpicId(active ? '' : ep.id)}
                    className={`w-full text-left rounded-xl border p-3 transition ${
                      active ? 'border-orange-400 bg-orange-50/50' : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-mono text-[10px] font-bold text-purple-700">{ep.itemKey}</div>
                    <div className="text-xs font-bold text-slate-900 mt-0.5 line-clamp-2">{ep.title}</div>
                    <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
                      <span>{done}/{children.length} stories</span>
                      <span>{epPct}%</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-9 space-y-4">
            {projSprints.map((sp) => {
              const spItems = epicFilteredItems.filter((w) => w.sprintId === sp.id);
              const spPts = spItems.reduce((s, w) => s + Number(w.storyPoints || 0), 0);
              return (
                <div key={sp.id} className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-slate-900">{sp.name}</span>
                      <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">{sp.status}</span>
                      <span className="text-[11px] text-slate-500">{fmtDate(sp.startDate)} → {fmtDate(sp.endDate)}</span>
                    </div>
                    <span className="rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[10px] font-bold text-orange-700">
                      {spItems.length} issues · {spPts}/{sp.capacityPoints || 40} pts
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {spItems.map((w) => (
                      <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50 text-xs">
                        <div onClick={() => onSelectWorkItem(w)} className="flex items-center gap-2 min-w-0 cursor-pointer">
                          <IssueStatusIcon status={w.status} size={13} />
                          <span className="font-mono font-bold text-orange-700">{w.itemKey}</span>
                          <span className="font-semibold text-slate-900 truncate">{w.title}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {/* Planning Poker 1-click Story Point Chips */}
                          <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                            {POKER_POINTS.map((pt) => (
                              <button
                                key={pt}
                                type="button"
                                onClick={() => void onPatchWorkItem(w.id, { storyPoints: pt })}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                                  Number(w.storyPoints || 0) === pt ? 'bg-orange-600 text-white' : 'text-slate-500 hover:bg-white'
                                }`}
                              >
                                {pt}
                              </button>
                            ))}
                          </div>
                          <button type="button" onClick={() => void onPatchWorkItem(w.id, { sprintId: null })} className="rounded border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100">
                            Backlog
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {/* Product Backlog with Inline Create & Planning Poker */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
                <span className="inline-flex items-center gap-2 text-xs font-black text-slate-900">
                  <Layers className="h-4 w-4 text-slate-600" /> Product Backlog &amp; Planning Poker ({backlogItems.length})
                </span>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!quickBacklogTitle.trim()) return;
                  await onQuickCreateInline({
                    title: quickBacklogTitle.trim(),
                    status: 'BACKLOG',
                    ...(selectedEpicId ? { parentId: selectedEpicId } : {}),
                  });
                  setQuickBacklogTitle('');
                }}
                className="flex gap-2 border-b border-slate-100 bg-slate-50/40 px-4 py-2.5"
              >
                <input
                  value={quickBacklogTitle}
                  onChange={(e) => setQuickBacklogTitle(e.target.value)}
                  placeholder="+ Type a new story and press Enter..."
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
                <button type="submit" className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white">Add</button>
              </form>
              <div className="divide-y divide-slate-100">
                {backlogItems.map((w) => (
                  <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50 text-xs">
                    <div onClick={() => onSelectWorkItem(w)} className="flex items-center gap-2 min-w-0 cursor-pointer">
                      <IssueStatusIcon status={w.status} size={13} />
                      <span className="font-mono font-bold text-orange-700">{w.itemKey}</span>
                      <span className="font-semibold text-slate-900 truncate">{w.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <PriorityBars priority={w.priority} />
                      {/* Planning Poker 1-click Story Point Chips */}
                      <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5" title="Planning Poker Story Points">
                        {POKER_POINTS.map((pt) => (
                          <button
                            key={pt}
                            type="button"
                            onClick={() => void onPatchWorkItem(w.id, { storyPoints: pt })}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                              Number(w.storyPoints || 0) === pt ? 'bg-orange-600 text-white' : 'text-slate-500 hover:bg-white'
                            }`}
                          >
                            {pt}
                          </button>
                        ))}
                      </div>
                      {projSprints.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) void onPatchWorkItem(w.id, { sprintId: e.target.value, status: w.status === 'BACKLOG' ? 'TODO' : w.status });
                          }}
                          className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] font-bold text-orange-700"
                        >
                          <option value="">Move to Sprint →</option>
                          {projSprints.map((sp) => <option key={sp.id} value={sp.id}>{sp.name}</option>)}
                        </select>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-View 3: Burndown, Velocity & Built-in Sprint Retrospective Board */}
      {subView === 'tertiary' && (
        <div className="space-y-4">
          <MethodologyReports
            methodology="SCRUM"
            project={project}
            workItems={workItems}
            sprints={sprints}
            milestones={milestones}
            columns={columns}
            projFinance={projFinance}
          />

          {/* Interactive 3-Column Sprint Retrospective Board */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <MessageSquarePlus className="h-4 w-4 text-orange-600" /> Sprint Retrospective &amp; Continuous Improvement Board
                </h4>
                <p className="text-xs text-slate-500">
                  Capture team feedback and convert Action Items directly into tracked Backlog tasks in 1 click.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  ['WELL', 'What Went Well', 'border-emerald-200 bg-emerald-50/40 text-emerald-800'],
                  ['IMPROVE', 'What Needs Improvement', 'border-amber-200 bg-amber-50/40 text-amber-800'],
                  ['ACTION', 'Action Items (Convert to Task)', 'border-orange-200 bg-orange-50/40 text-orange-800'],
                ] as const
              ).map(([colKey, label, badgeClass]) => (
                <div key={colKey} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                  <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${badgeClass}`}>
                    {label}
                  </span>
                  <div className="space-y-2">
                    {retroItems
                      .filter((r) => r.col === colKey)
                      .map((r) => (
                        <div key={r.id} className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs space-y-1.5 shadow-2xs">
                          <p className="font-medium text-slate-800">{r.text}</p>
                          {colKey === 'ACTION' && (
                            <button
                              type="button"
                              onClick={() =>
                                void onQuickCreateInline({
                                  title: `[Retro Action] ${r.text}`,
                                  itemType: 'IMPROVEMENT',
                                  status: 'TODO',
                                  sprintId: currentSprint?.id,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-700 hover:bg-orange-100"
                            >
                              <Plus className="h-2.5 w-2.5" /> Convert to Sprint Task
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      addRetroNote(colKey, retroDrafts[colKey] || '');
                      setRetroDrafts((p) => ({ ...p, [colKey]: '' }));
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      value={retroDrafts[colKey] || ''}
                      onChange={(e) => setRetroDrafts((p) => ({ ...p, [colKey]: e.target.value }))}
                      placeholder={`+ Add ${label.toLowerCase()}...`}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button type="submit" className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white">+</button>
                  </form>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Sprint Modal */}
      {showSprintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <form onSubmit={saveSprint} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-slate-900">{editingSprint ? `Edit ${editingSprint.name}` : 'Create Scrum Sprint'}</h4>
              <button type="button" onClick={() => setShowSprintModal(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <input required value={sprintForm.name} onChange={(e) => setSprintForm((p) => ({ ...p, name: e.target.value }))} placeholder="Sprint Name" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            <input value={sprintForm.goal} onChange={(e) => setSprintForm((p) => ({ ...p, goal: e.target.value }))} placeholder="Sprint Goal" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            <div className="grid grid-cols-3 gap-2">
              <input required type="date" value={sprintForm.startDate} onChange={(e) => setSprintForm((p) => ({ ...p, startDate: e.target.value }))} className="rounded-lg border border-slate-200 px-2 py-1.5" />
              <input required type="date" value={sprintForm.endDate} onChange={(e) => setSprintForm((p) => ({ ...p, endDate: e.target.value }))} className="rounded-lg border border-slate-200 px-2 py-1.5" />
              <input type="number" min={1} value={sprintForm.capacityPoints} onChange={(e) => setSprintForm((p) => ({ ...p, capacityPoints: e.target.value }))} placeholder="Pts" className="rounded-lg border border-slate-200 px-2 py-1.5" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSprintModal(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold">Cancel</button>
              <button type="submit" disabled={saving} className="rounded-lg bg-orange-600 px-4 py-1.5 font-bold text-white">{saving ? 'Saving...' : 'Save Sprint'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Complete Sprint Rollover Modal */}
      {rolloverSprint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4 text-xs">
            <h4 className="text-sm font-black text-slate-900">Complete {rolloverSprint.name}</h4>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="text-[10px] font-bold uppercase text-emerald-700">Completed</div>
                <div className="text-lg font-black text-emerald-800">{sprintItems.filter((w) => w.status === 'DONE').length} issues</div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <div className="text-[10px] font-bold uppercase text-amber-700">Unfinished (Rollover)</div>
                <div className="text-lg font-black text-amber-800">{sprintItems.filter((w) => w.status !== 'DONE').length} issues</div>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Move unfinished issues to:</label>
              <select value={rolloverTargetId} onChange={(e) => setRolloverTargetId(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 font-semibold">
                <option value="">Product Backlog</option>
                {projSprints
                  .filter((s) => s.id !== rolloverSprint.id && s.status !== 'COMPLETED')
                  .map((sp) => (
                    <option key={sp.id} value={sp.id}>{sp.name}</option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRolloverSprint(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold">Cancel</button>
              <button type="button" disabled={saving} onClick={() => void completeWithRollover()} className="rounded-lg bg-slate-900 px-4 py-1.5 font-bold text-white">
                {saving ? 'Completing...' : 'Complete & Rollover'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
