'use client';

import React, { useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  Bookmark,
  Zap,
  Columns3,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  X,
  RotateCcw,
  Layers,
  CheckSquare,
  ChevronDown,
  Calendar as CalendarIcon,
  GanttChart,
  RefreshCw,
  LayoutGrid,
} from 'lucide-react';
import {
  BoardFilterState,
  CardDisplayPrefs,
  DEFAULT_FILTERS,
  DEFAULT_WORKFLOW_COLUMNS,
  SwimlaneMode,
  WorkflowColumn,
} from './types';
import { AssigneeAvatarChip } from '../pmUiPrimitives';
import type { UniversalViewOverride } from '../ProjectMethodologyViews';
import { hasProjectAction, type ProjectActorLike } from '@/lib/projects/project-permissions';

interface MethodologyToolbarProps {
  project: any;
  staffOptions: any[];
  sprints: any[];
  milestones: any[];
  savedViews: any[];
  automationRules: any[];
  columns: WorkflowColumn[];
  filters: BoardFilterState;
  swimlane: SwimlaneMode;
  cardPrefs: CardDisplayPrefs;
  actorPermissions?: ProjectActorLike | null;
  viewOverride?: UniversalViewOverride;
  onChangeViewOverride?: (next: UniversalViewOverride) => void;
  onChangeFilters: (next: BoardFilterState) => void;
  onChangeSwimlane: (next: SwimlaneMode) => void;
  onChangeCardPrefs: (next: CardDisplayPrefs) => void;
  onRefresh: () => Promise<void>;
}

export default function MethodologyToolbar({
  project,
  staffOptions,
  sprints,
  milestones,
  savedViews,
  automationRules,
  columns,
  filters,
  swimlane,
  cardPrefs,
  actorPermissions,
  viewOverride = 'METHODOLOGY',
  onChangeViewOverride,
  onChangeFilters,
  onChangeSwimlane,
  onChangeCardPrefs,
  onRefresh,
}: MethodologyToolbarProps) {
  const can = (category: string, action: string) =>
    !actorPermissions || hasProjectAction(actorPermissions, category, action);
  const canManageWorkflows = can('settings', 'manage_workflows');
  const canManageLoops = can('settings', 'manage_automation_loops');
  const canManageSavedViews = can('settings', 'manage_saved_views');
  const [showFilters, setShowFilters] = useState(false);
  const [showCardMenu, setShowCardMenu] = useState(false);
  const [showSaveViewModal, setShowSaveViewModal] = useState(false);
  const [viewName, setViewName] = useState('');
  const [showColumnsModal, setShowColumnsModal] = useState(false);
  const [draftCols, setDraftCols] = useState<WorkflowColumn[]>(columns);
  const [savingCols, setSavingCols] = useState(false);

  const [showAutoDrawer, setShowAutoDrawer] = useState(false);
  const [autoForm, setAutoForm] = useState({
    name: '',
    triggerType: 'ALL_SUBTASKS_DONE',
    actionType: 'MOVE_PARENT_IN_REVIEW',
  });
  const [savingAuto, setSavingAuto] = useState(false);

  const projRules = automationRules.filter((r) => !r.projectId || r.projectId === project.id);
  const activeFilterCount = [
    filters.priority !== 'ALL',
    filters.itemType !== 'ALL',
    filters.status !== 'ALL',
    Boolean(filters.assigneeId),
    filters.blockedOnly,
    Boolean(filters.milestoneId),
    Boolean(filters.sprintId),
    Boolean(filters.dueWindow),
  ].filter(Boolean).length;

  const teamMembers = (project.members || [])
    .map((m: any) => m.employee)
    .filter(Boolean);
  const avatarPool = teamMembers.length > 0 ? teamMembers : staffOptions.slice(0, 6);

  const saveCurrentView = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewName.trim()) return;
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'SAVE_VIEW',
        organizationId: project.organizationId,
        name: viewName.trim(),
        filters,
        display: { swimlane, cardPrefs },
      }),
    });
    setViewName('');
    setShowSaveViewModal(false);
    await onRefresh();
  };

  const applySavedView = (view: any) => {
    try {
      const f = JSON.parse(view.filtersJson || '{}');
      const d = JSON.parse(view.displayJson || '{}');
      onChangeFilters({ ...DEFAULT_FILTERS, ...f });
      if (d.swimlane) onChangeSwimlane(d.swimlane);
      if (d.cardPrefs) onChangeCardPrefs({ ...cardPrefs, ...d.cardPrefs });
    } catch {}
  };

  const deleteSavedView = async (viewId: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'DELETE_VIEW', viewId }),
    });
    await onRefresh();
  };

  const saveWorkflowColumns = async () => {
    setSavingCols(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SAVE_PROJECT_WORKFLOW',
          projectId: project.id,
          columns: draftCols,
        }),
      });
      setShowColumnsModal(false);
      await onRefresh();
    } finally {
      setSavingCols(false);
    }
  };

  const createAutomationRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!autoForm.name.trim()) return;
    setSavingAuto(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_AUTOMATION_RULE',
          organizationId: project.organizationId,
          projectId: project.id,
          ...autoForm,
        }),
      });
      setAutoForm({ name: '', triggerType: 'ALL_SUBTASKS_DONE', actionType: 'MOVE_PARENT_IN_REVIEW' });
      await onRefresh();
    } finally {
      setSavingAuto(false);
    }
  };

  const toggleRule = async (ruleId: string, isActive: boolean) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'TOGGLE_AUTOMATION_RULE', ruleId, isActive }),
    });
    await onRefresh();
  };

  const deleteRule = async (ruleId: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'DELETE_AUTOMATION_RULE', ruleId }),
    });
    await onRefresh();
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-2.5">
      {/* Row 1: Primary View Switcher (Left) + Search & Assignee Quick Filter Strip (Right) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Universal Methodology Mode Switcher: Board | Cycles & Blueprints | Timeline | Calendar */}
        {onChangeViewOverride ? (
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => onChangeViewOverride('METHODOLOGY')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                viewOverride === 'METHODOLOGY' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Board
            </button>
            <button
              type="button"
              onClick={() => onChangeViewOverride('CYCLES_BLUEPRINTS')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                viewOverride === 'CYCLES_BLUEPRINTS' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Cycles &amp; Blueprints
            </button>
            <button
              type="button"
              onClick={() => onChangeViewOverride('TIMELINE')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                viewOverride === 'TIMELINE' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GanttChart className="h-3.5 w-3.5" /> Timeline
            </button>
            <button
              type="button"
              onClick={() => onChangeViewOverride('CALENDAR')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                viewOverride === 'CALENDAR' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" /> Calendar
            </button>
          </div>
        ) : <div />}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52 sm:w-60">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={filters.search}
              onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
              placeholder="Search key, title, assignee..."
              className="w-full h-8 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs focus:bg-white focus:border-orange-300 outline-none"
            />
          </div>

          {/* Jira-style Assignee Avatar Filter Strip */}
          <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
            <button
              type="button"
              onClick={() => onChangeFilters({ ...filters, assigneeId: '' })}
              className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                !filters.assigneeId ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeFilters({ ...filters, assigneeId: filters.assigneeId === 'UNASSIGNED' ? '' : 'UNASSIGNED' })
              }
              className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                filters.assigneeId === 'UNASSIGNED'
                  ? 'bg-orange-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Unassigned
            </button>
            <div className="flex items-center -space-x-1 ml-0.5">
              {avatarPool.slice(0, 5).map((emp: any) => {
                const selected = filters.assigneeId === emp.id;
                return (
                  <button
                    key={emp.id}
                    type="button"
                    title={`Filter by ${emp.legalName}`}
                    onClick={() => onChangeFilters({ ...filters, assigneeId: selected ? '' : emp.id })}
                    className={`rounded-full ring-2 transition ${
                      selected ? 'ring-orange-600 z-10 scale-110' : 'ring-white hover:z-10'
                    }`}
                  >
                    <AssigneeAvatarChip name={emp.legalName} size={22} />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onChangeFilters({ ...filters, blockedOnly: !filters.blockedOnly })}
              className={`ml-1 rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                filters.blockedOnly ? 'bg-red-600 text-white' : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
              }`}
            >
              Blocked
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Board Display & Workflow Controls (Left) + Saved Views & Bookmark (Right) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Swimlane Selector (flat custom select) */}
          <div className="relative inline-flex items-center h-8 rounded-lg border border-slate-200 bg-white pl-2.5 pr-6 text-[11px] hover:bg-slate-50 transition">
            <Layers className="h-3.5 w-3.5 text-slate-400 mr-1.5 shrink-0" />
            <span className="text-slate-400 font-medium mr-1">Group:</span>
            <select
              value={swimlane}
              onChange={(e) => onChangeSwimlane(e.target.value as SwimlaneMode)}
              className="appearance-none bg-transparent font-semibold text-slate-800 outline-none cursor-pointer pr-1"
            >
              <option value="NONE">None</option>
              <option value="PROJECT">Sub-Project</option>
              <option value="ASSIGNEE">Assignee</option>
              <option value="PRIORITY">Priority</option>
              <option value="TYPE">Issue Type</option>
              <option value="MILESTONE">Phase</option>
            </select>
            <ChevronDown className="pointer-events-none h-3 w-3 text-slate-400 absolute right-2" />
          </div>

          {/* Multi-Filter Toggle */}
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition ${
              showFilters || activeFilterCount > 0
                ? 'border-orange-300 bg-orange-50 text-orange-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
          </button>

          {/* Card Density / Field Toggles */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowCardMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <CheckSquare className="h-3.5 w-3.5 text-slate-400" /> Cards
            </button>
            {showCardMenu && (
              <div className="absolute left-0 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white p-3 shadow-xl z-40 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">Density</span>
                  <div className="flex rounded-lg border border-slate-200 overflow-hidden text-[10px] font-bold">
                    {(['COMPACT', 'DETAILED'] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onChangeCardPrefs({ ...cardPrefs, density: d })}
                        className={`px-2 py-0.5 ${cardPrefs.density === d ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'}`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
                {(
                  [
                    ['showUserStory', 'User Story Narrative'],
                    ['showDescription', 'Description & Spec Snippet'],
                    ['showType', 'Issue Type Badge'],
                    ['showPriorityLabel', 'Priority Pill (Urgent/High)'],
                    ['showPoints', 'Story Points & Est. Hours'],
                    ['showSprintPhase', 'Sprint / Milestone & Labels'],
                    ['showDueDate', 'Due Date'],
                    ['showCycleAge', 'Cycle Time / Age Indicator'],
                    ['showAssignee', 'Assignee Name & Avatar'],
                    ['showSubtasks', 'Subtasks & Acceptance Progress'],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="flex items-center justify-between text-[11px] text-slate-700 cursor-pointer">
                    <span>{lbl}</span>
                    <input
                      type="checkbox"
                      checked={cardPrefs[k] !== false}
                      onChange={(e) => onChangeCardPrefs({ ...cardPrefs, [k]: e.target.checked })}
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Custom Workflow Columns */}
          {canManageWorkflows && (
          <button
            type="button"
            onClick={() => {
              setDraftCols(columns);
              setShowColumnsModal(true);
            }}
            className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Columns3 className="h-3.5 w-3.5 text-slate-400" /> Columns
          </button>
          )}

          {/* Automation Rules */}
          {canManageLoops && (
          <button
            type="button"
            onClick={() => setShowAutoDrawer(true)}
            className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Zap className="h-3.5 w-3.5 text-amber-500" /> Rules ({projRules.filter((r) => r.isActive).length})
          </button>
          )}
        </div>

        {/* Saved Views (Flush Right on Row 2) */}
        <div className="inline-flex items-center gap-1.5">
          <div className="relative inline-flex items-center h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition">
            <select
              value=""
              onChange={(e) => {
                const v = savedViews.find((sv) => sv.id === e.target.value);
                if (v) applySavedView(v);
              }}
              className="appearance-none bg-transparent pl-2.5 pr-6 h-full text-[11px] font-semibold text-slate-700 outline-none cursor-pointer"
            >
              <option value="">Saved Views ({savedViews.length})</option>
              {savedViews.map((sv) => (
                <option key={sv.id} value={sv.id}>
                  ★ {sv.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none h-3 w-3 text-slate-400 absolute right-2" />
          </div>
          {canManageSavedViews && (
          <button
            type="button"
            onClick={() => setShowSaveViewModal(true)}
            title="Save current filter & view"
            className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-orange-50 hover:text-orange-600 hover:border-orange-200 transition"
          >
            <Bookmark className="h-3.5 w-3.5" />
          </button>
          )}
        </div>
      </div>

      {/* Expandable Multi-Filter Builder */}
      {showFilters && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
          <select
            value={filters.priority}
            onChange={(e) => onChangeFilters({ ...filters, priority: e.target.value })}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700"
          >
            <option value="ALL">Priority: All</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
          <select
            value={filters.itemType}
            onChange={(e) => onChangeFilters({ ...filters, itemType: e.target.value })}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700"
          >
            <option value="ALL">Type: All</option>
            {['EPIC', 'FEATURE', 'STORY', 'TASK', 'BUG', 'SUBTASK'].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <select
            value={filters.status}
            onChange={(e) => onChangeFilters({ ...filters, status: e.target.value })}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700"
          >
            <option value="ALL">Status: All</option>
            {columns.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
            <option value="BLOCKED">Blocked</option>
          </select>
          <select
            value={filters.dueWindow}
            onChange={(e) => onChangeFilters({ ...filters, dueWindow: e.target.value })}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700"
          >
            <option value="">Due Date: Any</option>
            <option value="OVERDUE">Overdue Only</option>
            <option value="WEEK">Due Next 7 Days</option>
            <option value="NO_DATE">No Due Date</option>
          </select>
          {milestones.length > 0 && (
            <select
              value={filters.milestoneId}
              onChange={(e) => onChangeFilters({ ...filters, milestoneId: e.target.value })}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700"
            >
              <option value="">Phase/Milestone: All</option>
              {milestones.map((ms) => (
                <option key={ms.id} value={ms.id}>{ms.title}</option>
              ))}
            </select>
          )}
          {sprints.length > 0 && (
            <select
              value={filters.sprintId}
              onChange={(e) => onChangeFilters({ ...filters, sprintId: e.target.value })}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700"
            >
              <option value="">Sprint: All</option>
              {sprints.map((sp) => (
                <option key={sp.id} value={sp.id}>{sp.name}</option>
              ))}
            </select>
          )}
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => onChangeFilters(DEFAULT_FILTERS)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-bold text-slate-600 hover:text-red-600"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          )}
        </div>
      )}

      {/* Save View Modal */}
      {showSaveViewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <form onSubmit={saveCurrentView} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-slate-900">Save Custom View</h4>
              <button type="button" onClick={() => setShowSaveViewModal(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <input
              required
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder="e.g. Urgent Blockers, My Active Sprint, Ready for QA"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            {savedViews.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="text-[10px] font-bold uppercase text-slate-400">Existing Saved Views</div>
                {savedViews.map((sv) => (
                  <div key={sv.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                    <span className="font-semibold text-slate-800">{sv.name}</span>
                    <button type="button" onClick={() => void deleteSavedView(sv.id)} className="text-slate-400 hover:text-red-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSaveViewModal(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-white">Save View</button>
            </div>
          </form>
        </div>
      )}

      {/* Custom Workflow Columns Configurator Modal */}
      {showColumnsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">Customize Workflow Columns &amp; WIP Limits</h4>
                <p className="text-xs text-slate-500">Add, rename, reorder, color-code, and set Min/Max WIP limits for {project.title}.</p>
              </div>
              <button type="button" onClick={() => setShowColumnsModal(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>

            <div className="space-y-2">
              {draftCols.map((col, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs">
                  <input
                    type="color"
                    value={col.color}
                    onChange={(e) => setDraftCols((prev) => prev.map((c, i) => (i === idx ? { ...c, color: e.target.value } : c)))}
                    className="col-span-1 h-7 w-7 rounded border border-slate-200 cursor-pointer"
                  />
                  <input
                    value={col.label}
                    onChange={(e) => setDraftCols((prev) => prev.map((c, i) => (i === idx ? { ...c, label: e.target.value } : c)))}
                    placeholder="Column Label"
                    className="col-span-3 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-bold"
                  />
                  <input
                    value={col.key}
                    onChange={(e) =>
                      setDraftCols((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') } : c))
                      )
                    }
                    placeholder="STATUS_KEY"
                    className="col-span-3 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px]"
                  />
                  <div className="col-span-2 flex items-center gap-1">
                    <span className="text-[10px] text-slate-500">Min</span>
                    <input
                      type="number"
                      min={0}
                      value={col.minWip || 0}
                      onChange={(e) => setDraftCols((prev) => prev.map((c, i) => (i === idx ? { ...c, minWip: Number(e.target.value) } : c)))}
                      className="w-11 rounded border border-slate-200 bg-white px-1 py-1 text-right"
                    />
                  </div>
                  <div className="col-span-2 flex items-center gap-1">
                    <span className="text-[10px] text-slate-500">Max</span>
                    <input
                      type="number"
                      min={0}
                      value={col.maxWip || 0}
                      onChange={(e) => setDraftCols((prev) => prev.map((c, i) => (i === idx ? { ...c, maxWip: Number(e.target.value) } : c)))}
                      className="w-11 rounded border border-slate-200 bg-white px-1 py-1 text-right"
                    />
                  </div>
                  <div className="col-span-1 flex items-center justify-end gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() =>
                        setDraftCols((prev) => {
                          const next = [...prev];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          return next;
                        })
                      }
                      className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draftCols.length - 1}
                      onClick={() =>
                        setDraftCols((prev) => {
                          const next = [...prev];
                          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                          return next;
                        })
                      }
                      className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={draftCols.length <= 2}
                      onClick={() => setDraftCols((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setDraftCols((prev) => [
                      ...prev,
                      { key: `STAGE_${prev.length + 1}`, label: `New Stage ${prev.length + 1}`, category: 'IN_PROGRESS', color: '#ea580c', minWip: 0, maxWip: 5 },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Column
                </button>
                <button
                  type="button"
                  onClick={() => setDraftCols(DEFAULT_WORKFLOW_COLUMNS)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Reset Defaults
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setShowColumnsModal(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">
                  Cancel
                </button>
                <button type="button" disabled={savingCols} onClick={() => void saveWorkflowColumns()} className="rounded-lg bg-orange-600 px-4 py-1.5 text-xs font-bold text-white">
                  {savingCols ? 'Saving...' : 'Save Workflow'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Project Automation Rules Drawer */}
      {showAutoDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35">
          <div className="w-full max-w-lg bg-white h-full overflow-y-auto p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Zap className="h-4 w-4 text-amber-500" /> Project Automation Rules
                </h4>
                <p className="text-xs text-slate-500">Jira-style trigger → action rules for {project.title}</p>
              </div>
              <button type="button" onClick={() => setShowAutoDrawer(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <form onSubmit={createAutomationRule} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs">
              <div className="font-black text-slate-800">Create New Rule</div>
              <input
                required
                value={autoForm.name}
                onChange={(e) => setAutoForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Auto-move parent to In Review when all subtasks finish"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">WHEN (Trigger)</label>
                  <select
                    value={autoForm.triggerType}
                    onChange={(e) => setAutoForm((p) => ({ ...p, triggerType: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-semibold"
                  >
                    <option value="ALL_SUBTASKS_DONE">All Subtasks Completed</option>
                    <option value="STATUS_BLOCKED">Issue Moved to Blocked</option>
                    <option value="SPRINT_COMPLETED">Sprint Completed</option>
                    <option value="DUE_DATE_OVERDUE">Deliverable Overdue</option>
                    <option value="PR_MERGED">GitHub PR Merged</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">THEN (Action)</label>
                  <select
                    value={autoForm.actionType}
                    onChange={(e) => setAutoForm((p) => ({ ...p, actionType: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-semibold"
                  >
                    <option value="MOVE_PARENT_IN_REVIEW">Move Parent → In Review</option>
                    <option value="NOTIFY_LEAD_AND_GMD">Alert Team Lead &amp; GMD</option>
                    <option value="ROLLOVER_TO_NEXT_SPRINT">Rollover Unfinished to Next Sprint</option>
                    <option value="MOVE_TO_QA">Move Issue → QA / Verify</option>
                    <option value="FLAG_SLA_BREACH">Flag SLA Alert</option>
                  </select>
                </div>
              </div>
              <button type="submit" disabled={savingAuto} className="w-full rounded-lg bg-orange-600 py-2 font-bold text-white hover:bg-orange-700">
                {savingAuto ? 'Saving Rule...' : '+ Add Automation Rule'}
              </button>
            </form>

            <div className="space-y-2.5">
              {projRules.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">No automation rules configured yet.</p>
              ) : (
                projRules.map((rule) => (
                  <div key={rule.id} className="rounded-xl border border-slate-200 bg-white p-3.5 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-slate-900">{rule.name}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                        <span className="rounded bg-blue-50 text-blue-700 px-1.5 py-0.5">WHEN: {rule.triggerType}</span>
                        <span className="rounded bg-emerald-50 text-emerald-700 px-1.5 py-0.5">THEN: {rule.actionType}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleRule(rule.id, !rule.isActive)}
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                          rule.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {rule.isActive ? 'ON' : 'OFF'}
                      </button>
                      <button type="button" onClick={() => void deleteRule(rule.id)} className="text-slate-400 hover:text-red-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
