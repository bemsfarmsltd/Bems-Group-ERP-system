'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Minimize2,
  Maximize2,
  Plus,
  Check,
} from 'lucide-react';
import { IssueStatusIcon, PriorityBars, AssigneeAvatarChip } from '../pmUiPrimitives';
import {
  CardDisplayPrefs,
  ISSUE_TYPE_STYLE,
  SwimlaneMode,
  WorkflowColumn,
  fmtDate,
  groupItemsBySwimlane,
} from './types';

import type { OrderedSubtreeEntry } from '@/lib/projects/project-tree';

interface JiraBoardEngineProps {
  items: any[];
  columns: WorkflowColumn[];
  swimlane: SwimlaneMode;
  milestones: any[];
  subtreeProjects?: OrderedSubtreeEntry[];
  rootProjectId?: string;
  cardPrefs: CardDisplayPrefs;
  defaultSprintId?: string;
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onQuickCreateInline: (payload: {
    title: string;
    projectId?: string;
    status?: string;
    sprintId?: string;
  }) => Promise<void>;
}

export function JiraCard({
  item,
  cardPrefs,
  columns,
  projectOriginLabel,
  onSelect,
  onPatch,
}: {
  item: any;
  cardPrefs: CardDisplayPrefs;
  columns: WorkflowColumn[];
  projectOriginLabel?: string | null;
  onSelect: (item: any) => void;
  onPatch: (id: string, patch: Record<string, any>) => Promise<void>;
}) {
  const typeKey = String(item.itemType || 'TASK').toUpperCase();
  const isBlocked = item.status === 'BLOCKED' || item.isBlocked;
  const subtasks: any[] = item.subtasks || [];
  const subtasksDone = subtasks.filter((s) => s.status === 'DONE').length;
  const overdue = item.dueDate && item.status !== 'DONE' && item.dueDate < new Date().toISOString().slice(0, 10);

  let customFields: Record<string, any> = {};
  try {
    if (item.customFieldsJson) customFields = JSON.parse(item.customFieldsJson) || {};
  } catch {}

  let labels: string[] = [];
  try {
    if (item.labelsJson) {
      const parsed = JSON.parse(item.labelsJson);
      if (Array.isArray(parsed)) labels = parsed;
    }
  } catch {}

  const userStoryText =
    customFields.userStory ||
    `As a project stakeholder, I want to ${String(item.title || '').toLowerCase()}, so that we deliver measurable progress.`;

  const ageDays = item.updatedAt || item.createdAt
    ? Math.max(0, Math.floor((Date.now() - new Date(item.updatedAt || item.createdAt).getTime()) / 86400000))
    : 0;

  const priorityKey = String(item.priority || 'MEDIUM').toUpperCase();
  const priorityBadgeCls =
    priorityKey === 'URGENT'
      ? 'bg-red-50 text-red-700 border-red-200'
      : priorityKey === 'HIGH'
      ? 'bg-orange-50 text-orange-700 border-orange-200'
      : priorityKey === 'LOW'
      ? 'bg-slate-100 text-slate-600 border-slate-200'
      : 'bg-blue-50 text-blue-700 border-blue-200';

  const commentCount = item._count?.comments || 0;
  const timeEntryCount = item._count?.timeEntries || 0;
  const isDetailed = cardPrefs.density !== 'COMPACT';

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', item.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => onSelect(item)}
      className={`group cursor-pointer rounded-xl border bg-white transition hover:border-orange-300 hover:shadow-md ${
        !isDetailed ? 'p-2.5' : 'p-3.5'
      } ${isBlocked ? 'border-red-300 bg-red-50/30' : 'border-slate-200 shadow-2xs'}`}
    >
      {/* Top Row: Key + Type Badge + Priority Pill + Cycle Age */}
      <div className="flex items-center justify-between gap-1.5 mb-1.5">
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          <span className="font-mono text-[10px] font-black text-orange-700 shrink-0">{item.itemKey}</span>
          {cardPrefs.showType && (
            <span
              className={`rounded border px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                ISSUE_TYPE_STYLE[typeKey] || ISSUE_TYPE_STYLE.TASK
              }`}
            >
              {typeKey}
            </span>
          )}
          {cardPrefs.showPriorityLabel !== false && (
            <span className={`rounded border px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${priorityBadgeCls}`}>
              {priorityKey}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {cardPrefs.showCycleAge !== false && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                ageDays >= 5
                  ? 'bg-red-50 text-red-700 border border-red-200'
                  : ageDays >= 2
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-slate-100 text-slate-600'
              }`}
              title="Days in current stage"
            >
              {ageDays}d
            </span>
          )}
          <PriorityBars priority={item.priority} />
        </div>
      </div>

      {/* Issue Title */}
      <p
        className={`font-bold text-slate-900 leading-snug group-hover:text-orange-700 ${
          !isDetailed ? 'text-[11px] line-clamp-1' : 'text-xs line-clamp-2'
        }`}
      >
        {item.title}
      </p>

      {projectOriginLabel && (
        <div className="mt-1.5">
          <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9.5px] font-bold text-indigo-700 max-w-full truncate">
            {projectOriginLabel}
          </span>
        </div>
      )}

      {/* Structured User Story Box (Always visible in Detailed mode when enabled) */}
      {isDetailed && cardPrefs.showUserStory !== false && (
        <div className="mt-2 rounded-lg border border-indigo-100 bg-indigo-50/45 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-slate-700">
          <span className="font-extrabold uppercase text-[9px] text-indigo-700 mr-1">User Story:</span>
          <span className="italic line-clamp-2">{userStoryText}</span>
        </div>
      )}

      {/* Technical Description or Acceptance Criteria Preview */}
      {isDetailed && cardPrefs.showDescription !== false && (item.description || item.acceptanceCriteria) && (
        <p className="mt-1.5 text-[10.5px] text-slate-500 line-clamp-2 leading-relaxed">
          {item.description || item.acceptanceCriteria}
        </p>
      )}

      {/* Sprint / Phase / Parent / Labels Pills */}
      {isDetailed &&
        cardPrefs.showSprintPhase !== false &&
        (item.sprint?.name || item.milestone?.title || item.parent?.itemKey || labels.length > 0) && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            {item.sprint?.name && (
              <span className="rounded bg-orange-50 border border-orange-200/80 px-1.5 py-0.5 text-[9px] font-bold text-orange-700">
                ⚡ {item.sprint.name}
              </span>
            )}
            {item.milestone?.title && (
              <span className="rounded bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 truncate max-w-[140px]">
                ◆ {item.milestone.title}
              </span>
            )}
            {item.parent?.itemKey && (
              <span className="rounded bg-purple-50 border border-purple-200/80 px-1.5 py-0.5 text-[9px] font-bold text-purple-700">
                ↳ {item.parent.itemKey}
              </span>
            )}
            {labels.slice(0, 2).map((lbl) => (
              <span
                key={lbl}
                className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600"
              >
                #{lbl}
              </span>
            ))}
          </div>
        )}

      {isBlocked && (
        <div className="mt-1.5 inline-flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
          <AlertTriangle className="h-3 w-3" /> Blocked{item.blockerReason ? `: ${item.blockerReason}` : ''}
        </div>
      )}

      {/* Subtasks Progress Bar */}
      {isDetailed && cardPrefs.showSubtasks && subtasks.length > 0 && (
        <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-600">
          <CheckSquare className="h-3 w-3 text-emerald-600 shrink-0" />
          <span className="font-bold">
            {subtasksDone}/{subtasks.length} subtasks
          </span>
          <div className="flex-1 h-1.5 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-emerald-600"
              style={{ width: `${Math.round((subtasksDone / subtasks.length) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Footer: Assignee Name + Avatar | Due Date | Story Points / Hours | Quick Status */}
      <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {cardPrefs.showAssignee &&
            (item.assignee?.legalName ? (
              <div className="inline-flex items-center gap-1.5 min-w-0">
                <AssigneeAvatarChip name={item.assignee.legalName} size={20} />
                {isDetailed && (
                  <span className="text-[10.5px] font-semibold text-slate-700 truncate max-w-[95px]">
                    {item.assignee.legalName.split(' ')[0]}
                  </span>
                )}
              </div>
            ) : (
              <span className="text-[10px] font-medium text-slate-400">Unassigned</span>
            ))}
          {cardPrefs.showDueDate && item.dueDate && (
            <span
              className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold truncate ${
                overdue ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600'
              }`}
            >
              📅 {String(item.dueDate).slice(5, 10)}
            </span>
          )}
          {(commentCount > 0 || timeEntryCount > 0) && (
            <span className="text-[9.5px] font-semibold text-slate-400">
              {commentCount > 0 ? `💬${commentCount} ` : ''}
              {timeEntryCount > 0 ? `⏱${timeEntryCount}` : ''}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {cardPrefs.showPoints && (
            <span className="rounded-full bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[9.5px] font-extrabold text-slate-700">
              {Number(item.storyPoints || 3)} pts{item.estimatedHours ? ` · ${item.estimatedHours}h` : ''}
            </span>
          )}
          <select
            value={item.status}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              e.stopPropagation();
              void onPatch(item.id, { status: e.target.value });
            }}
            className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[9px] font-bold text-slate-700"
          >
            {columns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
            <option value="BLOCKED">Blocked</option>
          </select>
        </div>
      </div>
    </div>
  );
}

export default function JiraBoardEngine({
  items,
  columns,
  swimlane,
  milestones,
  subtreeProjects = [],
  rootProjectId,
  cardPrefs,
  defaultSprintId,
  onSelectWorkItem,
  onPatchWorkItem,
  onQuickCreateInline,
}: JiraBoardEngineProps) {
  const [collapsedCols, setCollapsedCols] = useState<Record<string, boolean>>({});
  const [collapsedLanes, setCollapsedLanes] = useState<Record<string, boolean>>({});
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, string>>({});
  const [creatingCol, setCreatingCol] = useState<string | null>(null);

  const projectLookup = React.useMemo(() => {
    const map = new Map<string, { code: string; title: string }>();
    subtreeProjects.forEach((entry) => {
      map.set(entry.project.id, {
        code: String(entry.project.projectCode || ''),
        title: String(entry.project.title || 'Sub-Project'),
      });
    });
    return map;
  }, [subtreeProjects]);

  const lanes = groupItemsBySwimlane(items, swimlane, milestones, subtreeProjects);

  const handleInlineSubmit = async (draftKey: string, colKey: string, targetProjectId: string | undefined, e: React.FormEvent) => {
    e.preventDefault();
    const title = (inlineDrafts[draftKey] || '').trim();
    if (!title) return;
    setCreatingCol(draftKey);
    try {
      await onQuickCreateInline({
        title,
        ...(targetProjectId ? { projectId: targetProjectId } : {}),
        status: colKey,
        ...(defaultSprintId ? { sprintId: defaultSprintId } : {}),
      });
      setInlineDrafts((p) => ({ ...p, [draftKey]: '' }));
    } finally {
      setCreatingCol(null);
    }
  };

  return (
    <div className="space-y-4">
      {lanes.map((lane) => {
        const laneCollapsed = Boolean(collapsedLanes[lane.key]);
        return (
          <div key={lane.key} className="space-y-2">
            {swimlane !== 'NONE' && (
              <button
                type="button"
                onClick={() => setCollapsedLanes((p) => ({ ...p, [lane.key]: !p[lane.key] }))}
                className={`w-full flex items-center justify-between rounded-xl border px-4 py-2 text-xs font-black shadow-xs transition ${
                  swimlane === 'PROJECT'
                    ? (lane.depth || 0) === 0
                      ? 'border-orange-200 bg-orange-50/70 text-slate-900 hover:bg-orange-50'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {laneCollapsed ? <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" /> : <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />}
                  <span className="truncate">{lane.label}</span>
                  <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600 shrink-0">
                    {lane.items.length} task{lane.items.length === 1 ? '' : 's'}
                  </span>
                </span>
                {lane.badge === 'URGENT' ? (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-700 shrink-0">
                    EXPEDITE LANE
                  </span>
                ) : swimlane === 'PROJECT' && lane.badge ? (
                  <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700 shrink-0">
                    {lane.badge === 'MAIN' ? 'MAIN PROJECT' : `SUB-PROJECT · ${lane.badge}`}
                  </span>
                ) : null}
              </button>
            )}

            {!laneCollapsed && (
              <div className="flex gap-3 overflow-x-auto pb-2">
                {columns.map((col) => {
                  const colItems = lane.items.filter((w) => w.status === col.key);
                  const totalColCount = items.filter((w) => w.status === col.key).length;
                  const maxExceeded = Boolean(col.maxWip && col.maxWip > 0 && totalColCount > col.maxWip);
                  const minUnder = Boolean(col.minWip && col.minWip > 0 && totalColCount < col.minWip);
                  const isCollapsed = Boolean(collapsedCols[col.key]);
                  const dropId = `${lane.key}::${col.key}`;

                  if (isCollapsed) {
                    return (
                      <div
                        key={col.key}
                        className="w-11 shrink-0 rounded-2xl border border-slate-200 bg-slate-50 p-2 flex flex-col items-center gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => setCollapsedCols((p) => ({ ...p, [col.key]: false }))}
                          title={`Expand ${col.label}`}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>
                        <span className="rounded-full bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          {colItems.length}
                        </span>
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 [writing-mode:vertical-rl]">
                          {col.label}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={col.key}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverTarget(dropId);
                      }}
                      onDragLeave={() => setDragOverTarget(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverTarget(null);
                        const id = e.dataTransfer.getData('text/plain');
                        if (id) {
                          void onPatchWorkItem(id, {
                            status: col.key,
                            ...(defaultSprintId ? { sprintId: defaultSprintId } : {}),
                          });
                        }
                      }}
                      className={`w-72 shrink-0 rounded-2xl border p-3 flex flex-col min-h-[340px] transition ${
                        maxExceeded
                          ? 'border-red-300 bg-red-50/40'
                          : minUnder
                          ? 'border-amber-300 bg-amber-50/30'
                          : dragOverTarget === dropId
                          ? 'border-orange-400 bg-orange-50/40'
                          : 'border-slate-200 bg-slate-50/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: col.color }} />
                          <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700 truncate">
                            {col.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              maxExceeded
                                ? 'bg-red-600 text-white'
                                : 'bg-white border border-slate-200 text-slate-600'
                            }`}
                          >
                            {colItems.length}
                            {col.maxWip && col.maxWip > 0 ? `/${col.maxWip}` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => setCollapsedCols((p) => ({ ...p, [col.key]: true }))}
                            title="Collapse column"
                            className="p-0.5 text-slate-400 hover:text-slate-700"
                          >
                            <Minimize2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      {maxExceeded && (
                        <div className="mb-2 rounded-lg bg-red-100 px-2 py-1 text-[10px] font-bold text-red-700">
                          Max WIP ({col.maxWip}) exceeded
                        </div>
                      )}
                      {minUnder && !maxExceeded && (
                        <div className="mb-2 rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">
                          Below Min WIP ({col.minWip})
                        </div>
                      )}

                      <div className="space-y-2 flex-1">
                        {colItems.map((item) => {
                          const projInfo = item.projectId ? projectLookup.get(item.projectId) : null;
                          const originLabel =
                            swimlane !== 'PROJECT' &&
                            rootProjectId &&
                            item.projectId &&
                            item.projectId !== rootProjectId &&
                            projInfo
                              ? `${projInfo.code ? `${projInfo.code} · ` : ''}${projInfo.title}`
                              : null;
                          return (
                            <JiraCard
                              key={item.id}
                              item={item}
                              cardPrefs={cardPrefs}
                              columns={columns}
                              projectOriginLabel={originLabel}
                              onSelect={onSelectWorkItem}
                              onPatch={onPatchWorkItem}
                            />
                          );
                        })}
                        {colItems.length === 0 && (
                          <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-[11px] text-slate-400">
                            Drop card here
                          </div>
                        )}
                      </div>

                      {/* Inline Quick-Create Input */}
                      {(swimlane === 'NONE' || swimlane === 'PROJECT') && (() => {
                        const draftKey = `${lane.key}::${col.key}`;
                        return (
                          <form onSubmit={(e) => void handleInlineSubmit(draftKey, col.key, lane.projectId, e)} className="mt-2.5 flex gap-1">
                            <input
                              value={inlineDrafts[draftKey] || ''}
                              onChange={(e) => setInlineDrafts((p) => ({ ...p, [draftKey]: e.target.value }))}
                              placeholder={`+ Quick add to ${col.label}...`}
                              className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] focus:border-orange-300 outline-none"
                            />
                            {(inlineDrafts[draftKey] || '').trim() && (
                              <button
                                type="submit"
                                disabled={creatingCol === draftKey}
                                className="rounded-lg bg-orange-600 px-2 py-1.5 text-white hover:bg-orange-700"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </form>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// BULK-EDITABLE WORK ITEMS TABLE
// ============================================================================
export function BulkWorkTable({
  items,
  columns,
  staffOptions,
  sprints,
  milestones,
  onSelectWorkItem,
  onPatchWorkItem,
  onBulkUpdate,
}: {
  items: any[];
  columns: WorkflowColumn[];
  staffOptions: any[];
  sprints: any[];
  milestones: any[];
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onBulkUpdate: (ids: string[], patch: Record<string, any>) => Promise<void>;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkPriority, setBulkPriority] = useState('');
  const [bulkAssignee, setBulkAssignee] = useState('');
  const [bulkSprint, setBulkSprint] = useState('');

  const toggleAll = (checked: boolean) => {
    setSelectedIds(checked ? items.map((i) => i.id) : []);
  };
  const toggleOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const applyBulk = async () => {
    const patch: Record<string, any> = {};
    if (bulkStatus) patch.status = bulkStatus;
    if (bulkPriority) patch.priority = bulkPriority;
    if (bulkAssignee) patch.assigneeId = bulkAssignee === '__CLEAR__' ? null : bulkAssignee;
    if (bulkSprint) patch.sprintId = bulkSprint === '__CLEAR__' ? null : bulkSprint;
    if (Object.keys(patch).length === 0 || selectedIds.length === 0) return;
    await onBulkUpdate(selectedIds, patch);
    setSelectedIds([]);
    setBulkStatus('');
    setBulkPriority('');
    setBulkAssignee('');
    setBulkSprint('');
  };

  return (
    <div className="space-y-3">
      {selectedIds.length > 0 && (
        <div className="rounded-xl border border-orange-200 bg-orange-50/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-black text-orange-800">{selectedIds.length} selected · Bulk Edit:</span>
          <div className="flex flex-wrap items-center gap-2">
            <select value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold">
              <option value="">Status...</option>
              {columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <select value={bulkPriority} onChange={(e) => setBulkPriority(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold">
              <option value="">Priority...</option>
              {['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select value={bulkAssignee} onChange={(e) => setBulkAssignee(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold">
              <option value="">Assignee...</option>
              <option value="__CLEAR__">Unassign</option>
              {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.legalName}</option>)}
            </select>
            {sprints.length > 0 && (
              <select value={bulkSprint} onChange={(e) => setBulkSprint(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold">
                <option value="">Sprint...</option>
                <option value="__CLEAR__">Move to Backlog</option>
                {sprints.map((sp) => <option key={sp.id} value={sp.id}>{sp.name}</option>)}
              </select>
            )}
            <button type="button" onClick={() => void applyBulk()} className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-3 py-1 font-bold text-white hover:bg-orange-700">
              <Check className="h-3.5 w-3.5" /> Apply
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
              <th className="py-2.5 px-3 w-8">
                <input
                  type="checkbox"
                  checked={items.length > 0 && selectedIds.length === items.length}
                  onChange={(e) => toggleAll(e.target.checked)}
                />
              </th>
              <th className="py-2.5 px-3">Key</th>
              <th className="py-2.5 px-3">Title</th>
              <th className="py-2.5 px-3">Type</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Priority</th>
              <th className="py-2.5 px-3">Pts</th>
              <th className="py-2.5 px-3">Assignee</th>
              <th className="py-2.5 px-3">Phase / Sprint</th>
              <th className="py-2.5 px-3">Due</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-8 text-center text-slate-400">
                  No work items match current filters.
                </td>
              </tr>
            ) : (
              items.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3">
                    <input type="checkbox" checked={selectedIds.includes(w.id)} onChange={() => toggleOne(w.id)} />
                  </td>
                  <td onClick={() => onSelectWorkItem(w)} className="py-2.5 px-3 font-mono font-bold text-orange-700 cursor-pointer">
                    {w.itemKey}
                  </td>
                  <td onClick={() => onSelectWorkItem(w)} className="py-2.5 px-3 font-semibold text-slate-900 cursor-pointer">
                    {w.title}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${ISSUE_TYPE_STYLE[String(w.itemType || 'TASK').toUpperCase()] || ISSUE_TYPE_STYLE.TASK}`}>
                      {w.itemType || 'TASK'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="inline-flex items-center gap-1">
                      <IssueStatusIcon status={w.status} size={13} />
                      <select
                        value={w.status}
                        onChange={(e) => void onPatchWorkItem(w.id, { status: e.target.value })}
                        className="bg-transparent font-semibold text-slate-800"
                      >
                        {columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                        <option value="BLOCKED">Blocked</option>
                      </select>
                    </div>
                  </td>
                  <td className="py-2.5 px-3"><PriorityBars priority={w.priority} /></td>
                  <td className="py-2.5 px-3 font-bold text-slate-700">{w.storyPoints || 0}</td>
                  <td className="py-2.5 px-3 text-slate-700">{w.assignee?.legalName || 'Unassigned'}</td>
                  <td className="py-2.5 px-3 text-[11px] text-slate-500">
                    {w.sprint?.name || milestones.find((m) => m.id === w.milestoneId)?.title || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-slate-500">{fmtDate(w.dueDate)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
