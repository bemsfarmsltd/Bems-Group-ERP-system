import { formatTreeLaneLabel, type OrderedSubtreeEntry } from '@/lib/projects/project-tree';
import type { ProjectActorLike } from '@/lib/projects/project-permissions';

export type MethodologyKey = 'SCRUM' | 'KANBAN' | 'AGILE' | 'WATERFALL' | 'HYBRID';

export type SwimlaneMode = 'NONE' | 'PROJECT' | 'ASSIGNEE' | 'PRIORITY' | 'TYPE' | 'MILESTONE';
export type CardDensity = 'COMPACT' | 'DETAILED';

export interface WorkflowColumn {
  key: string;
  label: string;
  category: 'TODO' | 'IN_PROGRESS' | 'DONE';
  color: string;
  minWip?: number;
  maxWip?: number;
  collapsed?: boolean;
}

export interface BoardFilterState {
  search: string;
  priority: string;
  itemType: string;
  status: string;
  assigneeId: string; // '' | 'UNASSIGNED' | employeeId
  blockedOnly: boolean;
  milestoneId: string;
  sprintId: string;
  dueWindow: string; // '' | 'OVERDUE' | 'WEEK' | 'NO_DATE'
}

export interface CardDisplayPrefs {
  density: CardDensity;
  showPoints: boolean;
  showDueDate: boolean;
  showType: boolean;
  showAssignee: boolean;
  showSubtasks: boolean;
  showUserStory?: boolean;
  showDescription?: boolean;
  showPriorityLabel?: boolean;
  showSprintPhase?: boolean;
  showCycleAge?: boolean;
}

export const DEFAULT_FILTERS: BoardFilterState = {
  search: '',
  priority: 'ALL',
  itemType: 'ALL',
  status: 'ALL',
  assigneeId: '',
  blockedOnly: false,
  milestoneId: '',
  sprintId: '',
  dueWindow: '',
};

export const DEFAULT_CARD_PREFS: CardDisplayPrefs = {
  density: 'DETAILED',
  showPoints: true,
  showDueDate: true,
  showType: true,
  showAssignee: true,
  showSubtasks: true,
  showUserStory: true,
  showDescription: true,
  showPriorityLabel: true,
  showSprintPhase: true,
  showCycleAge: true,
};

export const DEFAULT_WORKFLOW_COLUMNS: WorkflowColumn[] = [
  { key: 'BACKLOG', label: 'Backlog', category: 'TODO', color: '#94a3b8', minWip: 0, maxWip: 0 },
  { key: 'TODO', label: 'To Do', category: 'TODO', color: '#475569', minWip: 0, maxWip: 8 },
  { key: 'IN_PROGRESS', label: 'In Progress', category: 'IN_PROGRESS', color: '#2563eb', minWip: 0, maxWip: 4 },
  { key: 'IN_REVIEW', label: 'In Review', category: 'IN_PROGRESS', color: '#f59e0b', minWip: 0, maxWip: 3 },
  { key: 'QA_TESTING', label: 'QA / Verify', category: 'IN_PROGRESS', color: '#9333ea', minWip: 0, maxWip: 3 },
  { key: 'DONE', label: 'Done', category: 'DONE', color: '#059669', minWip: 0, maxWip: 0 },
];

export const ISSUE_TYPE_STYLE: Record<string, string> = {
  EPIC: 'bg-purple-50 text-purple-700 border-purple-200',
  FEATURE: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  STORY: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  TASK: 'bg-blue-50 text-blue-700 border-blue-200',
  BUG: 'bg-red-50 text-red-700 border-red-200',
  SUBTASK: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const MILESTONE_STATUS_STYLE: Record<string, string> = {
  NOT_STARTED: 'bg-slate-100 text-slate-600 border-slate-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 border-blue-200',
  IN_REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DELAYED: 'bg-red-50 text-red-700 border-red-200',
};

export function parseWorkflowColumns(project: any): WorkflowColumn[] {
  const raw = project?.workflow?.statusesJson;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((c: any) => ({
          key: String(c.key || 'TODO').toUpperCase(),
          label: String(c.label || c.key || 'Column'),
          category: c.category === 'DONE' || c.category === 'IN_PROGRESS' ? c.category : 'TODO',
          color: String(c.color || '#475569'),
          minWip: Number(c.minWip || 0),
          maxWip: Number(c.maxWip || 0),
        }));
      }
    } catch {}
  }
  return DEFAULT_WORKFLOW_COLUMNS;
}

export function fmtDate(d?: string | null): string {
  if (!d) return '—';
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return String(d).slice(0, 10);
  return parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function daysBetween(start?: string | null, end?: string | null): number | null {
  if (!start || !end) return null;
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return null;
  return Math.ceil((e - s) / 86400000);
}

export function applyBoardFilters(items: any[], filters: BoardFilterState): any[] {
  const today = new Date().toISOString().slice(0, 10);
  const next7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  return items.filter((w) => {
    if (filters.blockedOnly && w.status !== 'BLOCKED' && !w.isBlocked) return false;
    if (filters.priority !== 'ALL' && w.priority !== filters.priority) return false;
    if (filters.itemType !== 'ALL' && String(w.itemType || 'TASK').toUpperCase() !== filters.itemType) return false;
    if (filters.status !== 'ALL' && w.status !== filters.status) return false;
    if (filters.assigneeId === 'UNASSIGNED' && w.assigneeId) return false;
    if (filters.assigneeId && filters.assigneeId !== 'UNASSIGNED' && w.assigneeId !== filters.assigneeId) return false;
    if (filters.milestoneId && w.milestoneId !== filters.milestoneId) return false;
    if (filters.sprintId && w.sprintId !== filters.sprintId) return false;
    if (filters.dueWindow === 'OVERDUE' && (!w.dueDate || w.dueDate >= today || w.status === 'DONE')) return false;
    if (filters.dueWindow === 'WEEK' && (!w.dueDate || w.dueDate < today || w.dueDate > next7)) return false;
    if (filters.dueWindow === 'NO_DATE' && w.dueDate) return false;
    if (filters.search.trim()) {
      const q = filters.search.toLowerCase();
      const hay = `${w.itemKey || ''} ${w.title || ''} ${w.description || ''} ${w.assignee?.legalName || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function groupItemsBySwimlane(
  items: any[],
  mode: SwimlaneMode,
  milestones: any[],
  subtreeProjects: OrderedSubtreeEntry[] = []
): Array<{ key: string; label: string; badge?: string; projectId?: string; depth?: number; items: any[] }> {
  if (mode === 'NONE') {
    return [{ key: 'ALL', label: 'All Work Items', items }];
  }
  const map = new Map<string, { label: string; badge?: string; projectId?: string; depth?: number; items: any[] }>();
  if (mode === 'PROJECT') {
    if (subtreeProjects.length > 0) {
      subtreeProjects.forEach((entry) => {
        map.set(entry.project.id, {
          label: formatTreeLaneLabel(entry),
          badge: entry.depth === 0 ? 'MAIN' : `L${entry.depth + 1}`,
          projectId: entry.project.id,
          depth: entry.depth,
          items: [],
        });
      });
    }
    items.forEach((w) => {
      const k = w.projectId || 'UNASSIGNED_PROJECT';
      if (!map.has(k)) {
        const projCode = w.project?.projectCode ? `${w.project.projectCode} · ` : '';
        const projTitle = w.project?.title || 'Project';
        map.set(k, { label: `${projCode}${projTitle}`, projectId: w.projectId || undefined, depth: 0, items: [] });
      }
      map.get(k)!.items.push(w);
    });
    return Array.from(map.entries())
      .map(([key, val]) => ({ key, ...val }))
      .filter((g) => g.items.length > 0 || subtreeProjects.length > 0);
  }
  if (mode === 'PRIORITY') {
    ['URGENT', 'HIGH', 'MEDIUM', 'LOW'].forEach((pr) =>
      map.set(pr, { label: pr === 'URGENT' ? 'Expedite · Urgent' : `${pr} Priority`, badge: pr, items: [] })
    );
    items.forEach((w) => {
      const k = w.priority || 'MEDIUM';
      if (!map.has(k)) map.set(k, { label: k, items: [] });
      map.get(k)!.items.push(w);
    });
  } else if (mode === 'ASSIGNEE') {
    items.forEach((w) => {
      const k = w.assigneeId || 'UNASSIGNED';
      const label = w.assignee?.legalName || 'Unassigned';
      if (!map.has(k)) map.set(k, { label, items: [] });
      map.get(k)!.items.push(w);
    });
  } else if (mode === 'TYPE') {
    items.forEach((w) => {
      const k = String(w.itemType || 'TASK').toUpperCase();
      if (!map.has(k)) map.set(k, { label: `${k}s`, badge: k, items: [] });
      map.get(k)!.items.push(w);
    });
  } else if (mode === 'MILESTONE') {
    milestones.forEach((m) => map.set(m.id, { label: m.title, badge: m.status, items: [] }));
    map.set('NONE', { label: 'No Phase / Milestone', items: [] });
    items.forEach((w) => {
      const k = w.milestoneId && map.has(w.milestoneId) ? w.milestoneId : 'NONE';
      map.get(k)!.items.push(w);
    });
  }
  return Array.from(map.entries())
    .map(([key, val]) => ({ key, ...val }))
    .filter((g) => g.items.length > 0 || mode === 'PRIORITY');
}

export interface DeepMethodologyProps {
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
  columns: WorkflowColumn[];
  filters: BoardFilterState;
  swimlane: SwimlaneMode;
  cardPrefs: CardDisplayPrefs;
  subView: string;
  onSelectWorkItem: (item: any) => void;
  onPatchWorkItem: (id: string, patch: Record<string, any>) => Promise<void>;
  onQuickCreateInline: (payload: {
    title: string;
    projectId?: string;
    status?: string;
    itemType?: string;
    sprintId?: string;
    milestoneId?: string;
    parentId?: string;
  }) => Promise<void>;
  onBulkUpdate: (ids: string[], patch: Record<string, any>) => Promise<void>;
  onRefresh: () => Promise<void>;
  canManage?: boolean;
  actorPermissions?: ProjectActorLike | null;
}

export async function postProjectAction(payload: Record<string, any>): Promise<any> {
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json().catch(() => ({}));
}
