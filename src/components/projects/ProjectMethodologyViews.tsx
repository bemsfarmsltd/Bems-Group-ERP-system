'use client';

import React, { useMemo, useState } from 'react';
import { Flame, Layers, BarChart3, Kanban, Sparkles, ShieldCheck, Clock, Flag, Activity, Gauge } from 'lucide-react';
import {
  BoardFilterState,
  CardDisplayPrefs,
  DEFAULT_CARD_PREFS,
  DEFAULT_FILTERS,
  MethodologyKey,
  SwimlaneMode,
  applyBoardFilters,
  parseWorkflowColumns,
} from './methodology/types';
import MethodologyToolbar from './methodology/MethodologyToolbar';
import JiraIssueSidePanel from './methodology/JiraIssueSidePanel';
import JiraBoardEngine from './methodology/JiraBoardEngine';
import ScrumWorkspace from './methodology/ScrumWorkspace';
import KanbanWorkspace from './methodology/KanbanWorkspace';
import AgileWorkspace from './methodology/AgileWorkspace';
import WaterfallWorkspace from './methodology/WaterfallWorkspace';
import HybridWorkspace from './methodology/HybridWorkspace';
import type { OrderedSubtreeEntry } from '@/lib/projects/project-tree';
import { hasProjectAction, type ProjectActorLike } from '@/lib/projects/project-permissions';
import {
  ProjectInteractiveCalendarView,
  ProjectDraggableTimelineView,
  ProjectSplitCycleAndBlueprintsView,
} from './methodology/UniversalMethodologyViews';

export type UniversalViewOverride = 'METHODOLOGY' | 'CALENDAR' | 'TIMELINE' | 'CYCLES_BLUEPRINTS';

export interface MethodologyWorkspaceProps {
  project: any;
  subtreeProjects?: OrderedSubtreeEntry[];
  workItems: any[];
  milestones: any[];
  sprints: any[];
  releases: any[];
  staffOptions: any[];
  timeEntries: any[];
  savedViews: any[];
  automationRules: any[];
  projFinance: any;
  depEdges: Array<{ id?: string; fromId?: string; toId?: string; fromKey: string; fromTitle: string; toKey: string; toTitle: string; type: string }>;
  subView: string;
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onOpenNewIssue?: (defaults?: { status?: string; sprintId?: string; milestoneId?: string; dueDate?: string }) => void;
  onRefresh: () => Promise<void>;
  canManage?: boolean;
  canDelete?: boolean;
  actorId?: string;
  actorPermissions?: ProjectActorLike | null;
}

export function getMethodologyTabs(methodology: string, counts: { issues: number; sprints: number; milestones: number }) {
  const m = String(methodology || 'SCRUM').toUpperCase() as MethodologyKey;
  if (m === 'SCRUM') {
    return [
      { id: 'primary', label: 'Sprint & Standup', icon: Flame },
      { id: 'secondary', label: 'Backlog & Poker', count: counts.issues, icon: Layers },
      { id: 'tertiary', label: 'Retro & Burndown', count: counts.sprints, icon: BarChart3 },
    ];
  }
  if (m === 'KANBAN') {
    return [
      { id: 'primary', label: 'Pull Board & Policies', count: counts.issues, icon: Kanban },
      { id: 'secondary', label: 'Flow & Bulk Table', icon: Layers },
      { id: 'tertiary', label: 'CFD & Cycle Aging', icon: Activity },
    ];
  }
  if (m === 'AGILE') {
    return [
      { id: 'primary', label: 'Story Map & Roadmap', count: counts.issues, icon: Sparkles },
      { id: 'secondary', label: 'Backlog & Bulk', icon: Layers },
      { id: 'tertiary', label: 'Velocity & Burn', icon: BarChart3 },
    ];
  }
  if (m === 'WATERFALL') {
    return [
      { id: 'primary', label: 'Master Gantt & WBS', count: counts.milestones, icon: ShieldCheck },
      { id: 'secondary', label: 'Deliverables Register', count: counts.issues, icon: Clock },
      { id: 'tertiary', label: 'Earned Value (SPI/CPI)', icon: Gauge },
    ];
  }
  return [
    { id: 'primary', label: 'Gate × Agile Matrix', count: counts.issues, icon: Flag },
    { id: 'secondary', label: 'Backlog & Table', icon: Layers },
    { id: 'tertiary', label: 'Executive EVM', icon: Gauge },
  ];
}

export default function ProjectMethodologyWorkspace(props: MethodologyWorkspaceProps) {
  const { project, subtreeProjects = [], workItems, milestones, sprints, releases, staffOptions, timeEntries, savedViews, automationRules, projFinance, depEdges, subView, onPatchWorkItem, onOpenNewIssue, onRefresh } = props;

  const hasSubProjects = subtreeProjects.length > 1;
  const [filters, setFilters] = useState<BoardFilterState>(DEFAULT_FILTERS);
  const [swimlane, setSwimlane] = useState<SwimlaneMode>(() => (hasSubProjects ? 'PROJECT' : 'NONE'));
  const [cardPrefs, setCardPrefs] = useState<CardDisplayPrefs>(DEFAULT_CARD_PREFS);
  const [inspectedItemId, setInspectedItemId] = useState<string | null>(null);
  const [viewOverride, setViewOverride] = useState<UniversalViewOverride>('METHODOLOGY');

  React.useEffect(() => {
    setViewOverride('METHODOLOGY');
  }, [subView, project?.id]);

  React.useEffect(() => {
    setSwimlane(hasSubProjects ? 'PROJECT' : 'NONE');
  }, [project?.id, hasSubProjects]);

  const subtreeIdSet = useMemo(
    () => new Set(subtreeProjects.length > 0 ? subtreeProjects.map((e) => e.project.id) : [project.id]),
    [subtreeProjects, project.id]
  );

  const columns = useMemo(() => parseWorkflowColumns(project), [project]);
  const filteredItems = useMemo(() => applyBoardFilters(workItems, filters), [workItems, filters]);
  const inspectedItem = useMemo(
    () => (inspectedItemId ? workItems.find((w) => w.id === inspectedItemId) || null : null),
    [inspectedItemId, workItems]
  );

  const projSprints = useMemo(
    () => sprints.filter((s) => !s.projectId || subtreeIdSet.has(s.projectId)),
    [sprints, subtreeIdSet]
  );
  const projMilestones = useMemo(
    () => milestones.filter((m) => subtreeIdSet.has(m.projectId)),
    [milestones, subtreeIdSet]
  );

  const handleQuickCreateInline = async (payload: {
    title: string;
    projectId?: string;
    status?: string;
    itemType?: string;
    sprintId?: string;
    milestoneId?: string;
    parentId?: string;
  }) => {
    await fetch('/api/projects/work-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_WORK_ITEM',
        projectId: payload.projectId || project.id,
        title: payload.title,
        status: payload.status || 'TODO',
        itemType: payload.itemType || 'TASK',
        priority: 'MEDIUM',
        sprintId: payload.sprintId || null,
        milestoneId: payload.milestoneId || null,
        parentId: payload.parentId || null,
      }),
    });
    await onRefresh();
  };

  const handleBulkUpdate = async (ids: string[], patch: Record<string, any>) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'BULK_UPDATE_WORK_ITEMS', ids, patch }),
    });
    await onRefresh();
  };

  const sharedProps = {
    project,
    subtreeProjects,
    workItems: filteredItems,
    milestones,
    sprints,
    releases,
    staffOptions,
    timeEntries,
    savedViews,
    automationRules,
    projFinance,
    depEdges,
    columns,
    filters,
    swimlane,
    cardPrefs,
    subView,
    canManage: props.canManage !== false,
    actorPermissions: props.actorPermissions,
    onSelectWorkItem: (item: any) => setInspectedItemId(item.id),
    onPatchWorkItem: async (id: string, patch: Record<string, any>) => {
      if (props.canManage === false && props.actorId) {
        const target = workItems.find((w) => w.id === id);
        if (target && target.assigneeId !== props.actorId) return;
      }
      await onPatchWorkItem(id, patch);
    },
    onQuickCreateInline: handleQuickCreateInline,
    onBulkUpdate: handleBulkUpdate,
    onRefresh,
  };

  const m = String(project?.methodology || 'SCRUM').toUpperCase() as MethodologyKey;

  return (
    <div className="space-y-4">
      <MethodologyToolbar
        project={project}
        staffOptions={staffOptions}
        sprints={projSprints}
        milestones={projMilestones}
        savedViews={savedViews}
        automationRules={automationRules}
        columns={columns}
        filters={filters}
        swimlane={swimlane}
        cardPrefs={cardPrefs}
        actorPermissions={props.actorPermissions}
        viewOverride={viewOverride}
        onChangeViewOverride={setViewOverride}
        onChangeFilters={setFilters}
        onChangeSwimlane={setSwimlane}
        onChangeCardPrefs={setCardPrefs}
        onRefresh={onRefresh}
      />

      {viewOverride === 'CALENDAR' ? (
        <ProjectInteractiveCalendarView
          project={project}
          workItems={filteredItems}
          onSelectWorkItem={(item: any) => setInspectedItemId(item.id)}
          onPatchWorkItem={onPatchWorkItem}
          onOpenNewIssue={
            !props.actorPermissions || hasProjectAction(props.actorPermissions, 'issues', 'create_edit_issue')
              ? onOpenNewIssue
              : undefined
          }
        />
      ) : viewOverride === 'TIMELINE' ? (
        <ProjectDraggableTimelineView
          project={project}
          workItems={filteredItems}
          milestones={milestones}
          onSelectWorkItem={(item: any) => setInspectedItemId(item.id)}
          onPatchWorkItem={onPatchWorkItem}
        />
      ) : viewOverride === 'CYCLES_BLUEPRINTS' ? (
        <ProjectSplitCycleAndBlueprintsView
          project={project}
          sprints={projSprints}
          workItems={filteredItems}
          actorPermissions={props.actorPermissions}
          onSelectWorkItem={(item: any) => setInspectedItemId(item.id)}
          onPatchWorkItem={onPatchWorkItem}
          onRefresh={onRefresh}
        />
      ) : swimlane === 'PROJECT' && subView === 'primary' && m !== 'SCRUM' && hasSubProjects ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-orange-200 bg-orange-50/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800">
              Grouped Sub-Project Board · Showing all tasks under <strong className="text-orange-700">{project.title}</strong> and its {subtreeProjects.length - 1} nested sub-project{subtreeProjects.length - 1 === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => setSwimlane('NONE')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-orange-300"
            >
              Switch to {m} View
            </button>
          </div>
          <JiraBoardEngine
            items={filteredItems}
            columns={columns}
            swimlane="PROJECT"
            milestones={projMilestones}
            subtreeProjects={subtreeProjects}
            rootProjectId={project.id}
            cardPrefs={cardPrefs}
            onSelectWorkItem={(item: any) => setInspectedItemId(item.id)}
            onPatchWorkItem={sharedProps.onPatchWorkItem}
            onQuickCreateInline={handleQuickCreateInline}
          />
        </div>
      ) : (
        <>
          {m === 'SCRUM' && <ScrumWorkspace {...sharedProps} />}
          {m === 'KANBAN' && <KanbanWorkspace {...sharedProps} />}
          {m === 'AGILE' && <AgileWorkspace {...sharedProps} />}
          {m === 'WATERFALL' && <WaterfallWorkspace {...sharedProps} />}
          {m === 'HYBRID' && <HybridWorkspace {...sharedProps} />}
        </>
      )}

      {inspectedItem && (
        <JiraIssueSidePanel
          item={inspectedItem}
          project={project}
          allProjectItems={workItems}
          staffOptions={staffOptions}
          sprints={projSprints}
          milestones={projMilestones}
          columns={columns}
          timeEntries={timeEntries}
          onClose={() => setInspectedItemId(null)}
          onPatchWorkItem={onPatchWorkItem}
          onRefresh={onRefresh}
          canManage={props.canManage !== false}
          canDelete={Boolean(props.canDelete)}
          actorPermissions={props.actorPermissions}
          canEditExecution={
            props.canManage !== false ||
            (Boolean(props.actorId) && inspectedItem.assigneeId === props.actorId)
          }
        />
      )}
    </div>
  );
}
