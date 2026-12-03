'use client';

import React, { useMemo, useState } from 'react';
import {
  LayoutGrid,
  List as ListIcon,
  Plus,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  GitBranch,
  Crown,
  FolderTree,
  ChevronRight,
  ChevronDown,
  Network,
  CheckCircle2,
  Circle,
  Clock,
  ListChecks,
} from 'lucide-react';
import { AssigneeAvatarChip, PriorityBars } from './pmUiPrimitives';
import { getProjectRollupStats, isCompletedWorkItemStatus } from '@/lib/projects/project-tree';

interface ProjectsDirectoryViewProps {
  projects: any[];
  workItems: any[];
  ecosystem: any;
  onOpenProjectHub: (project: any) => void;
  onSelectWorkItem?: (item: any) => void;
  onOpenNewIssue?: (projectId: string) => void;
  onPatchProject: (id: string, patch: Record<string, any>) => Promise<void>;
  onOpenNewProject: (parentProjectId?: string) => void;
  onSeedStarter?: () => Promise<void>;
  seeding?: boolean;
  canCreateProject?: boolean;
  canCreateSubProject?: boolean;
  canCreateIssue?: boolean;
  canEditProject?: boolean;
}

const TASK_STATUS_STYLE: Record<string, string> = {
  BACKLOG: 'bg-slate-100 text-slate-600 border-slate-200',
  TODO: 'bg-slate-100 text-slate-700 border-slate-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 border-blue-200',
  IN_REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
  QA_TESTING: 'bg-purple-50 text-purple-700 border-purple-200',
  BLOCKED: 'bg-red-50 text-red-700 border-red-200',
  DONE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ACCEPTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const HEALTH_STYLE: Record<string, string> = {
  ON_TRACK: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  AT_RISK: 'bg-amber-50 border-amber-200 text-amber-700',
  OFF_TRACK: 'bg-red-50 border-red-200 text-red-700',
  PENDING_REVIEW: 'bg-slate-100 border-slate-200 text-slate-600',
};

const METHODOLOGY_STYLE: Record<string, string> = {
  SCRUM: 'bg-orange-50 border-orange-200 text-orange-700',
  KANBAN: 'bg-blue-50 border-blue-200 text-blue-700',
  AGILE: 'bg-indigo-50 border-indigo-200 text-indigo-700',
  WATERFALL: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  HYBRID: 'bg-purple-50 border-purple-200 text-purple-700',
};

const fmtNgn = (n: number) =>
  `₦${Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;

export default function ProjectsDirectoryView({
  projects,
  workItems,
  ecosystem,
  onOpenProjectHub,
  onSelectWorkItem,
  onOpenNewIssue,
  onPatchProject,
  onOpenNewProject,
  onSeedStarter,
  seeding,
  canCreateProject = true,
  canCreateSubProject = true,
  canCreateIssue = true,
  canEditProject = true,
}: ProjectsDirectoryViewProps) {
  const [view, setView] = useState<'cards' | 'tree' | 'table'>('cards');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [currentParentId, setCurrentParentId] = useState<string | null>(null);
  const [collapsedNodes, setCollapsedNodes] = useState<Record<string, boolean>>({});
  const [showTasksInTree, setShowTasksInTree] = useState<boolean>(true);

  const financeMap = useMemo(
    () => new Map<string, any>((ecosystem?.projectFinance || []).map((f: any) => [f.projectId, f])),
    [ecosystem]
  );

  const childrenMap = useMemo(() => {
    const map = new Map<string, any[]>();
    projects.forEach((p) => {
      const key = p.parentProjectId || '__ROOT__';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    });
    return map;
  }, [projects]);

  const countDescendants = (projectId: string, depth = 0): number => {
    if (depth > 100) return 0;
    const kids = childrenMap.get(projectId) || [];
    return kids.reduce((acc, k) => acc + 1 + countDescendants(k.id, depth + 1), 0);
  };

  // Onion Breadcrumb Chain (up to 100 layers)
  const breadcrumbChain = useMemo(() => {
    const chain: any[] = [];
    const seen = new Set<string>();
    let currId = currentParentId;
    while (currId && chain.length < 100) {
      if (seen.has(currId)) break;
      const found = projects.find((p) => p.id === currId);
      if (!found) break;
      seen.add(currId);
      chain.unshift(found);
      currId = found.parentProjectId || null;
    }
    return chain;
  }, [projects, currentParentId]);

  const activeParent = breadcrumbChain.length > 0 ? breadcrumbChain[breadcrumbChain.length - 1] : null;
  const rootProjects = useMemo(
    () => (childrenMap.get('__ROOT__') || []).filter((p) => statusFilter === 'ALL' || p.status === statusFilter),
    [childrenMap, statusFilter]
  );

  // Current Onion Layer Cards
  const currentLayerProjects = useMemo(() => {
    const raw = childrenMap.get(currentParentId || '__ROOT__') || [];
    return raw.filter((p) => statusFilter === 'ALL' || p.status === statusFilter);
  }, [childrenMap, currentParentId, statusFilter]);

  const allFiltered = useMemo(
    () => projects.filter((p) => statusFilter === 'ALL' || p.status === statusFilter),
    [projects, statusFilter]
  );

  // Recursive Visual Tree Board Branch Renderer (Projects + Grouped Tasks + Nested Sub-Projects)
  const renderTreeNode = (p: any, depth = 0): React.ReactNode => {
    if (depth > 100) return null;
    const kids = (childrenMap.get(p.id) || []).filter((k) => statusFilter === 'ALL' || k.status === statusFilter);
    const rollup = getProjectRollupStats(p.id, projects, workItems);
    const collapsed = Boolean(collapsedNodes[p.id]);
    const directTasks = workItems.filter((w) => w.projectId === p.id);
    const hasExpandableContent = kids.length > 0 || (showTasksInTree && directTasks.length > 0);
    const mStyle = METHODOLOGY_STYLE[String(p.methodology || 'SCRUM').toUpperCase()] || METHODOLOGY_STYLE.SCRUM;

    return (
      <div key={p.id} className="relative">
        <div className="flex items-start gap-2">
          {depth > 0 && (
            <div className="mt-5 h-px w-5 shrink-0 bg-orange-200" />
          )}
          <div className="flex-1 rounded-2xl border border-slate-200 bg-white shadow-sm hover:border-orange-300 transition overflow-hidden">
            <div className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {hasExpandableContent ? (
                  <button
                    type="button"
                    onClick={() => setCollapsedNodes((prev) => ({ ...prev, [p.id]: !collapsed }))}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:bg-orange-50 hover:border-orange-200 hover:text-orange-700"
                    title={collapsed ? 'Expand project & tasks' : 'Collapse project & tasks'}
                  >
                    {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                ) : (
                  <span className="h-2.5 w-2.5 rounded-full bg-orange-400 ml-1 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-bold text-orange-700">{p.projectCode}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-600">
                      {depth === 0 && !p.parentProjectId ? 'Main Project' : `Sub-Project · L${depth + 1}`}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${mStyle}`}>
                      {p.methodology || 'SCRUM'}
                    </span>
                    {rollup.totalDescendantCount > 0 && (
                      <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                        {kids.length} direct sub{rollup.totalDescendantCount > kids.length ? ` · ${rollup.totalDescendantCount} nested` : ''}
                      </span>
                    )}
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {rollup.totalDoneCount}/{rollup.totalTaskCount} tasks ({rollup.progressPct}%)
                    </span>
                  </div>
                  <h4
                    onClick={() => onOpenProjectHub(p)}
                    className="text-sm font-black text-slate-900 mt-1 cursor-pointer hover:text-orange-700 truncate"
                  >
                    {p.title}
                  </h4>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                    <span>Lead: <strong className="text-slate-700">{p.teamLead?.legalName || p.manager?.legalName || 'Unassigned'}</strong></span>
                    <span>·</span>
                    <span>
                      Direct: <strong className="text-slate-700">{directTasks.length}</strong>
                      {rollup.subTaskCount > 0 ? ` · In Sub-Projects: ${rollup.subTaskCount}` : ''}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {onOpenNewIssue && canCreateIssue && (
                  <button
                    type="button"
                    onClick={() => onOpenNewIssue(p.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-orange-300 hover:text-orange-700"
                  >
                    <Plus className="h-3 w-3" /> Task
                  </button>
                )}
                {depth < 99 && canCreateSubProject && (
                  <button
                    type="button"
                    onClick={() => onOpenNewProject(p.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-[11px] font-bold text-orange-700 hover:bg-orange-100"
                  >
                    <Plus className="h-3 w-3" /> Sub-project
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenProjectHub(p)}
                  className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-orange-700 transition"
                >
                  Open Hub <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>

            {/* Grouped Direct Tasks belonging directly to this project / sub-project */}
            {!collapsed && showTasksInTree && (
              <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    <ListChecks className="h-3 w-3 text-orange-600" />
                    Direct Tasks in {p.title} ({directTasks.length})
                  </span>
                </div>
                {directTasks.length === 0 ? (
                  <div className="text-[11px] text-slate-400 italic py-1">
                    No direct tasks on this node{rollup.subTaskCount > 0 ? ` — ${rollup.subTaskCount} task${rollup.subTaskCount === 1 ? '' : 's'} organized in sub-projects below.` : '.'}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {directTasks.map((task) => {
                      const done = isCompletedWorkItemStatus(task.status);
                      const statusStyle = TASK_STATUS_STYLE[String(task.status || 'TODO').toUpperCase()] || TASK_STATUS_STYLE.TODO;
                      return (
                        <div
                          key={task.id}
                          onClick={() => onSelectWorkItem?.(task)}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs transition ${
                            onSelectWorkItem ? 'cursor-pointer hover:border-orange-300 hover:bg-orange-50/30' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {done ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <Circle className="h-3.5 w-3.5 text-slate-300 shrink-0" />
                            )}
                            <PriorityBars priority={task.priority} />
                            {task.issueKey && (
                              <span className="font-mono text-[10.5px] font-bold text-slate-500 shrink-0">
                                {task.issueKey}
                              </span>
                            )}
                            <span className={`font-semibold truncate ${done ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                              {task.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {task.dueDate && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                                <Clock className="h-3 w-3" /> {String(task.dueDate).slice(0, 10)}
                              </span>
                            )}
                            {task.assignee?.legalName && (
                              <AssigneeAvatarChip name={task.assignee.legalName} size={20} />
                            )}
                            <span className={`rounded-full border px-2 py-0.5 text-[9.5px] font-extrabold uppercase ${statusStyle}`}>
                              {String(task.status || 'TODO').replace(/_/g, ' ')}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Recursive Child Branches (each with its own grouped tasks & nested sub-projects) */}
        {!collapsed && kids.length > 0 && (
          <div className="ml-6 mt-2.5 pl-4 border-l-2 border-orange-200/80 space-y-2.5">
            {kids.map((kid) => renderTreeNode(kid, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Filter & View Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', 'ACTIVE', 'APPROVED_PLANNED', 'DRAFT_PROPOSAL', 'COMPLETED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                statusFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {st === 'ALL'
                ? `Main Projects (${(childrenMap.get('__ROOT__') || []).length})`
                : st.replace(/_/g, ' ')}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setView('cards')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                view === 'cards' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Cards
            </button>
            <button
              type="button"
              onClick={() => setView('tree')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                view === 'tree' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Network className="h-3.5 w-3.5" /> Tree Board
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                view === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <ListIcon className="h-3.5 w-3.5" /> Table
            </button>
          </div>
          {(activeParent ? canCreateSubProject : canCreateProject) && (
            <button
              type="button"
              onClick={() => onOpenNewProject(currentParentId || undefined)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
            >
              <Plus className="h-3.5 w-3.5" /> {activeParent ? 'Add Sub-Project' : 'New Project'}
            </button>
          )}
        </div>
      </div>

      {/* Onion Layer Breadcrumb Bar (when drilled inside a Project or Sub-Project in Cards or Tree view) */}
      {(view === 'cards' || view === 'tree') && activeParent && (
        <div className="rounded-2xl border border-orange-200 bg-orange-50/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setCurrentParentId(activeParent.parentProjectId || null)}
              className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-white px-2.5 py-1 font-bold text-slate-700 hover:bg-orange-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Up 1 Layer
            </button>
            <button
              type="button"
              onClick={() => setCurrentParentId(null)}
              className="font-bold text-slate-600 hover:text-orange-700 hover:underline"
            >
              Main Projects
            </button>
            {breadcrumbChain.map((node, idx) => (
              <React.Fragment key={node.id}>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                {idx === breadcrumbChain.length - 1 ? (
                  <span className="font-black text-slate-900">
                    {node.title}{' '}
                    <span className="font-mono text-[10px] text-orange-700">({node.projectCode})</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCurrentParentId(node.id)}
                    className="font-bold text-slate-600 hover:text-orange-700 hover:underline"
                  >
                    {node.title}
                  </button>
                )}
              </React.Fragment>
            ))}
            <span className="rounded-full bg-white border border-orange-200 px-2 py-0.5 text-[10px] font-extrabold text-orange-700">
              Layer {breadcrumbChain.length + 1} · {currentLayerProjects.length}/100 Sub-Projects
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenProjectHub(activeParent)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:border-orange-300"
            >
              Open {activeParent.title} Hub <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* Empty State */}
      {projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
          <div className="text-sm font-bold text-slate-900">No projects in this workspace yet</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Create your first main project, then peel into sub-projects (up to 100 layers deep).
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onSeedStarter && (
              <button
                type="button"
                disabled={seeding}
                onClick={onSeedStarter}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-orange-400" />
                {seeding ? 'Loading Starter Workspace...' : 'Load BEMS Starter Workspace'}
              </button>
            )}
            {canCreateProject && (
              <button
                type="button"
                onClick={() => onOpenNewProject()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Plus className="h-3.5 w-3.5" /> Create Main Project
              </button>
            )}
          </div>
        </div>
      ) : view === 'tree' ? (
        /* Visual Tree Board View (Grouped Projects, Sub-Projects & Tasks) */
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Network className="h-4 w-4 text-orange-600" />
                  {activeParent ? `${activeParent.title} — Project & Task Tree` : 'Interactive Project & Task Tree Board'}
                </h3>
                <p className="text-xs text-slate-500">
                  Every project lists its direct tasks cleanly grouped alongside each nested sub-project and its tasks.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowTasksInTree((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    showTasksInTree
                      ? 'border-orange-300 bg-orange-50 text-orange-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  {showTasksInTree ? 'Tasks Visible' : 'Show Tasks'}
                </button>
                <button
                  type="button"
                  onClick={() => setCollapsedNodes({})}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<string, boolean> = {};
                    projects.forEach((proj) => { next[proj.id] = true; });
                    setCollapsedNodes(next);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100"
                >
                  Collapse All
                </button>
                <span className="text-[11px] font-bold text-slate-500">
                  {rootProjects.length} Main · {projects.length - rootProjects.length} Sub-Projects
                </span>
              </div>
            </div>
            <div className="space-y-3">
              {activeParent ? renderTreeNode(activeParent, 0) : rootProjects.map((root) => renderTreeNode(root, 0))}
            </div>
          </div>
        </div>
      ) : view === 'cards' ? (
        /* Onion Drill-Down Cards View */
        currentLayerProjects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2.5">
            <FolderTree className="h-8 w-8 text-slate-300 mx-auto" />
            <div className="text-sm font-black text-slate-900">
              No Sub-Projects inside {activeParent?.title || 'this layer'} yet
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Add sub-projects here to build the next layer of your tree (up to 100 sub-projects at this level).
            </p>
            {canCreateSubProject && (
              <button
                type="button"
                onClick={() => onOpenNewProject(activeParent?.id)}
                className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add Sub-Project under {activeParent?.title}
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {currentLayerProjects.map((p) => {
              const rollup = getProjectRollupStats(p.id, projects, workItems);
              const fin = financeMap.get(p.id);
              const hStyle = HEALTH_STYLE[p.healthStatus] || HEALTH_STYLE.ON_TRACK;
              const directSubs = childrenMap.get(p.id) || [];
              const totalNested = rollup.totalDescendantCount;
              const mStyle = METHODOLOGY_STYLE[String(p.methodology || 'SCRUM').toUpperCase()] || METHODOLOGY_STYLE.SCRUM;

              return (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-orange-300 hover:shadow transition flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <PriorityBars priority={p.priority} />
                        <span className="font-mono text-xs font-bold text-orange-700">{p.projectCode}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-extrabold ${mStyle}`}>
                          {p.methodology || 'SCRUM'}
                        </span>
                      </div>
                      <select
                        value={p.healthStatus}
                        disabled={!canEditProject}
                        onChange={(e) => onPatchProject(p.id, { healthStatus: e.target.value })}
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold disabled:opacity-75 ${hStyle}`}
                      >
                        <option value="ON_TRACK">On track</option>
                        <option value="AT_RISK">At risk</option>
                        <option value="OFF_TRACK">Off track</option>
                        <option value="PENDING_REVIEW">Pending</option>
                      </select>
                    </div>

                    <div>
                      <h4
                        onClick={() => (directSubs.length > 0 ? setCurrentParentId(p.id) : onOpenProjectHub(p))}
                        className="text-base font-extrabold text-slate-900 cursor-pointer hover:text-orange-700"
                      >
                        {p.title}
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                        {p.description || `${p.methodology} · ${p.organization?.legalName || 'BEMS'}`}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {(p.teamLead?.legalName || p.manager?.legalName) && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-800">
                            <Crown className="h-3 w-3" />
                            {activeParent ? 'Sub-Lead' : 'Lead'}: {p.teamLead?.legalName || p.manager?.legalName}
                          </span>
                        )}
                        {p.githubRepoUrl && (
                          <a
                            href={p.githubRepoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:border-orange-300"
                          >
                            <GitBranch className="h-3 w-3 text-orange-600" /> GitHub
                          </a>
                        )}
                        {directSubs.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setCurrentParentId(p.id)}
                            className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-extrabold text-indigo-700 hover:bg-indigo-100"
                          >
                            <FolderTree className="h-3 w-3" />
                            {directSubs.length} Sub-project{directSubs.length === 1 ? '' : 's'}
                            {totalNested > directSubs.length ? ` (${totalNested} nested)` : ''}
                            <ChevronRight className="h-3 w-3" />
                          </button>
                        )}
                        {canCreateSubProject && (
                          <button
                            type="button"
                            onClick={() => onOpenNewProject(p.id)}
                            className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:border-orange-400 hover:text-orange-600"
                          >
                            <Plus className="h-2.5 w-2.5" /> Sub-project
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Delivery & Budget Burn Progress (Rolled up across sub-projects) */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex justify-between text-[11px] font-semibold">
                        <span className="text-slate-600">
                          Delivery ({rollup.totalDoneCount}/{rollup.totalTaskCount} issues)
                          {rollup.subTaskCount > 0 && (
                            <span className="ml-1 text-[10px] font-medium text-slate-400">
                              ({rollup.directTaskCount} direct · {rollup.subTaskCount} in sub-projects)
                            </span>
                          )}
                        </span>
                        <span className="font-bold text-slate-900">{rollup.progressPct}%</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${Math.min(100, rollup.progressPct)}%` }}
                        />
                      </div>
                      {fin && fin.budgetNgn > 0 && (
                        <div className="flex justify-between text-[11px] text-slate-500 pt-0.5">
                          <span>Budget: {fmtNgn(fin.budgetNgn)}</span>
                          <span className="font-semibold text-orange-700">Burn: {fin.budgetBurnPct}%</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-2 min-w-0">
                      {p.manager?.legalName && <AssigneeAvatarChip name={p.manager.legalName} size={22} />}
                      <span className="text-[11px] font-medium text-slate-500 truncate">
                        {p.targetDate ? `Due ${p.targetDate}` : 'No target date'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {directSubs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentParentId(p.id);
                            setCollapsedNodes((prev) => ({ ...prev, [p.id]: false }));
                            setView('tree');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs font-bold text-orange-700 hover:bg-orange-100"
                        >
                          Open Tree <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenProjectHub(p)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-600 transition"
                      >
                        Open Hub <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Table View */
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-2.5 px-4">Project</th>
                <th className="py-2.5 px-4">Parent</th>
                <th className="py-2.5 px-4">Health</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Progress</th>
                <th className="py-2.5 px-4">Target Date</th>
                <th className="py-2.5 px-4">Workspace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allFiltered.map((p) => {
                const rollup = getProjectRollupStats(p.id, projects, workItems);
                return (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-bold text-slate-900">
                    <span className="font-mono text-orange-700 mr-2">{p.projectCode}</span>
                    {p.title}
                  </td>
                  <td className="py-2.5 px-4 text-slate-500">
                    {p.parentProject ? `${p.parentProject.projectCode} · ${p.parentProject.title}` : 'Main Project'}
                  </td>
                  <td className="py-2.5 px-4">
                    <select
                      value={p.healthStatus}
                      disabled={!canEditProject}
                      onChange={(e) => onPatchProject(p.id, { healthStatus: e.target.value })}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold disabled:opacity-70"
                    >
                      <option value="ON_TRACK">On track</option>
                      <option value="AT_RISK">At risk</option>
                      <option value="OFF_TRACK">Off track</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-slate-700">{p.status}</td>
                  <td className="py-2.5 px-4 font-bold text-slate-900">
                    {rollup.progressPct}%{' '}
                    <span className="font-normal text-slate-500">({rollup.totalDoneCount}/{rollup.totalTaskCount})</span>
                  </td>
                  <td className="py-2.5 px-4">
                    <input
                      type="date"
                      value={p.targetDate || ''}
                      disabled={!canEditProject}
                      onChange={(e) => onPatchProject(p.id, { targetDate: e.target.value || null })}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-xs disabled:opacity-70"
                    />
                  </td>
                  <td className="py-2.5 px-4">
                    <button
                      type="button"
                      onClick={() => onOpenProjectHub(p)}
                      className="rounded-lg bg-orange-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-orange-700"
                    >
                      Open Hub
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
