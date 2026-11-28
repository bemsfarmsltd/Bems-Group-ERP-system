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

interface JiraBoardEngineProps {
  items: any[];
  columns: WorkflowColumn[];
  swimlane: SwimlaneMode;
  milestones: any[];
  cardPrefs: CardDisplayPrefs;
  defaultSprintId?: string;
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onQuickCreateInline: (payload: {
    title: string;
    status?: string;
    sprintId?: string;
  }) => Promise<void>;
}

export function JiraCard({
  item,
  cardPrefs,
  columns,
  onSelect,
  onPatch,
}: {
  item: any;
  cardPrefs: CardDisplayPrefs;
  columns: WorkflowColumn[];
  onSelect: (item: any) => void;
  onPatch: (id: string, patch: Record<string, any>) => Promise<void>;
}) {
  const typeKey = String(item.itemType || 'TASK').toUpperCase();
  const isBlocked = item.status === 'BLOCKED' || item.isBlocked;
  const subtasks: any[] = item.subtasks || [];
  const subtasksDone = subtasks.filter((s) => s.status === 'DONE').length;
  const overdue = item.dueDate && item.status !== 'DONE' && item.dueDate < new Date().toISOString().slice(0, 10);

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', item.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => onSelect(item)}
      className={`group cursor-pointer rounded-xl border bg-white transition hover:border-orange-300 hover:shadow-md ${
        cardPrefs.density === 'COMPACT' ? 'p-2' : 'p-3'
      } ${isBlocked ? 'border-red-300 bg-red-50/30' : 'border-slate-200 shadow-xs'}`}
    >
      <div className="flex items-center justify-between gap-1.5 mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono text-[10px] font-bold text-orange-700 shrink-0">{item.itemKey}</span>
          {cardPrefs.showType && (
            <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${ISSUE_TYPE_STYLE[typeKey] || ISSUE_TYPE_STYLE.TASK}`}>
              {typeKey}
            </span>
          )}
        </div>
        <PriorityBars priority={item.priority} />
      </div>

      <p className={`font-semibold text-slate-900 leading-snug group-hover:text-orange-700 ${cardPrefs.density === 'COMPACT' ? 'text-[11px] line-clamp-1' : 'text-xs line-clamp-2'}`}>
        {item.title}
      </p>

      {isBlocked && (
        <div className="mt-1.5 inline-flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
          <AlertTriangle className="h-3 w-3" /> Blocked
        </div>
      )}

      {cardPrefs.density === 'DETAILED' && cardPrefs.showSubtasks && subtasks.length > 0 && (
        <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500">
          <CheckSquare className="h-3 w-3 text-emerald-600" />
          <span>{subtasksDone}/{subtasks.length}</span>
          <div className="flex-1 h-1 rounded-full bg-slate-200 overflow-hidden">
            <div className="h-full bg-emerald-600" style={{ width: `${Math.round((subtasksDone / subtasks.length) * 100)}%` }} />
          </div>
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {cardPrefs.showAssignee &&
            (item.assignee?.legalName ? (
              <AssigneeAvatarChip name={item.assignee.legalName} size={20} />
            ) : (
              <span className="text-[10px] text-slate-400">Unassigned</span>
            ))}
          {cardPrefs.showDueDate && item.dueDate && (
            <span className={`text-[10px] font-semibold truncate ${overdue ? 'text-red-600' : 'text-slate-500'}`}>
              {String(item.dueDate).slice(5, 10)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {cardPrefs.showPoints && Number(item.storyPoints || 0) > 0 && (
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-700">
              {item.storyPoints}p
            </span>
          )}
          <select
            value={item.status}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              e.stopPropagation();
              void onPatch(item.id, { status: e.target.value });
            }}
            className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[9px] font-semibold text-slate-600"
          >
            {columns.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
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

  const lanes = groupItemsBySwimlane(items, swimlane, milestones);

  const handleInlineSubmit = async (colKey: string, e: React.FormEvent) => {
    e.preventDefault();
    const title = (inlineDrafts[colKey] || '').trim();
    if (!title) return;
    setCreatingCol(colKey);
    try {
      await onQuickCreateInline({
        title,
        status: colKey,
        ...(defaultSprintId ? { sprintId: defaultSprintId } : {}),
      });
      setInlineDrafts((p) => ({ ...p, [colKey]: '' }));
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
                className="w-full flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-black text-slate-800 shadow-xs hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2">
                  {laneCollapsed ? <ChevronRight className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                  {lane.label}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                    {lane.items.length}
                  </span>
                </span>
                {lane.badge === 'URGENT' && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-700">
                    EXPEDITE LANE
                  </span>
                )}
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
                        {colItems.map((item) => (
                          <JiraCard
                            key={item.id}
                            item={item}
                            cardPrefs={cardPrefs}
                            columns={columns}
                            onSelect={onSelectWorkItem}
                            onPatch={onPatchWorkItem}
                          />
                        ))}
                        {colItems.length === 0 && (
                          <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-[11px] text-slate-400">
                            Drop card here
                          </div>
                        )}
                      </div>

                      {/* Inline Quick-Create Input */}
                      {swimlane === 'NONE' && (
                        <form onSubmit={(e) => void handleInlineSubmit(col.key, e)} className="mt-2.5 flex gap-1">
                          <input
                            value={inlineDrafts[col.key] || ''}
                            onChange={(e) => setInlineDrafts((p) => ({ ...p, [col.key]: e.target.value }))}
                            placeholder={`+ Quick add to ${col.label}...`}
                            className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] focus:border-orange-300 outline-none"
                          />
                          {(inlineDrafts[col.key] || '').trim() && (
                            <button
                              type="submit"
                              disabled={creatingCol === col.key}
                              className="rounded-lg bg-orange-600 px-2 py-1.5 text-white hover:bg-orange-700"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </form>
                      )}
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
