'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  DollarSign,
  Users,
  Award,
  GitBranch,
  Plus,
  ExternalLink,
  FolderGit2,
  FolderTree,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Circle,
  ListChecks,
  BookOpen,
  Rocket,
  ShieldAlert,
  Clock,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AssigneeAvatarChip } from './pmUiPrimitives';
import ProjectMethodologyWorkspace, { getMethodologyTabs } from './ProjectMethodologyViews';
import {
  collectProjectSubtree,
  getProjectRollupStats,
  isCompletedWorkItemStatus,
} from '@/lib/projects/project-tree';
import { hasProjectAction, hasProjectCategory } from '@/lib/projects/project-permissions';
import type { CustomAdminPermissionsMap } from '@/lib/admin-permissions';
import ProductDocsStudio from './methodology/ProductDocsStudio';
import ProductionAndIntegrationsHub from './methodology/ProductionAndIntegrationsHub';
import ProjectResourceTimesheetHub from './methodology/ProjectResourceTimesheetHub';
import ProjectRaidGovernanceHub from './methodology/ProjectRaidGovernanceHub';

interface ProjectHubViewProps {
  project: any;
  allProjects?: any[];
  workItems: any[];
  milestones: any[];
  sprints?: any[];
  releases?: any[];
  testCases?: any[];
  staffOptions?: any[];
  timeEntries?: any[];
  savedViews?: any[];
  automationRules?: any[];
  ecosystem: any;
  onClose: () => void;
  onOpenProjectHub?: (project: any) => void;
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onOpenNewIssue?: (projectId: string, defaults?: { status?: string; sprintId?: string; milestoneId?: string; dueDate?: string }) => void;
  onAdvanceStatus?: (projectId: string, status: string) => Promise<void>;
  onDeleteProject?: (projectId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  staffMode?: boolean;
  canDelete?: boolean;
  actorId?: string;
  actorRole?: string;
  actorPermissions?: CustomAdminPermissionsMap | null;
}

const fmtNgn = (n: number) =>
  `₦${Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;

const METHODOLOGY_BADGE: Record<string, string> = {
  SCRUM: 'bg-orange-50 text-orange-700 border-orange-200',
  KANBAN: 'bg-blue-50 text-blue-700 border-blue-200',
  AGILE: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  WATERFALL: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  HYBRID: 'bg-purple-50 text-purple-700 border-purple-200',
};

export default function ProjectHubView({
  project,
  allProjects = [],
  workItems,
  milestones,
  sprints = [],
  releases = [],
  testCases = [],
  staffOptions = [],
  timeEntries = [],
  savedViews = [],
  automationRules = [],
  ecosystem,
  onClose,
  onOpenProjectHub,
  onSelectWorkItem,
  onPatchWorkItem,
  onOpenNewIssue,
  onAdvanceStatus,
  onDeleteProject,
  onRefresh,
  staffMode = false,
  canDelete = false,
  actorId,
  actorRole,
  actorPermissions,
}: ProjectHubViewProps) {
  const isProjectLead =
    !staffMode || (Boolean(actorId) && project?.teamLeadId === actorId);
  const isRegularStaff = staffMode && !isProjectLead;
  const permActor = useMemo(
    () => ({ role: actorRole || (staffMode ? 'STAFF' : 'GMD'), customAdminPermissions: actorPermissions || null }),
    [actorRole, actorPermissions, staffMode]
  );
  const canAct = (category: string, action: string) =>
    staffMode ? isProjectLead : hasProjectAction(permActor, category, action);
  const canCat = (category: string) =>
    staffMode ? true : hasProjectCategory(permActor, category);

  const canSwitchMethodology = !isRegularStaff && (staffMode ? isProjectLead : canAct('projects', 'switch_methodology'));
  const canChangeStatus = Boolean(onAdvanceStatus) && (staffMode ? isProjectLead : canAct('projects', 'change_project_status'));
  const canSaveTemplate = !staffMode && canAct('templates', 'save_project_template');
  const canCreateIssue = Boolean(onOpenNewIssue) && (staffMode ? true : canAct('issues', 'create_edit_issue'));
  const canRaiseFund = !staffMode && canAct('projects', 'raise_project_fund_request');
  const canCreateSubProject = staffMode ? isProjectLead : canAct('projects', 'create_subproject');
  const canDeleteProjectBtn = !staffMode && Boolean(onDeleteProject) && canAct('projects', 'delete_project');
  const canLinkKpi = !staffMode && canAct('projects', 'link_project_kpi');
  const canManageBoard = staffMode
    ? isProjectLead
    : canAct('issues', 'create_edit_issue') || canAct('issues', 'move_stage');
  const canDeleteIssueBtn = !staffMode && (canDelete || canAct('issues', 'delete_issue'));
  const [deletingProject, setDeletingProject] = useState(false);
  const [tab, setTabState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('view') || 'primary';
    }
    return 'primary';
  });

  const setTab = (nextTab: string) => {
    setTabState(nextTab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextTab === 'primary') url.searchParams.delete('view');
      else url.searchParams.set('view', nextTab);
      window.history.replaceState(null, '', url.toString());
    }
  };
  const [showFundModal, setShowFundModal] = useState(false);
  const [myTasksOnly, setMyTasksOnly] = useState(false);
  const [includeSubProjects, setIncludeSubProjects] = useState(true);
  const [showSubProjectModal, setShowSubProjectModal] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateSavedToast, setTemplateSavedToast] = useState<string | null>(null);

  const handleSaveProjectAsTemplate = async () => {
    setSavingTemplate(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SAVE_PROJECT_AS_TEMPLATE',
          projectId: project.id,
          templateName: `${project.title} (${project.methodology} System Blueprint)`,
        }),
      });
      if (res.ok) {
        setTemplateSavedToast(
          `Saved "${project.title}" as a Full Project System Template! You can launch new projects from it anytime under Templates.`
        );
        setTimeout(() => setTemplateSavedToast(null), 5000);
        await onRefresh();
      }
    } finally {
      setSavingTemplate(false);
    }
  };
  const [subProjectForm, setSubProjectForm] = useState({
    title: '',
    methodology: project.methodology || 'SCRUM',
    priority: 'HIGH',
    teamLeadId: '',
    proposedBudget: '0',
    startDate: new Date().toISOString().slice(0, 10),
    targetDate: project.targetDate || '',
    githubRepoUrl: '',
    githubBranch: project.githubBranch || 'main',
    description: '',
  });
  const [creatingSub, setCreatingSub] = useState(false);
  const [fundForm, setFundForm] = useState({
    title: '',
    requestedById: '',
    amountNgn: '',
    category: 'OPERATIONS',
    justification: '',
    deliverable: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [switchingMethodology, setSwitchingMethodology] = useState(false);
  const [openMenu, setOpenMenu] = useState<'methodology' | 'status' | null>(null);

  // Reset to primary only when switching to a different project/methodology without an explicit URL view
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlView = new URLSearchParams(window.location.search).get('view');
      if (urlView) {
        setTabState(urlView);
        return;
      }
    }
    setTabState('primary');
  }, [project.id, project.methodology]);

  useEffect(() => {
    setIncludeSubProjects(true);
  }, [project.id]);

  const subtreeEntries = useMemo(
    () => collectProjectSubtree(project.id, allProjects.length > 0 ? allProjects : [project]),
    [project, allProjects]
  );

  const hasSubProjects = subtreeEntries.length > 1;
  const descendantProjectCount = Math.max(0, subtreeEntries.length - 1);

  const subtreeIdSet = useMemo(
    () => new Set(subtreeEntries.map((entry) => entry.project.id)),
    [subtreeEntries]
  );

  const directProjItems = useMemo(
    () => workItems.filter((w) => w.projectId === project.id),
    [workItems, project.id]
  );

  const subtreeProjItems = useMemo(
    () => workItems.filter((w) => subtreeIdSet.has(w.projectId)),
    [workItems, subtreeIdSet]
  );

  const projItems = useMemo(
    () => (includeSubProjects && hasSubProjects ? subtreeProjItems : directProjItems),
    [includeSubProjects, hasSubProjects, subtreeProjItems, directProjItems]
  );

  const activeScopeIdSet = useMemo(
    () => (includeSubProjects && hasSubProjects ? subtreeIdSet : new Set<string>([project.id])),
    [includeSubProjects, hasSubProjects, subtreeIdSet, project.id]
  );

  const projMilestones = useMemo(
    () => milestones.filter((m) => activeScopeIdSet.has(m.projectId)),
    [milestones, activeScopeIdSet]
  );

  const projSprints = useMemo(
    () => sprints.filter((s) => !s.projectId || activeScopeIdSet.has(s.projectId)),
    [sprints, activeScopeIdSet]
  );

  const subProjects = useMemo(
    () => allProjects.filter((p) => p.parentProjectId === project.id),
    [allProjects, project.id]
  );

  // Build full ancestor breadcrumb trail (supports up to 100 nested levels)
  const ancestorChain = useMemo(() => {
    const chain: any[] = [];
    const seen = new Set<string>([project.id]);
    let currParentId = project.parentProjectId;
    while (currParentId && chain.length < 100) {
      if (seen.has(currParentId)) break;
      const found = allProjects.find((p) => p.id === currParentId);
      if (!found) break;
      seen.add(found.id);
      chain.unshift(found);
      currParentId = found.parentProjectId;
    }
    return chain;
  }, [allProjects, project.id, project.parentProjectId]);

  const currentDepth = ancestorChain.length; // 0 = Main Project, 1 = Sub-Project, 2 = Sub-Sub-Project...
  const [subViewMode, setSubViewMode] = useState<'cards' | 'tree'>('tree');
  const [subSearch, setSubSearch] = useState('');
  const [showTreeTasks, setShowTreeTasks] = useState(true);

  const renderGroupedTaskList = (nodeProject: any) => {
    const q = subSearch.trim().toLowerCase();
    const directTasks = workItems.filter((w) => {
      if (w.projectId !== nodeProject.id) return false;
      if (!q) return true;
      return (
        String(w.title || '').toLowerCase().includes(q) ||
        String(w.itemKey || '').toLowerCase().includes(q) ||
        String(nodeProject.title || '').toLowerCase().includes(q) ||
        String(nodeProject.projectCode || '').toLowerCase().includes(q)
      );
    });
    if (!showTreeTasks) return null;
    if (directTasks.length === 0) {
      return (
        <div className="mt-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-400">
          No direct tasks under {nodeProject.title}.
        </div>
      );
    }
    return (
      <div className="mt-2 rounded-xl border border-slate-200/80 bg-slate-50/60 overflow-hidden">
        <div className="px-3 py-1.5 bg-slate-100/70 border-b border-slate-200/70 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ListChecks className="h-3 w-3 text-orange-600" />
            Direct Tasks ({directTasks.length})
          </span>
          {onOpenNewIssue && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenNewIssue(nodeProject.id);
              }}
              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-orange-700 hover:underline normal-case tracking-normal"
            >
              <Plus className="h-3 w-3" /> Add Task
            </button>
          )}
        </div>
        <div className="divide-y divide-slate-200/60">
          {directTasks.map((item) => {
            const done = isCompletedWorkItemStatus(item.status);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectWorkItem(item)}
                className="w-full text-left px-3 py-2 bg-white hover:bg-orange-50/50 transition flex items-center justify-between gap-2 text-xs"
              >
                <span className="flex items-center gap-2 min-w-0">
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 text-slate-300 shrink-0" />
                  )}
                  <span className="font-mono text-[10px] font-bold text-orange-700 shrink-0">
                    {item.itemKey}
                  </span>
                  <span className={`font-semibold truncate ${done ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                    {item.title}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {item.assignee?.legalName && (
                    <span className="hidden sm:inline text-[10px] text-slate-500 truncate max-w-[120px]">
                      {item.assignee.legalName}
                    </span>
                  )}
                  <span className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">
                    {String(item.status || 'TODO').replace(/_/g, ' ')}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderTreeBranch = (parentId: string, level = 1): React.ReactNode => {
    if (level > 100) return null;
    const kids = allProjects.filter((p) => p.parentProjectId === parentId);
    if (kids.length === 0) return null;
    return (
      <div className="space-y-3 pl-4 border-l-2 border-orange-100 ml-2.5 mt-3">
        {kids.map((kid) => {
          const kidRollup = getProjectRollupStats(kid.id, allProjects, workItems);
          const hasChildren = kidRollup.directSubCount > 0;
          return (
            <div
              key={kid.id}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-mono text-[10px] font-extrabold text-orange-700 shrink-0">
                    {kid.projectCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenProjectHub?.(kid)}
                    className="text-sm font-black text-slate-900 hover:text-orange-700 truncate text-left"
                  >
                    {kid.title}
                  </button>
                  <span
                    className={`rounded-md border px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                      METHODOLOGY_BADGE[String(kid.methodology || 'SCRUM').toUpperCase()] || METHODOLOGY_BADGE.SCRUM
                    }`}
                  >
                    L{currentDepth + level + 1} · {kid.methodology}
                  </span>
                  <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    {kidRollup.totalDoneCount}/{kidRollup.totalTaskCount} tasks
                    {kidRollup.totalDescendantCount > 0
                      ? ` (${kidRollup.directTaskCount} direct · ${kidRollup.totalDescendantCount} nested)`
                      : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onOpenNewIssue && (
                    <button
                      type="button"
                      onClick={() => onOpenNewIssue(kid.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-700 hover:border-orange-300 hover:bg-orange-50/40"
                    >
                      <Plus className="h-3 w-3" /> Task
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenProjectHub?.(kid)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-slate-800"
                  >
                    Open Hub <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
              {renderGroupedTaskList(kid)}
              {hasChildren && renderTreeBranch(kid.id, level + 1)}
            </div>
          );
        })}
      </div>
    );
  };

  const projFinance = useMemo(
    () => (ecosystem?.projectFinance || []).find((f: any) => f.projectId === project.id),
    [ecosystem, project.id]
  );

  const projExpenditures = useMemo(
    () => (ecosystem?.expenditures || []).filter((e: any) => e.projectId === project.id),
    [ecosystem, project.id]
  );

  const kpis: any[] = ecosystem?.kpis || [];
  const leaves: any[] = ecosystem?.leaves || [];
  const attendanceToday: Record<string, any> = ecosystem?.attendanceToday || {};

  // Dependency graph nodes & edges
  const depEdges = useMemo(() => {
    const edges: Array<{ fromKey: string; fromTitle: string; toKey: string; toTitle: string; type: string }> = [];
    projItems.forEach((w) => {
      (w.blocksLinks || []).forEach((lnk: any) => {
        if (lnk.targetItem) {
          edges.push({
            fromKey: w.itemKey,
            fromTitle: w.title,
            toKey: lnk.targetItem.itemKey,
            toTitle: lnk.targetItem.title,
            type: lnk.dependencyType,
          });
        }
      });
    });
    return edges;
  }, [projItems]);

  const methodologyTabs = useMemo(
    () =>
      getMethodologyTabs(project.methodology, {
        issues: projItems.length,
        sprints: projSprints.length,
        milestones: projMilestones.length,
      }),
    [project.methodology, projItems.length, projSprints.length, projMilestones.length]
  );

  const handleChangeMethodology = async (nextMethodology: string) => {
    setSwitchingMethodology(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: project.id, methodology: nextMethodology }),
      });
      if (res.ok) {
        await onRefresh();
      }
    } finally {
      setSwitchingMethodology(false);
    }
  };

  const raiseFundRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/projects/ecosystem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'RAISE_PROJECT_EXPENDITURE',
          projectId: project.id,
          ...fundForm,
          amountNgn: Number(fundForm.amountNgn),
        }),
      });
      if (res.ok) {
        setShowFundModal(false);
        setFundForm({ title: '', requestedById: '', amountNgn: '', category: 'OPERATIONS', justification: '', deliverable: '' });
        await onRefresh();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const createSubProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subProjectForm.title.trim()) return;
    setCreatingSub(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_PROJECT',
          parentProjectId: project.id,
          organizationId: project.organizationId,
          portfolioId: project.portfolioId || null,
          ...subProjectForm,
        }),
      });
      if (res.ok) {
        setShowSubProjectModal(false);
        setSubProjectForm({
          title: '',
          methodology: project.methodology || 'SCRUM',
          priority: 'HIGH',
          teamLeadId: '',
          proposedBudget: '0',
          startDate: new Date().toISOString().slice(0, 10),
          targetDate: project.targetDate || '',
          githubRepoUrl: '',
          githubBranch: project.githubBranch || 'main',
          description: '',
        });
        await onRefresh();
      }
    } finally {
      setCreatingSub(false);
    }
  };

  const linkKpi = async (kpiDefinitionId: string) => {
    await fetch('/api/projects/ecosystem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'LINK_PROJECT_KPI',
        projectId: project.id,
        kpiDefinitionId: kpiDefinitionId || null,
      }),
    });
    await onRefresh();
  };

  const methodKey = String(project.methodology || 'SCRUM').toUpperCase();

  return (
    <div className="space-y-4">
      {/* Hub Header (Linear / Jira Cloud Grade) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm">
        <div className="px-6 pt-4 pb-3.5 space-y-2">
          {/* Row 1: Compact Breadcrumb Trail */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-900 transition"
            >
              <ArrowLeft className="h-3 w-3" /> Projects
            </button>
            <span className="text-slate-300">/</span>
            <span className="text-slate-500">{project.organization?.legalName}</span>
            {ancestorChain.map((anc) => (
              <React.Fragment key={anc.id}>
                <span className="text-slate-300">/</span>
                <button
                  type="button"
                  onClick={() => onOpenProjectHub?.(anc)}
                  className="font-semibold text-slate-600 hover:text-orange-700 hover:underline"
                >
                  {anc.title}
                </button>
              </React.Fragment>
            ))}
            <span className="text-slate-300">/</span>
            <span className="font-mono font-bold text-orange-600">{project.projectCode}</span>
            {ancestorChain.length > 0 && (
              <span className="ml-1 rounded bg-orange-50 border border-orange-200/80 px-1.5 py-0.2 text-[10px] font-bold text-orange-700">
                Layer {currentDepth + 1}
              </span>
            )}
          </div>

          {/* Row 2: Flush-Left Title + Snug Custom Pills + Right Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-extrabold tracking-tight text-slate-900">{project.title}</h2>

                {/* Snug Custom Methodology Pill Dropdown */}
                {!canSwitchMethodology ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      METHODOLOGY_BADGE[methodKey] || METHODOLOGY_BADGE.SCRUM
                    }`}
                  >
                    <span>{methodKey}</span>
                  </span>
                ) : (
                  <div className="relative">
                    <button
                      type="button"
                      disabled={switchingMethodology}
                      onClick={() => setOpenMenu(openMenu === 'methodology' ? null : 'methodology')}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider transition ${
                        METHODOLOGY_BADGE[methodKey] || METHODOLOGY_BADGE.SCRUM
                      }`}
                    >
                      <span>{methodKey}</span>
                      <ChevronDown className="h-3 w-3 opacity-70" />
                    </button>
                    {openMenu === 'methodology' && (
                      <div className="absolute left-0 mt-1 w-36 rounded-xl border border-slate-200 bg-white p-1 shadow-xl z-40">
                        {['SCRUM', 'KANBAN', 'AGILE', 'WATERFALL', 'HYBRID'].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              setOpenMenu(null);
                              if (m !== methodKey) void handleChangeMethodology(m);
                            }}
                            className={`w-full text-left rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                              m === methodKey ? 'bg-orange-50 text-orange-700 font-bold' : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Snug Custom Status Pill Dropdown */}
                {canChangeStatus && onAdvanceStatus ? (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenMenu(openMenu === 'status' ? null : 'status')}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-700 hover:bg-slate-100 transition"
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${project.status === 'ACTIVE' ? 'bg-emerald-500' : project.status === 'COMPLETED' ? 'bg-blue-500' : 'bg-amber-500'}`} />
                      <span>
                        {({
                          DRAFT_PROPOSAL: 'Draft',
                          SUBMITTED_FOR_APPROVAL: 'Review',
                          ACTIVE: 'Active',
                          ON_HOLD: 'On Hold',
                          DELIVERY_ACCEPTANCE: 'Acceptance',
                          COMPLETED: 'Completed',
                        } as Record<string, string>)[project.status] || project.status}
                      </span>
                      <ChevronDown className="h-3 w-3 text-slate-400" />
                    </button>
                    {openMenu === 'status' && (
                      <div className="absolute left-0 mt-1 w-36 rounded-xl border border-slate-200 bg-white p-1 shadow-xl z-40">
                        {[
                          ['ACTIVE', 'Active'],
                          ['ON_HOLD', 'On Hold'],
                          ['DELIVERY_ACCEPTANCE', 'Acceptance'],
                          ['COMPLETED', 'Completed'],
                          ['DRAFT_PROPOSAL', 'Draft'],
                        ].map(([val, lbl]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => {
                              setOpenMenu(null);
                              if (val !== project.status) void onAdvanceStatus(project.id, val);
                            }}
                            className={`w-full text-left rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                              val === project.status ? 'bg-slate-100 text-slate-900 font-bold' : 'text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    {project.status}
                  </span>
                )}
              </div>
              {project.description && (
                <p className="text-xs text-slate-500 max-w-3xl leading-relaxed">{project.description}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {project.githubRepoUrl && (
                <a
                  href={project.githubRepoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  <FolderGit2 className="h-3.5 w-3.5 text-slate-500" />
                  <span>{project.githubBranch || 'main'}</span>
                  <ExternalLink className="h-3 w-3 text-slate-400" />
                </a>
              )}
              {canSaveTemplate && (
                <button
                  type="button"
                  disabled={savingTemplate}
                  onClick={() => void handleSaveProjectAsTemplate()}
                  title="Save this project's complete structure (Methodology, Workflow, Sub-Projects, Milestones, Sprints, Docs/PRDs, QA Suite & Starter Stories) into the Templates gallery"
                  className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-orange-300 hover:bg-orange-50/40 transition"
                >
                  <Sparkles className="h-3.5 w-3.5 text-orange-600" />
                  <span>{savingTemplate ? 'Saving Template...' : 'Save as Template'}</span>
                </button>
              )}
              {canCreateIssue && onOpenNewIssue && (
                <button
                  type="button"
                  onClick={() => onOpenNewIssue(project.id)}
                  className="inline-flex items-center gap-1.5 h-8 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white shadow-2xs hover:bg-slate-800 transition"
                >
                  <Plus className="h-3.5 w-3.5" /> New Issue
                </button>
              )}
              {canRaiseFund && (
                <button
                  type="button"
                  onClick={() => setShowFundModal(true)}
                  className="inline-flex items-center gap-1.5 h-8 rounded-lg bg-orange-600 px-3.5 text-xs font-semibold text-white shadow-2xs hover:bg-orange-700 transition"
                >
                  <Plus className="h-3.5 w-3.5" /> Raise Fund Request
                </button>
              )}
              {canDeleteProjectBtn && onDeleteProject && (
                <button
                  type="button"
                  disabled={deletingProject}
                  onClick={async () => {
                    if (!window.confirm(`Permanently delete project "${project.title}" (${project.projectCode})?`)) return;
                    setDeletingProject(true);
                    try {
                      await onDeleteProject(project.id);
                    } finally {
                      setDeletingProject(false);
                    }
                  }}
                  title="Delete Project"
                  className="inline-flex items-center gap-1 h-8 rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 transition disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{deletingProject ? 'Deleting...' : 'Delete'}</span>
                </button>
              )}
            </div>
          </div>
          {templateSavedToast && (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 flex items-center justify-between">
              <span>✦ {templateSavedToast}</span>
              <button type="button" onClick={() => setTemplateSavedToast(null)}>✕</button>
            </div>
          )}
        </div>
      </div>

      {/* Main Workspace (Left/Center) + Vertical Right-Hand Project Navigation Rail */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_236px] gap-4 items-start">
        <div className="min-w-0 space-y-4">
      {/* Methodology-Specific Workspace Views */}
      {(tab === 'primary' || tab === 'secondary' || tab === 'tertiary') && (
        <>
          {hasSubProjects && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIncludeSubProjects(true)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    includeSubProjects
                      ? 'bg-orange-600 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <FolderTree className="h-3.5 w-3.5" />
                  All in Tree ({subtreeProjItems.length} tasks · {descendantProjectCount} sub-project{descendantProjectCount === 1 ? '' : 's'})
                </button>
                <button
                  type="button"
                  onClick={() => setIncludeSubProjects(false)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    !includeSubProjects
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Direct Only ({directProjItems.length})
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-500">
                  Grouped cleanly by project &amp; sub-project
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSubViewMode('tree');
                    setTab('subprojects');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-[11px] font-bold text-orange-700 hover:bg-orange-100 transition"
                >
                  <FolderTree className="h-3 w-3" /> Task Tree View
                </button>
              </div>
            </div>
          )}
          {staffMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-2xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMyTasksOnly(false)}
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                    !myTasksOnly ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Team Board ({projItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMyTasksOnly(true)}
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                    myTasksOnly ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  My Tasks Only ({projItems.filter((w: any) => w.assigneeId === actorId).length})
                </button>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                {isRegularStaff
                  ? 'You can view team progress and move/update tasks assigned to you.'
                  : 'Project Team Lead view · Full board control'}
              </span>
            </div>
          )}
          <ProjectMethodologyWorkspace
            project={project}
            subtreeProjects={includeSubProjects ? subtreeEntries : [{ project, depth: 0 }]}
            workItems={
              staffMode && myTasksOnly
                ? projItems.filter((w: any) => w.assigneeId === actorId)
                : projItems
            }
            milestones={milestones}
            sprints={sprints}
            releases={releases}
            staffOptions={staffOptions}
            timeEntries={timeEntries}
            savedViews={savedViews}
            automationRules={automationRules}
            projFinance={projFinance}
            depEdges={depEdges}
            subView={tab}
            canManage={canManageBoard}
            canDelete={canDeleteIssueBtn}
            actorId={actorId}
            actorPermissions={staffMode ? undefined : permActor}
            onSelectWorkItem={onSelectWorkItem}
            onPatchWorkItem={onPatchWorkItem}
            onOpenNewIssue={(defaults) => onOpenNewIssue?.(project.id, defaults)}
            onRefresh={onRefresh}
          />
        </>
      )}

      {tab === 'docs_product' && (
        <ProductDocsStudio
          project={project}
          workItems={projItems}
          staffOptions={staffOptions}
          actorPermissions={staffMode ? undefined : permActor}
          onPatchWorkItem={onPatchWorkItem}
          onSelectWorkItem={onSelectWorkItem}
          onRefresh={onRefresh}
        />
      )}

      {tab === 'resources_time' && (
        <ProjectResourceTimesheetHub
          project={project}
          workItems={projItems}
          timeEntries={timeEntries}
          staffOptions={staffOptions}
          actorPermissions={staffMode ? undefined : permActor}
          onSelectWorkItem={onSelectWorkItem}
          onRefresh={onRefresh}
        />
      )}

      {tab === 'raid_governance' && (
        <ProjectRaidGovernanceHub
          project={project}
          workItems={projItems}
          depEdges={depEdges}
          staffOptions={staffOptions}
          actorPermissions={staffMode ? undefined : permActor}
          onRefresh={onRefresh}
        />
      )}

      {tab === 'production_ops' && (
        <ProductionAndIntegrationsHub
          project={project}
          workItems={projItems}
          releases={releases.filter((r: any) => r.projectId === project.id || !r.projectId)}
          testCases={testCases}
          staffOptions={staffOptions}
          actorRole={actorRole}
          actorPermissions={staffMode ? undefined : permActor}
          onRefresh={onRefresh}
        />
      )}

      {tab === 'subprojects' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-orange-700">
                <FolderTree className="h-3 w-3" /> Level {currentDepth + 1} · {subProjects.length} Direct ({descendantProjectCount} Total in Tree) · {subtreeProjItems.length} Tasks
              </span>
              <h3 className="text-base font-black text-slate-900 mt-1">Project Tree &amp; Grouped Tasks under {project.title}</h3>
              <p className="text-xs text-slate-500">
                Every project and sub-project displays its own direct tasks and nested sub-projects cleanly grouped without mixing them up.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                placeholder="Filter sub-projects or tasks..."
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
              />
              {subViewMode === 'tree' && (
                <button
                  type="button"
                  onClick={() => setShowTreeTasks((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                    showTreeTasks
                      ? 'border-orange-200 bg-orange-50 text-orange-700'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {showTreeTasks ? 'Tasks Visible' : 'Show Tasks'}
                </button>
              )}
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setSubViewMode('tree')}
                  className={`rounded-md px-2.5 py-1 ${subViewMode === 'tree' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                >
                  Tree
                </button>
                <button
                  type="button"
                  onClick={() => setSubViewMode('cards')}
                  className={`rounded-md px-2.5 py-1 ${subViewMode === 'cards' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                >
                  Cards
                </button>
              </div>
              {currentDepth < 99 && subProjects.length < 100 && canCreateSubProject && (
                <button
                  type="button"
                  onClick={() => setShowSubProjectModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-orange-700"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Sub-Project
                </button>
              )}
            </div>
          </div>

          {subProjects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
              <FolderTree className="h-8 w-8 text-slate-300 mx-auto" />
              <div className="text-sm font-black text-slate-800">No Sub-Projects Yet</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Break <strong>{project.title}</strong> into dedicated sub-projects (e.g. Staff App, GMD App, Backend API) — each with its own Sub-Project Lead, methodology, and GitHub repo.
              </p>
              {currentDepth < 99 && canCreateSubProject && (
                <button
                  type="button"
                  onClick={() => setShowSubProjectModal(true)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
                >
                  <Plus className="h-3.5 w-3.5" /> Create First Sub-Project
                </button>
              )}
            </div>
          ) : subViewMode === 'tree' ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-extrabold text-orange-700">{project.projectCode}</span>
                  <span className="text-sm font-black text-slate-900">{project.title}</span>
                  <span className="rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-700">
                    {subtreeProjItems.filter((w) => isCompletedWorkItemStatus(w.status)).length}/{subtreeProjItems.length} total tasks
                  </span>
                </div>
                {onOpenNewIssue && (
                  <button
                    type="button"
                    onClick={() => onOpenNewIssue(project.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-orange-300"
                  >
                    <Plus className="h-3 w-3" /> Add Direct Task
                  </button>
                )}
              </div>
              {renderGroupedTaskList(project)}
              {renderTreeBranch(project.id, 1)}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {subProjects
                .filter((sp) =>
                  !subSearch.trim() ||
                  String(sp.title || '').toLowerCase().includes(subSearch.toLowerCase()) ||
                  String(sp.projectCode || '').toLowerCase().includes(subSearch.toLowerCase())
                )
                .map((sp) => {
                  const spRollup = getProjectRollupStats(sp.id, allProjects, workItems);
                  const spPct = spRollup.progressPct;
                  const nestedCount = spRollup.totalDescendantCount;
                  return (
                    <div
                      key={sp.id}
                      onClick={() => onOpenProjectHub?.(sp)}
                      className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-orange-300 hover:shadow-md transition flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-orange-700">{sp.projectCode}</span>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${METHODOLOGY_BADGE[String(sp.methodology || 'SCRUM').toUpperCase()] || METHODOLOGY_BADGE.SCRUM}`}>
                            {sp.methodology}
                          </span>
                        </div>
                        <h4 className="text-sm font-black text-slate-900">{sp.title}</h4>
                        {sp.description && <p className="text-xs text-slate-500 line-clamp-2">{sp.description}</p>}
                      </div>
                      <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                          <span>Lead: <strong className="text-slate-800">{sp.teamLead?.legalName || 'Unassigned'}</strong></span>
                          {nestedCount > 0 && (
                            <span className="rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-700">
                              {nestedCount} nested
                            </span>
                          )}
                        </div>
                        {sp.githubRepoUrl && (
                          <div className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500 truncate max-w-full">
                            <FolderGit2 className="h-3 w-3 shrink-0" /> {sp.githubRepoUrl}
                          </div>
                        )}
                        <div>
                          <div className="flex justify-between text-[10px] font-bold text-slate-500 mb-1">
                            <span>
                              Delivery ({spRollup.totalDoneCount}/{spRollup.totalTaskCount} issues
                              {nestedCount > 0 ? ` · ${spRollup.directTaskCount} direct` : ''})
                            </span>
                            <span>{spPct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-full rounded-full bg-orange-600" style={{ width: `${spPct}%` }} />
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

      {tab === 'finance' && !staffMode && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Approved Budget</div>
              <div className="mt-1 text-xl font-black text-slate-900">
                {fmtNgn(projFinance?.budgetNgn || project.approvedBudgetNgn || project.proposedBudgetNgn || 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Committed Requests</div>
              <div className="mt-1 text-xl font-black text-orange-700">{fmtNgn(projFinance?.committedNgn || 0)}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Disbursed Cash</div>
              <div className="mt-1 text-xl font-black text-emerald-700">{fmtNgn(projFinance?.disbursedNgn || 0)}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Burn vs Delivery</div>
              <div className="mt-1 text-sm font-black text-slate-900">
                {projFinance?.budgetBurnPct || 0}% Spent · {projFinance?.workCompletionPct || 0}% Done
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-4">Request #</th>
                  <th className="py-2.5 px-4">Title</th>
                  <th className="py-2.5 px-4">Requested By</th>
                  <th className="py-2.5 px-4">Amount</th>
                  <th className="py-2.5 px-4">Approval</th>
                  <th className="py-2.5 px-4">Payment</th>
                  <th className="py-2.5 px-4">Accountability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {projExpenditures.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No fund requests linked to this project yet. Click &ldquo;Raise Project Fund Request&rdquo; above.
                    </td>
                  </tr>
                ) : (
                  projExpenditures.map((e: any) => (
                    <tr key={e.id}>
                      <td className="py-2.5 px-4 font-mono font-bold text-slate-700">{e.requestNumber}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{e.title}</td>
                      <td className="py-2.5 px-4 text-slate-600">{e.requester?.legalName}</td>
                      <td className="py-2.5 px-4 font-bold text-slate-900">{fmtNgn(Number(e.amountMinor || 0) / 100)}</td>
                      <td className="py-2.5 px-4 font-semibold">{e.approvalStatus}</td>
                      <td className="py-2.5 px-4 font-semibold">{e.paymentStatus}</td>
                      <td className="py-2.5 px-4 font-semibold">{e.accountabilityStatus}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'staff' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h4 className="text-sm font-bold text-slate-900">Project Team, Attendance &amp; Leave Availability</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(project.members || []).map((m: any) => {
              const att = attendanceToday[m.employeeId];
              const empLeave = leaves.find((l: any) => l.employeeId === m.employeeId);
              return (
                <div key={m.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <AssigneeAvatarChip name={m.employee?.legalName || 'Member'} size={28} />
                    <div>
                      <div className="text-xs font-bold text-slate-900">{m.employee?.legalName}</div>
                      <div className="text-[11px] text-slate-500">
                        {m.projectRole} · {m.allocationPercent}% allocation
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    {empLeave ? (
                      <span className="rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        Leave {empLeave.startDate} → {empLeave.endDate}
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        {att?.status || 'AVAILABLE'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'kpi' && !staffMode && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Link Project to Strategic BEMS KPI</h4>
              <p className="text-xs text-slate-500">Connects project milestones and completion directly to HR Performance KPIs.</p>
            </div>
            <select
              value={project.kpiDefinitionId || ''}
              disabled={!canLinkKpi}
              onChange={(e) => linkKpi(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-60"
            >
              <option value="">No KPI linked</option>
              {kpis.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.title} ({k.targetMetric})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {projMilestones.map((m) => (
              <div key={m.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="font-bold text-slate-900">{m.title}</div>
                <div className="text-slate-500 mt-0.5">Weight: {m.weightPercent}% · {m.status}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'dependencies' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h4 className="text-sm font-bold text-slate-900">Work Item Dependency &amp; Blocker Map</h4>
          {depEdges.length === 0 ? (
            <p className="text-xs text-slate-500">
              No dependencies linked in this project yet. Open any work item to add &ldquo;Blocks / Blocked By&rdquo; links.
            </p>
          ) : (
            <div className="space-y-2">
              {depEdges.map((edge, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <span className="rounded-lg border border-orange-200 bg-white px-2.5 py-1 font-bold text-slate-900">
                    <span className="font-mono text-orange-700 mr-1">{edge.fromKey}</span>
                    {edge.fromTitle}
                  </span>
                  <span className="rounded bg-red-50 border border-red-200 px-2 py-0.5 text-[10px] font-bold text-red-700">
                    {edge.type.replace(/_/g, ' ')} →
                  </span>
                  <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-900">
                    <span className="font-mono text-slate-600 mr-1">{edge.toKey}</span>
                    {edge.toTitle}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
        </div>

        {/* Vertical Right-Hand Project Navigation Rail */}
        <aside className="xl:sticky xl:top-4 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-sm space-y-3">
          {[
            {
              group: `${methodKey} Execution`,
              items: isRegularStaff ? methodologyTabs.filter((t) => t.id === 'primary') : methodologyTabs,
            },
            {
              group: 'Product & Systems',
              items: [
                ...(staffMode || canCat('product_docs')
                  ? [
                      {
                        id: 'docs_product',
                        label: 'Charter, Discovery & PRDs',
                        count: (project.documents || []).length + (project.members || []).length,
                        icon: BookOpen,
                      },
                    ]
                  : []),
                ...(!isRegularStaff && canCat('integrations_qa')
                  ? [
                      {
                        id: 'production_ops',
                        label: 'Integrations, Vault & QA',
                        count:
                          releases.filter((r: any) => r.projectId === project.id || !r.projectId).length +
                          (project.credentialEntries || []).length +
                          (project.staffHandovers || []).length,
                        icon: Rocket,
                      },
                    ]
                  : []),
                ...(!isRegularStaff && canCat('raid_governance')
                  ? [
                      {
                        id: 'raid_governance',
                        label: 'RAID, Changes & Status',
                        count:
                          (project.risks || []).length +
                          (project.changeRequests || []).length +
                          (project.decisions || []).length,
                        icon: ShieldAlert,
                      },
                    ]
                  : []),
              ],
            },
            {
              group: staffMode ? 'Team & Scope' : 'Team, Scope & Finance',
              items: [
                ...(staffMode || canCat('workload') || canCat('project_chat')
                  ? [
                      {
                        id: 'resources_time',
                        label: isRegularStaff ? 'My Time & Chat' : 'Capacity, Time & Chat',
                        count: (timeEntries || []).filter((t: any) => t.projectId === project.id || t.project?.id === project.id).length,
                        icon: Clock,
                      },
                    ]
                  : []),
                ...(staffMode || canCat('projects')
                  ? [{ id: 'subprojects', label: 'Sub-Projects', count: descendantProjectCount, icon: FolderTree }]
                  : []),
                ...(!staffMode && canAct('reports', 'view_reports_finance')
                  ? [{ id: 'finance', label: 'Finance & Burn', count: projExpenditures.length, icon: DollarSign }]
                  : []),
                ...(!isRegularStaff && (canCat('projects') || canCat('teams') || canCat('staff_timelines'))
                  ? [{ id: 'staff', label: 'Staff & Leave', count: (project.members || []).length, icon: Users }]
                  : []),
                ...(!staffMode && (canLinkKpi || canCat('portfolios'))
                  ? [{ id: 'kpi', label: 'Strategic KPIs', icon: Award }]
                  : []),
                ...(!isRegularStaff && canCat('issues')
                  ? [{ id: 'dependencies', label: 'Dependencies', count: depEdges.length, icon: GitBranch }]
                  : []),
              ],
            },
          ]
            .filter((sec) => sec.items.length > 0)
            .map((sec) => (
            <div key={sec.group} className="space-y-1">
              <div className="px-2.5 pt-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {sec.group}
              </div>
              {sec.items.map((t: any) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition ${
                      active
                        ? 'bg-orange-50 text-orange-700 border border-orange-200/80 font-bold shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-orange-600' : 'text-slate-400'}`} />
                      <span className="truncate">{t.label}</span>
                    </span>
                    {typeof t.count === 'number' && (
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                          active ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {t.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </aside>
      </div>

      {showSubProjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <form onSubmit={createSubProject} className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-3.5 text-xs">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[10px] font-bold text-orange-700">
                <FolderTree className="h-3 w-3" /> Attached to {project.projectCode} · {project.title}
              </span>
              <h4 className="text-base font-black text-slate-900 mt-1">Create Sub-Project ({subProjects.length + 1}/100)</h4>
              <p className="text-[11px] text-slate-500">Inherits Portfolio &amp; Subsidiary automatically. Can use its own repository or share one.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Sub-Project Name</label>
                <input
                  required
                  value={subProjectForm.title}
                  onChange={(e) => setSubProjectForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Staff Mobile App or GMD App"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Methodology</label>
                <select
                  value={subProjectForm.methodology}
                  onChange={(e) => setSubProjectForm((p) => ({ ...p, methodology: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-semibold"
                >
                  {['SCRUM', 'KANBAN', 'AGILE', 'WATERFALL', 'HYBRID'].map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Priority</label>
                <select
                  value={subProjectForm.priority}
                  onChange={(e) => setSubProjectForm((p) => ({ ...p, priority: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-semibold"
                >
                  {['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((pr) => <option key={pr} value={pr}>{pr}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Budget (NGN)</label>
                <input
                  type="number"
                  min={0}
                  value={subProjectForm.proposedBudget}
                  onChange={(e) => setSubProjectForm((p) => ({ ...p, proposedBudget: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Sub-Project Lead</label>
                <select
                  value={subProjectForm.teamLeadId}
                  onChange={(e) => setSubProjectForm((p) => ({ ...p, teamLeadId: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2"
                >
                  <option value="">Select Sub-Project Lead...</option>
                  {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.legalName}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                  <label className="font-bold text-slate-700">GitHub Repository URL</label>
                  <div className="flex flex-wrap items-center gap-1">
                    {project.githubRepoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setSubProjectForm((p) => ({
                            ...p,
                            githubRepoUrl: project.githubRepoUrl || '',
                            githubBranch: project.githubBranch || 'main',
                          }))
                        }
                        className="rounded border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-700 hover:bg-orange-100"
                      >
                        Use Parent Repo
                      </button>
                    )}
                    {subProjects.some((sp) => sp.githubRepoUrl) && (
                      <select
                        value=""
                        onChange={(e) => {
                          const src = subProjects.find((sp) => sp.id === e.target.value);
                          if (!src) return;
                          setSubProjectForm((p) => ({
                            ...p,
                            githubRepoUrl: src.githubRepoUrl || '',
                            githubBranch: src.githubBranch || 'main',
                          }));
                        }}
                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                      >
                        <option value="">Share sibling repo...</option>
                        {subProjects
                          .filter((sp) => sp.githubRepoUrl)
                          .map((sp) => (
                            <option key={sp.id} value={sp.id}>{sp.title}</option>
                          ))}
                      </select>
                    )}
                  </div>
                </div>
                <input
                  value={subProjectForm.githubRepoUrl}
                  onChange={(e) => setSubProjectForm((p) => ({ ...p, githubRepoUrl: e.target.value }))}
                  placeholder="https://github.com/org/sub-repo"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Branch</label>
                <input
                  value={subProjectForm.githubBranch}
                  onChange={(e) => setSubProjectForm((p) => ({ ...p, githubBranch: e.target.value }))}
                  placeholder="main"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <textarea
              rows={2}
              value={subProjectForm.description}
              onChange={(e) => setSubProjectForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Sub-project scope & objectives..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSubProjectModal(false)} className="rounded-lg border border-slate-200 px-3.5 py-1.5 font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={creatingSub} className="rounded-lg bg-orange-600 px-4 py-1.5 font-bold text-white hover:bg-orange-700">
                {creatingSub ? 'Creating...' : 'Create Sub-Project'}
              </button>
            </div>
          </form>
        </div>
      )}

      {showFundModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <form onSubmit={raiseFundRequest} className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3">
            <h4 className="text-sm font-bold text-slate-900">Raise Project Fund Request ({project.projectCode})</h4>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Requesting Staff / Fund Recipient</label>
              <select
                value={fundForm.requestedById}
                onChange={(e) => setFundForm((p) => ({ ...p, requestedById: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="">Myself (Current Signed-In User)</option>
                {staffOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.legalName}{s.jobTitle ? ` (${s.jobTitle})` : ''}{s.employeeNumber ? ` · ${s.employeeNumber}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <input
              required
              value={fundForm.title}
              onChange={(e) => setFundForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Expense title (e.g. Server hardware or field deployment)"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="number"
                min={1}
                value={fundForm.amountNgn}
                onChange={(e) => setFundForm((p) => ({ ...p, amountNgn: e.target.value }))}
                placeholder="Amount (NGN)"
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <select
                value={fundForm.category}
                onChange={(e) => setFundForm((p) => ({ ...p, category: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
              >
                <option value="OPERATIONS">OPERATIONS</option>
                <option value="IT_SOFTWARE">IT &amp; SOFTWARE</option>
                <option value="ASSET">ASSET / HARDWARE</option>
                <option value="TRAVEL">TRAVEL</option>
                <option value="LOGISTICS">LOGISTICS</option>
                <option value="MARKETING">MARKETING</option>
              </select>
            </div>
            <input
              required
              value={fundForm.deliverable}
              onChange={(e) => setFundForm((p) => ({ ...p, deliverable: e.target.value }))}
              placeholder="Expected deliverable / milestone output"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <textarea
              required
              rows={2}
              value={fundForm.justification}
              onChange={(e) => setFundForm((p) => ({ ...p, justification: e.target.value }))}
              placeholder="Business justification..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowFundModal(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-white">
                {submitting ? 'Submitting...' : 'Submit to GMD Approval'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
