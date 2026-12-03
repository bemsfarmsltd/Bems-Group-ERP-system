'use client';

import React, { useMemo, useState } from 'react';
import {
  X,
  CheckSquare,
  Clock,
  GitBranch,
  MessageSquare,
  Plus,
  Trash2,
  FolderGit2,
  Send,
  AlertTriangle,
} from 'lucide-react';
import { ISSUE_TYPE_STYLE, WorkflowColumn, fmtDate } from './types';
import { hasProjectAction, type ProjectActorLike } from '@/lib/projects/project-permissions';

interface JiraIssueSidePanelProps {
  item: any;
  project: any;
  allProjectItems: any[];
  staffOptions: any[];
  sprints: any[];
  milestones: any[];
  columns: WorkflowColumn[];
  timeEntries: any[];
  onClose: () => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onRefresh: () => Promise<void>;
  canManage?: boolean;
  canEditExecution?: boolean;
  canDelete?: boolean;
  actorPermissions?: ProjectActorLike | null;
}

export default function JiraIssueSidePanel({
  item,
  project,
  allProjectItems,
  staffOptions,
  sprints,
  milestones,
  columns,
  timeEntries,
  onClose,
  onPatchWorkItem,
  onRefresh,
  canManage = true,
  canEditExecution = true,
  canDelete = false,
  actorPermissions,
}: JiraIssueSidePanelProps) {
  const can = (category: string, action: string) =>
    !actorPermissions || hasProjectAction(actorPermissions, category, action);
  const canCreateSubtask = can('issues', 'create_edit_issue');
  const canLogTime = can('workload', 'log_time_entry');
  const canManageDeps = can('issues', 'manage_dependencies');
  const [title, setTitle] = useState(item.title || '');
  const [description, setDescription] = useState(item.description || '');
  const [acceptanceCriteria, setAcceptanceCriteria] = useState(item.acceptanceCriteria || '');
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [logHours, setLogHours] = useState('');
  const [logDesc, setLogDesc] = useState('');
  const [depTargetId, setDepTargetId] = useState('');
  const [depType, setDepType] = useState('BLOCKS');
  const [excuseNote, setExcuseNote] = useState(item.excuseNote || '');
  const [excuseFeedback, setExcuseFeedback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const customFields = useMemo(() => {
    try {
      return JSON.parse(item.customFieldsJson || '{}');
    } catch {
      return {};
    }
  }, [item.customFieldsJson]);
  const [prUrl, setPrUrl] = useState(customFields.githubPrUrl || '');
  const [userStory, setUserStory] = useState(
    customFields.userStory ||
      `As a project stakeholder, I want to ${String(item.title || '').toLowerCase()}, so that we deliver measurable value on ${project?.title || 'this project'}.`
  );

  const itemTimeEntries = useMemo(
    () => timeEntries.filter((t) => t.workItemId === item.id),
    [timeEntries, item.id]
  );
  const loggedHours = itemTimeEntries.reduce((s, t) => s + Number(t.hours || 0), 0);
  const estHours = Number(item.estimatedHours || 0);

  const subtasks: any[] = item.subtasks || [];
  const subtasksDone = subtasks.filter((s) => s.status === 'DONE').length;
  const subtaskPct = subtasks.length > 0 ? Math.round((subtasksDone / subtasks.length) * 100) : 0;

  const saveTextFields = async () => {
    setBusy(true);
    try {
      if (!canManage) {
        await onPatchWorkItem(item.id, {
          customFieldsJson: JSON.stringify({
            ...customFields,
            githubPrUrl: prUrl.trim(),
          }),
        });
        return;
      }
      await onPatchWorkItem(item.id, {
        title: title.trim() || item.title,
        description,
        acceptanceCriteria,
        customFieldsJson: JSON.stringify({
          ...customFields,
          githubPrUrl: prUrl.trim(),
          userStory: userStory.trim(),
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const todayStr = new Date().toISOString().split('T')[0];
  const isTaskDone = ['DONE', 'ACCEPTED', 'ARCHIVED'].includes(String(item.status || '').toUpperCase());
  const isOverdue = Boolean(item.dueDate && !isTaskDone && todayStr > item.dueDate);
  const showExcuseBox = isOverdue || item.slaPenaltyApplied || Boolean(item.excuseNote);

  const submitExcuse = async () => {
    if (!excuseNote.trim()) return;
    setBusy(true);
    setExcuseFeedback(null);
    try {
      const res = await fetch('/api/projects/staff-timelines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SUBMIT_TASK_EXCUSE',
          workItemId: item.id,
          excuseNote: excuseNote.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit excuse');
      setExcuseFeedback('Excuse submitted to Admin for waiver review.');
      await onRefresh();
    } catch (err: any) {
      setExcuseFeedback(err?.message || 'Could not submit excuse.');
    } finally {
      setBusy(false);
    }
  };

  const addSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim()) return;
    setBusy(true);
    try {
      await fetch('/api/projects/work-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_WORK_ITEM',
          projectId: project.id,
          parentId: item.id,
          itemType: 'SUBTASK',
          title: newSubtaskTitle.trim(),
          status: 'TODO',
          priority: item.priority || 'MEDIUM',
        }),
      });
      setNewSubtaskTitle('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const addComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setBusy(true);
    try {
      await fetch('/api/projects/work-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ADD_COMMENT',
          projectId: project.id,
          workItemId: item.id,
          body: commentBody.trim(),
        }),
      });
      setCommentBody('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const submitLogTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number(logHours)) return;
    setBusy(true);
    try {
      await fetch('/api/projects/work-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'LOG_TIME',
          projectId: project.id,
          workItemId: item.id,
          hours: Number(logHours),
          description: logDesc.trim() || `Work logged on ${item.itemKey}`,
          workDate: new Date().toISOString().slice(0, 10),
        }),
      });
      setLogHours('');
      setLogDesc('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const addDependency = async () => {
    if (!depTargetId) return;
    setBusy(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ADD_DEPENDENCY',
          sourceItemId: item.id,
          targetItemId: depTargetId,
          dependencyType: depType,
        }),
      });
      setDepTargetId('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const removeDependency = async (dependencyId: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REMOVE_DEPENDENCY', dependencyId }),
    });
    await onRefresh();
  };

  const handleDeleteIssue = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/work-items?id=${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        onClose();
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30">
      <div className="w-full max-w-2xl bg-white h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col">
        {/* Top Bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-black text-orange-700">{item.itemKey}</span>
            <span className={`rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase ${ISSUE_TYPE_STYLE[String(item.itemType || 'TASK').toUpperCase()] || ISSUE_TYPE_STYLE.TASK}`}>
              {item.itemType || 'TASK'}
            </span>
            {item.status === 'BLOCKED' && (
              <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                <AlertTriangle className="h-3 w-3" /> BLOCKED
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {canDelete && (
              confirmDelete ? (
                <div className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteIssue()}
                    className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-rose-700"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-1.5 py-0.5 text-[11px] font-bold text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  title="Delete issue (Admin only)"
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              )
            )}
            {canEditExecution ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveTextFields()}
                className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
              >
                {busy ? 'Saving...' : 'Save Changes'}
              </button>
            ) : (
              <span className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                Read-Only · Teammate Task
              </span>
            )}
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5 text-xs">
          {/* Title */}
          {canManage ? (
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full text-lg font-black text-slate-900 border border-transparent hover:border-slate-200 focus:border-orange-300 rounded-lg px-2 py-1 outline-none"
            />
          ) : (
            <h3 className="text-lg font-black text-slate-900 px-1">{item.title}</h3>
          )}

          {/* Metadata Grid (Jira Right-Rail Fields) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Status</label>
              <select
                disabled={!canEditExecution}
                value={item.status}
                onChange={(e) => void onPatchWorkItem(item.id, { status: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white disabled:bg-slate-100/70 disabled:text-slate-600 disabled:cursor-not-allowed px-2 py-1.5 font-bold text-slate-800"
              >
                {columns.map((c) => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
                <option value="BLOCKED">Blocked</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Priority</label>
              <select
                disabled={!canManage}
                value={item.priority || 'MEDIUM'}
                onChange={(e) => void onPatchWorkItem(item.id, { priority: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white disabled:bg-slate-100/70 disabled:text-slate-600 disabled:cursor-not-allowed px-2 py-1.5 font-bold text-slate-800"
              >
                {['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Assignee</label>
              <select
                disabled={!canManage}
                value={item.assigneeId || ''}
                onChange={(e) => void onPatchWorkItem(item.id, { assigneeId: e.target.value || null })}
                className="w-full rounded-lg border border-slate-200 bg-white disabled:bg-slate-100/70 disabled:text-slate-600 disabled:cursor-not-allowed px-2 py-1.5 font-semibold text-slate-800"
              >
                <option value="">Unassigned</option>
                {staffOptions.map((s) => (
                  <option key={s.id} value={s.id}>{s.legalName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Story Points</label>
              <input
                type="number"
                min={0}
                disabled={!canManage}
                defaultValue={item.storyPoints ?? 0}
                onBlur={(e) => void onPatchWorkItem(item.id, { storyPoints: Number(e.target.value || 0) })}
                className="w-full rounded-lg border border-slate-200 bg-white disabled:bg-slate-100/70 disabled:text-slate-600 disabled:cursor-not-allowed px-2 py-1.5 font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Sprint</label>
              <select
                disabled={!canManage}
                value={item.sprintId || ''}
                onChange={(e) => void onPatchWorkItem(item.id, { sprintId: e.target.value || null })}
                className="w-full rounded-lg border border-slate-200 bg-white disabled:bg-slate-100/70 disabled:text-slate-600 disabled:cursor-not-allowed px-2 py-1.5 font-semibold text-slate-800"
              >
                <option value="">Backlog (No Sprint)</option>
                {sprints.map((sp) => (
                  <option key={sp.id} value={sp.id}>{sp.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Phase / Milestone</label>
              <select
                disabled={!canManage}
                value={item.milestoneId || ''}
                onChange={(e) => void onPatchWorkItem(item.id, { milestoneId: e.target.value || null })}
                className="w-full rounded-lg border border-slate-200 bg-white disabled:bg-slate-100/70 disabled:text-slate-600 disabled:cursor-not-allowed px-2 py-1.5 font-semibold text-slate-800"
              >
                <option value="">None</option>
                {milestones.map((ms) => (
                  <option key={ms.id} value={ms.id}>{ms.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Start Date</label>
              <input
                type="date"
                disabled={!canManage}
                defaultValue={item.startDate || ''}
                onChange={(e) => void onPatchWorkItem(item.id, { startDate: e.target.value || null })}
                className="w-full rounded-lg border border-slate-200 bg-white disabled:bg-slate-100/70 disabled:text-slate-600 disabled:cursor-not-allowed px-2 py-1.5 text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Due Date</label>
              <input
                type="date"
                disabled={!canManage}
                defaultValue={item.dueDate || ''}
                onChange={(e) => void onPatchWorkItem(item.id, { dueDate: e.target.value || null })}
                className="w-full rounded-lg border border-slate-200 bg-white disabled:bg-slate-100/70 disabled:text-slate-600 disabled:cursor-not-allowed px-2 py-1.5 text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Est. Hours</label>
              <input
                type="number"
                min={0}
                step="0.5"
                disabled={!canManage}
                defaultValue={item.estimatedHours ?? 0}
                onBlur={(e) => void onPatchWorkItem(item.id, { estimatedHours: Number(e.target.value || 0) })}
                className="w-full rounded-lg border border-slate-200 bg-white disabled:bg-slate-100/70 disabled:text-slate-600 disabled:cursor-not-allowed px-2 py-1.5 font-bold text-slate-800"
              />
            </div>
          </div>

          {/* User Story, Description & Acceptance Criteria */}
          <div className="space-y-3">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-[11px] font-extrabold uppercase text-indigo-700">
                  📖 User Story (As a... I want... So that...)
                </label>
                <span className="text-[10px] font-bold text-indigo-600">Shown on Board Card</span>
              </div>
              <textarea
                rows={2}
                readOnly={!canManage}
                value={userStory}
                onChange={(e) => setUserStory(e.target.value)}
                placeholder="As a [user persona], I want to [capability/action], so that [business value/outcome]..."
                className="w-full rounded-lg border border-indigo-200 bg-white read-only:bg-indigo-50/30 read-only:text-slate-700 px-3 py-2 text-xs font-medium text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Technical Description</label>
              <textarea
                rows={3}
                readOnly={!canManage}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add technical specs, context, or steps to reproduce..."
                className="w-full rounded-xl border border-slate-200 read-only:bg-slate-50 read-only:text-slate-700 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Acceptance Criteria / Definition of Done</label>
              <textarea
                rows={2}
                readOnly={!canManage}
                value={acceptanceCriteria}
                onChange={(e) => setAcceptanceCriteria(e.target.value)}
                placeholder="Given / When / Then sign-off criteria..."
                className="w-full rounded-xl border border-slate-200 read-only:bg-slate-50 read-only:text-slate-700 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                <FolderGit2 className="h-3.5 w-3.5 text-slate-500" /> GitHub PR / Branch Link
              </label>
              <input
                readOnly={!canEditExecution}
                value={prUrl}
                onChange={(e) => setPrUrl(e.target.value)}
                placeholder="https://github.com/org/repo/pull/42"
                className="w-full rounded-xl border border-slate-200 read-only:bg-slate-50 read-only:text-slate-600 px-3 py-2 text-xs"
              />
            </div>

            {showExcuseBox && canEditExecution && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-rose-800">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    SLA Deadline &amp; Delay Excuse
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.slaPenaltyApplied && (
                      <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                        Penalty Flagged: ₦{(Number(item.slaPenaltyMinor || 0) / 100).toLocaleString()}
                      </span>
                    )}
                    {item.excuseStatus === 'PENDING' && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700">
                        EXCUSE PENDING ADMIN REVIEW
                      </span>
                    )}
                    {item.excuseStatus === 'APPROVED_WAIVED' && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                        EXCUSE APPROVED &amp; WAIVED
                      </span>
                    )}
                    {item.excuseStatus === 'REJECTED' && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-700">
                        EXCUSE REJECTED
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-rose-700">
                  Missed deadlines past the project grace period incur a salary deduction in HR &amp; Finance unless waived by Admin.
                </p>
                <textarea
                  rows={2}
                  value={excuseNote}
                  onChange={(e) => setExcuseNote(e.target.value)}
                  placeholder="Write your reason/excuse to Admin explaining why this task missed its deadline..."
                  className="w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs text-slate-800"
                />
                {item.excuseReviewNote && (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-700">
                    <strong>Admin Review:</strong> {item.excuseReviewNote}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-emerald-700">{excuseFeedback || ''}</span>
                  <button
                    type="button"
                    disabled={busy || !excuseNote.trim()}
                    onClick={() => void submitExcuse()}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    Submit Excuse for Waiver
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Subtasks Checklist */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-black text-slate-900">
                <CheckSquare className="h-3.5 w-3.5 text-orange-600" /> Subtasks ({subtasksDone}/{subtasks.length})
              </span>
              {subtasks.length > 0 && <span className="font-bold text-slate-500">{subtaskPct}%</span>}
            </div>
            {subtasks.length > 0 && (
              <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full bg-emerald-600 transition-all" style={{ width: `${subtaskPct}%` }} />
              </div>
            )}
            <div className="space-y-1.5">
              {subtasks.map((st) => (
                <label key={st.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 cursor-pointer">
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={st.status === 'DONE'}
                      onChange={(e) => void onPatchWorkItem(st.id, { status: e.target.checked ? 'DONE' : 'TODO' })}
                    />
                    <span className="font-mono text-[10px] font-bold text-orange-700">{st.itemKey}</span>
                    <span className={`truncate font-semibold ${st.status === 'DONE' ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                      {st.title}
                    </span>
                  </div>
                </label>
              ))}
            </div>
            {canCreateSubtask && (
            <form onSubmit={addSubtask} className="flex gap-2">
              <input
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                placeholder="+ Add subtask and press Enter..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white">
                <Plus className="h-3.5 w-3.5" />
              </button>
            </form>
            )}
          </div>

          {/* Time Tracking */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-black text-slate-900">
                <Clock className="h-3.5 w-3.5 text-blue-600" /> Time Tracking
              </span>
              <span className="font-bold text-slate-700">
                {loggedHours}h logged {estHours > 0 ? `/ ${estHours}h estimated` : ''}
              </span>
            </div>
            {canLogTime && (
            <form onSubmit={submitLogTime} className="grid grid-cols-12 gap-2">
              <input
                type="number"
                step="0.25"
                min="0.25"
                value={logHours}
                onChange={(e) => setLogHours(e.target.value)}
                placeholder="Hrs"
                className="col-span-3 rounded-lg border border-slate-200 bg-white px-2 py-1.5"
              />
              <input
                value={logDesc}
                onChange={(e) => setLogDesc(e.target.value)}
                placeholder="What did you work on?"
                className="col-span-7 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
              />
              <button type="submit" disabled={busy} className="col-span-2 rounded-lg bg-blue-600 font-bold text-white">
                Log
              </button>
            </form>
            )}
            {itemTimeEntries.length > 0 && (
              <div className="space-y-1 pt-1">
                {itemTimeEntries.slice(0, 4).map((te) => (
                  <div key={te.id} className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>{te.employee?.legalName} · {te.description}</span>
                    <span className="font-bold text-slate-900">{te.hours}h ({fmtDate(te.workDate)})</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Linked Issues / Dependencies */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
            <span className="inline-flex items-center gap-1.5 font-black text-slate-900">
              <GitBranch className="h-3.5 w-3.5 text-red-600" /> Linked Blockers &amp; Dependencies
            </span>
            <div className="space-y-1.5">
              {(item.blocksLinks || []).map((lnk: any) => (
                <div key={lnk.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                  <span>
                    <strong className="text-red-600">{lnk.dependencyType}</strong> →{' '}
                    <span className="font-mono font-bold text-orange-700">{lnk.targetItem?.itemKey}</span>{' '}
                    {lnk.targetItem?.title}
                  </span>
                  {canManageDeps && (
                  <button type="button" onClick={() => void removeDependency(lnk.id)} className="text-slate-400 hover:text-red-600">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  )}
                </div>
              ))}
              {(item.blockedByLinks || []).map((lnk: any) => (
                <div key={lnk.id} className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/50 px-2.5 py-1.5">
                  <span>
                    <strong className="text-amber-700">BLOCKED BY</strong>{' '}
                    <span className="font-mono font-bold text-orange-700">{lnk.sourceItem?.itemKey}</span>{' '}
                    {lnk.sourceItem?.title}
                  </span>
                </div>
              ))}
            </div>
            {canManageDeps && (
            <div className="flex gap-2">
              <select value={depType} onChange={(e) => setDepType(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-bold">
                <option value="BLOCKS">Blocks</option>
                <option value="FINISH_TO_START">Finish-to-Start</option>
                <option value="RELATED_TO">Relates To</option>
              </select>
              <select value={depTargetId} onChange={(e) => setDepTargetId(e.target.value)} className="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5">
                <option value="">Link issue...</option>
                {allProjectItems
                  .filter((o) => o.id !== item.id)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.itemKey} · {o.title}
                    </option>
                  ))}
              </select>
              <button type="button" onClick={() => void addDependency()} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white">
                Link
              </button>
            </div>
            )}
          </div>

          {/* Comments */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
            <span className="inline-flex items-center gap-1.5 font-black text-slate-900">
              <MessageSquare className="h-3.5 w-3.5 text-slate-600" /> Comments ({item._count?.comments || 0})
            </span>
            <form onSubmit={addComment} className="flex gap-2">
              <input
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Write a comment or @mention update..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              />
              <button type="submit" disabled={busy} className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-3 py-1.5 font-bold text-white">
                <Send className="h-3.5 w-3.5" /> Post
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
