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
import ScrumWorkspace from './methodology/ScrumWorkspace';
import KanbanWorkspace from './methodology/KanbanWorkspace';
import AgileWorkspace from './methodology/AgileWorkspace';
import WaterfallWorkspace from './methodology/WaterfallWorkspace';
import HybridWorkspace from './methodology/HybridWorkspace';
import {
  ProjectInteractiveCalendarView,
  ProjectDraggableTimelineView,
  ProjectSplitCycleAndBlueprintsView,
} from './methodology/UniversalMethodologyViews';

export type UniversalViewOverride = 'METHODOLOGY' | 'CALENDAR' | 'TIMELINE' | 'CYCLES_BLUEPRINTS';

export interface MethodologyWorkspaceProps {
  project: any;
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
  const { project, workItems, milestones, sprints, releases, staffOptions, timeEntries, savedViews, automationRules, projFinance, depEdges, subView, onPatchWorkItem, onOpenNewIssue, onRefresh } = props;

  const [filters, setFilters] = useState<BoardFilterState>(DEFAULT_FILTERS);
  const [swimlane, setSwimlane] = useState<SwimlaneMode>('NONE');
  const [cardPrefs, setCardPrefs] = useState<CardDisplayPrefs>(DEFAULT_CARD_PREFS);
  const [inspectedItemId, setInspectedItemId] = useState<string | null>(null);
  const [viewOverride, setViewOverride] = useState<UniversalViewOverride>('METHODOLOGY');

  React.useEffect(() => {
    setViewOverride('METHODOLOGY');
  }, [subView, project?.id]);

  const columns = useMemo(() => parseWorkflowColumns(project), [project]);
  const filteredItems = useMemo(() => applyBoardFilters(workItems, filters), [workItems, filters]);
  const inspectedItem = useMemo(
    () => (inspectedItemId ? workItems.find((w) => w.id === inspectedItemId) || null : null),
    [inspectedItemId, workItems]
  );

  const projSprints = useMemo(
    () => sprints.filter((s) => !s.projectId || s.projectId === project.id),
    [sprints, project.id]
  );
  const projMilestones = useMemo(
    () => milestones.filter((m) => m.projectId === project.id),
    [milestones, project.id]
  );

  const handleQuickCreateInline = async (payload: {
    title: string;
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
        projectId: project.id,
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
          onOpenNewIssue={onOpenNewIssue}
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
          onSelectWorkItem={(item: any) => setInspectedItemId(item.id)}
          onPatchWorkItem={onPatchWorkItem}
          onRefresh={onRefresh}
        />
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
          canEditExecution={
            props.canManage !== false ||
            (Boolean(props.actorId) && inspectedItem.assigneeId === props.actorId)
          }
        />
      )}
    </div>
  );
}
