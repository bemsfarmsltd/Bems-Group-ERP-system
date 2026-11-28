'use client';

import React, { useMemo, useState } from 'react';
import { Flame, Play, CheckCircle2, Plus, Layers, Edit3, X } from 'lucide-react';
import { DeepMethodologyProps, daysBetween, fmtDate } from './types';
import JiraBoardEngine from './JiraBoardEngine';
import MethodologyReports from './MethodologyReports';
import { IssueStatusIcon, PriorityBars } from '../pmUiPrimitives';

export default function ScrumWorkspace(props: DeepMethodologyProps) {
  const { project, workItems, sprints, columns, swimlane, cardPrefs, milestones, subView, projFinance, onSelectWorkItem, onPatchWorkItem, onQuickCreateInline, onRefresh } = props;

  const projSprints = useMemo(
    () => sprints.filter((s) => !s.projectId || s.projectId === project.id),
    [sprints, project.id]
  );
  const defaultSprint = projSprints.find((s) => s.status === 'ACTIVE') || projSprints.find((s) => s.status === 'PLANNED') || null;

  const [selectedSprintId, setSelectedSprintId] = useState<string>(defaultSprint?.id || '');
  const [selectedEpicId, setSelectedEpicId] = useState<string>('');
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
    if (selectedSprintId) {
      const f = projSprints.find((s) => s.id === selectedSprintId);
      if (f) return f;
    }
    return defaultSprint;
  }, [projSprints, selectedSprintId, defaultSprint]);

  const epics = useMemo(
    () => workItems.filter((w) => String(w.itemType || '').toUpperCase() === 'EPIC'),
    [workItems]
  );

  const epicFilteredItems = useMemo(() => {
    if (!selectedEpicId) return workItems;
    return workItems.filter((w) => w.id === selectedEpicId || w.parentId === selectedEpicId);
  }, [workItems, selectedEpicId]);

  const sprintItems = useMemo(
    () => (currentSprint ? epicFilteredItems.filter((w) => w.sprintId === currentSprint.id) : []),
    [epicFilteredItems, currentSprint]
  );
  const backlogItems = useMemo(
    () => epicFilteredItems.filter((w) => !w.sprintId),
    [epicFilteredItems]
  );

  const sprintColumns = useMemo(() => columns.filter((c) => c.key !== 'BACKLOG'), [columns]);
  const committedPts = sprintItems.reduce((s, w) => s + Number(w.storyPoints || 0), 0);
  const completedPts = sprintItems.filter((w) => w.status === 'DONE').reduce((s, w) => s + Number(w.storyPoints || 0), 0);
  const pct = committedPts > 0 ? Math.round((completedPts / committedPts) * 100) : 0;
  const daysLeft = currentSprint ? daysBetween(new Date().toISOString().slice(0, 10), currentSprint.endDate) : null;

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
      {/* Scrum Command Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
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
                    <option key={sp.id} value={sp.id}>{sp.name} ({sp.status})</option>
                  ))}
                </select>
              )}
              {currentSprint && (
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
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:text-orange-700"
                >
                  <Edit3 className="h-3 w-3" /> Edit Sprint
                </button>
              )}
            </div>
            <h3 className="text-base font-black text-slate-900">
              {currentSprint ? currentSprint.name : 'No Sprint Scheduled Yet'}
            </h3>
            <p className="text-xs text-slate-500">
              {currentSprint ? currentSprint.goal || `${fmtDate(currentSprint.startDate)} → ${fmtDate(currentSprint.endDate)}` : 'Create a sprint to plan stories, track story points, and generate burndown & velocity charts.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {currentSprint?.status === 'PLANNED' && (
              <button type="button" onClick={() => void startSprint(currentSprint.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700">
                <Play className="h-3.5 w-3.5" /> Start Sprint
              </button>
            )}
            {currentSprint?.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => {
                  setRolloverSprint(currentSprint);
                  setRolloverTargetId(projSprints.find((s) => s.status === 'PLANNED' && s.id !== currentSprint.id)?.id || '');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Complete Sprint
              </button>
            )}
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" /> New Sprint
            </button>
          </div>
        </div>

        {currentSprint && (
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-slate-100 pt-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Sprint Progress</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-lg font-black text-slate-900">{pct}%</span>
                <span className="text-[11px] font-semibold text-slate-500">{completedPts}/{committedPts} pts</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full rounded-full bg-orange-600" style={{ width: `${pct}%` }} />
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Capacity Load</div>
              <div className="mt-1 text-lg font-black text-slate-900">{committedPts} / {currentSprint.capacityPoints || 40} pts</div>
              <div className={`text-[10px] font-bold ${committedPts > (currentSprint.capacityPoints || 40) ? 'text-red-600' : 'text-emerald-700'}`}>
                {committedPts > (currentSprint.capacityPoints || 40) ? 'Overcommitted' : 'Healthy load'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Time Remaining</div>
              <div className="mt-1 text-lg font-black text-slate-900">
                {daysLeft === null ? '—' : daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d left`}
              </div>
              <div className="text-[10px] text-slate-500">Ends {fmtDate(currentSprint.endDate)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Scope</div>
              <div className="mt-1 text-lg font-black text-slate-900">{sprintItems.length} issues</div>
              <div className="text-[10px] text-slate-500">{backlogItems.length} in backlog · {epics.length} epics</div>
            </div>
          </div>
        )}
      </div>

      {/* Sub-View 1: Active Sprint Board (Swimlanes + Custom Columns) */}
      {subView === 'primary' && (
        <JiraBoardEngine
          items={currentSprint ? sprintItems : epicFilteredItems}
          columns={sprintColumns}
          swimlane={swimlane}
          milestones={milestones}
          cardPrefs={cardPrefs}
          defaultSprintId={currentSprint?.id}
          onSelectWorkItem={onSelectWorkItem}
          onPatchWorkItem={onPatchWorkItem}
          onQuickCreateInline={onQuickCreateInline}
        />
      )}

      {/* Sub-View 2: Jira Split-Pane Epics Sidebar + Sprints + Product Backlog */}
      {subView === 'secondary' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Epics Panel */}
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
                    <div className="mt-1 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div className="h-full bg-purple-600" style={{ width: `${epPct}%` }} />
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Sprints + Product Backlog */}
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
                    {spItems.length === 0 ? (
                      <div className="px-4 py-5 text-center text-xs text-slate-400">Pull items from Product Backlog below into {sp.name}.</div>
                    ) : (
                      spItems.map((w) => (
                        <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50 text-xs">
                          <div onClick={() => onSelectWorkItem(w)} className="flex items-center gap-2 min-w-0 cursor-pointer">
                            <IssueStatusIcon status={w.status} size={13} />
                            <span className="font-mono font-bold text-orange-700">{w.itemKey}</span>
                            <span className="font-semibold text-slate-900 truncate">{w.title}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <PriorityBars priority={w.priority} />
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{w.storyPoints || 0}p</span>
                            <button type="button" onClick={() => void onPatchWorkItem(w.id, { sprintId: null })} className="rounded border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100">
                              Backlog
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}

            {/* Product Backlog with Inline Quick-Create */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
                <span className="inline-flex items-center gap-2 text-xs font-black text-slate-900">
                  <Layers className="h-4 w-4 text-slate-600" /> Product Backlog ({backlogItems.length})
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
                  placeholder="+ Type a new story or task and press Enter to add to Backlog..."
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
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{w.storyPoints || 0}p</span>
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

      {/* Sub-View 3: Burndown & Velocity Reports */}
      {subView === 'tertiary' && (
        <MethodologyReports
          methodology="SCRUM"
          project={project}
          workItems={workItems}
          sprints={sprints}
          milestones={milestones}
          columns={columns}
          projFinance={projFinance}
        />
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
