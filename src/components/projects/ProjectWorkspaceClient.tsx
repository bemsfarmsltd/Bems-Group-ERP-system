'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { hasCategoryAccess } from '@/lib/admin-permissions';
import { hasProjectAction, hasProjectCategory } from '@/lib/projects/project-permissions';
import {
  FolderKanban,
  Plus,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Layers,
  Target,
  GitBranch,
  Users,
  ShieldAlert,
  FileText,
  BarChart3,
  Settings,
  X,
  Download,
  Calendar as CalendarIcon,
  List as ListIcon,
  LayoutGrid,
  GanttChart,
  MessageSquare,
  Timer,
  Lock,
  ChevronRight,
} from 'lucide-react';
import { TabErrorBoundary } from '@/components/layout/TabErrorBoundary';
import { useGmdAccess } from '@/components/ai/useGmdAccess';
import { useAiFinancialManager } from '@/components/ai/useAiFinancialManager';
import { AiFinancialManagerDrawer } from '@/components/ai/AiFinancialManagerDrawer';
import { AmbientBottomAiBar } from '@/components/ai/AmbientBottomAiBar';
import { AiChatHistoryDrawer } from '@/components/ai/AiChatHistoryDrawer';
import { AiScreenEdgeGlow } from '@/components/ai/AiScreenEdgeGlow';
import { AiMotionEntryScreen } from '@/components/ai/AiMotionEntryScreen';
import { UniversalClickToAskProvider } from '@/components/ai/UniversalClickToAskProvider';
import ProjectOverviewSection from '@/components/projects/ProjectOverviewSection';
import ProjectIssuesWorkspace from '@/components/projects/ProjectIssuesWorkspace';
import QuickCreateIssueModal from '@/components/projects/QuickCreateIssueModal';
import ProjectTimelineView from '@/components/projects/ProjectTimelineView';
import ProjectChartsAndReports from '@/components/projects/ProjectChartsAndReports';
import ProjectReleasesView from '@/components/projects/ProjectReleasesView';
import ProjectTeamsLoopsSettings from '@/components/projects/ProjectTeamsLoopsSettings';
import CommandPaletteModal from '@/components/projects/CommandPaletteModal';
import ProjectHubView from '@/components/projects/ProjectHubView';
import ProjectEcosystemSection from '@/components/projects/ProjectEcosystemSection';
import ProjectsDirectoryView from '@/components/projects/ProjectsDirectoryView';
import ProjectInboxTriageView from '@/components/projects/ProjectInboxTriageView';
import ProjectCyclesCockpit from '@/components/projects/ProjectCyclesCockpit';
import ProjectWorkloadRebalancer from '@/components/projects/ProjectWorkloadRebalancer';
import ProjectPortfoliosOkrView from '@/components/projects/ProjectPortfoliosOkrView';
import ProjectStaffTimelinesView from '@/components/projects/ProjectStaffTimelinesView';
import ProjectHandoverVaultView from '@/components/projects/ProjectHandoverVaultView';
import ProjectTeamsChatView from '@/components/projects/ProjectTeamsChatView';
import type {
  ActivityLogRow,
  DisplayConfig,
  FilterConfig,
  LabelRow,
  LoopRuleRow,
  ProjectSectionId,
  ReleaseRow,
  SavedViewRow,
  SlaRuleRow,
  TeamRow,
  TestCaseRow,
} from '@/components/projects/pmTypes';

type NavItemDef = {
  id: ProjectSectionId;
  label: string;
  subtitle: string;
  icon: string;
};

const NAV_GROUPS: { label: string; items: NavItemDef[] }[] = [
  {
    label: 'WORKSPACE VIEWS',
    items: [
      { id: 'overview', label: 'Overview', subtitle: 'Customizable project & portfolio dashboard', icon: '⌂' },
      { id: 'templates', label: 'Templates', subtitle: 'Saved project systems & industry blueprints', icon: '✦' },
    ],
  },
  {
    label: 'INITIATE & STRUCTURE',
    items: [
      { id: 'portfolios', label: 'Portfolios & Goals', subtitle: 'Strategic objectives & OKRs', icon: '◎' },
      { id: 'projects', label: 'Projects & Sub-Projects', subtitle: 'Programs, sub-projects, Team Lead & GitHub', icon: '▤' },
      { id: 'teams', label: 'Teams & Scopes', subtitle: 'Teams, keys, members & cycle scopes', icon: '👥' },
      { id: 'staff_timelines', label: 'Staff & Timelines', subtitle: 'Assign staff, deadlines, SLA & payroll penalties', icon: '⏱' },
      { id: 'handover_vault', label: 'Docs, Vault & Media', subtitle: 'Staff docs, tech/tools, credentials & photos', icon: '🔐' },
    ],
  },
  {
    label: 'PLAN & EXECUTE',
    items: [
      { id: 'inbox', label: 'Intake & Triage', subtitle: 'Incoming requests & triage queue', icon: '✉' },
      { id: 'project_chat', label: 'Project Chat (Slack)', subtitle: 'Project, Sub-Project, Issue & DM loops, /slash commands & huddles', icon: '💬' },
    ],
  },
  {
    label: 'GOVERN & OPTIMIZE',
    items: [
      { id: 'workload', label: 'Workload & Rebalance', subtitle: 'Drag-to-rebalance, leave & attendance', icon: '◔' },
      { id: 'approvals', label: 'Approvals & Reviews', subtitle: 'Decisions & deliverable acceptance', icon: '✔' },
      { id: 'reports', label: 'Reports & Analytics', subtitle: 'Burndown, velocity, CFD & workload charts', icon: '▥' },
      { id: 'settings', label: 'Settings', subtitle: 'Cycles, loops, labels, SLAs, workflows & export', icon: '⚙' },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const WORK_ITEM_TYPES = [
  'TASK',
  'SUBTASK',
  'EPIC',
  'STORY',
  'BUG',
  'FEATURE',
  'IMPROVEMENT',
  'SPIKE',
  'INCIDENT',
  'CHANGE_REQUEST',
  'APPROVAL_ITEM',
  'OPERATIONAL_ACTION',
  'RECURRING_TASK',
] as const;

const WORK_STATUSES = [
  { key: 'BACKLOG', label: 'Backlog' },
  { key: 'TODO', label: 'To Do' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'IN_REVIEW', label: 'In Review' },
  { key: 'QA_TESTING', label: 'QA Testing' },
  { key: 'BLOCKED', label: 'Blocked' },
  { key: 'DONE', label: 'Done' },
  { key: 'ACCEPTED', label: 'Accepted' },
] as const;

function formatNaira(amount: number) {
  return `₦${Math.round(amount || 0).toLocaleString()}`;
}

export default function ProjectWorkspaceClient() {
  const [activeSection, setActiveSectionState] = useState<ProjectSectionId>('overview');

  const setActiveSection = useCallback((next: ProjectSectionId | ((prev: ProjectSectionId) => ProjectSectionId)) => {
    setSelectedProjectDossier(null);
    setActiveSectionState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('project');
        url.searchParams.delete('view');
        if (resolved === 'overview') {
          url.searchParams.delete('tab');
        } else {
          url.searchParams.set('tab', resolved);
        }
        window.history.pushState(null, '', url.toString());
      }
      return resolved;
    });
  }, []);

  const openProjectHubByObj = useCallback((proj: any | null) => {
    setSelectedProjectDossier(proj);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (proj?.id) {
        url.searchParams.set('project', proj.id);
      } else {
        url.searchParams.delete('project');
        url.searchParams.delete('view');
      }
      window.history.replaceState(null, '', url.toString());
    }
  }, []);

  useEffect(() => {
    const syncFromUrl = () => {
      if (typeof window === 'undefined') return;
      setSelectedProjectDossier(null);
      const tabParam = new URLSearchParams(window.location.search).get('tab') as ProjectSectionId | null;
      const valid =
        tabParam &&
        (ALL_NAV_ITEMS.some((i) => i.id === tabParam) ||
          ['backlog', 'sprints', 'roadmaps'].includes(tabParam));
      setActiveSectionState(valid ? tabParam : 'overview');
    };
    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);
  const [selectedSubsidiaryId, setSelectedSubsidiaryId] = useState<string>('');
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(true);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [isInspectMode, setIsInspectMode] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [data, setData] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [workView, setWorkView] = useState<'BOARD' | 'LIST' | 'TIMELINE' | 'CALENDAR'>('BOARD');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');
  const [selectedWorkItem, setSelectedWorkItem] = useState<any | null>(null);
  const [selectedProjectDossier, setSelectedProjectDossier] = useState<any | null>(null);

  // Modals
  const [showCreateProjectModal, setShowCreateProjectModal] = useState(false);
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [showCreateRiskModal, setShowCreateRiskModal] = useState(false);
  const [showCreateSprintModal, setShowCreateSprintModal] = useState(false);
  const [showCreatePortfolioModal, setShowCreatePortfolioModal] = useState(false);
  const [showCreateGoalModal, setShowCreateGoalModal] = useState(false);
  const [saveAsTemplateSourceId, setSaveAsTemplateSourceId] = useState('');
  const [saveAsTemplateName, setSaveAsTemplateName] = useState('');
  const [cloneModalTemplate, setCloneModalTemplate] = useState<any | null>(null);
  const [cloneForm, setCloneForm] = useState({
    title: '',
    organizationId: '',
    portfolioId: '',
    teamLeadId: '',
    proposedBudget: '0',
    startDate: new Date().toISOString().split('T')[0],
    targetDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    description: '',
  });

  const [pinnedWidgets, setPinnedWidgets] = useState<string[]>([
    'subprojects',
    'sla_alerts',
    'handover_compliance',
  ]);
  const togglePinnedWidget = (key: string) => {
    setPinnedWidgets((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const [projectForm, setProjectForm] = useState({
    title: '',
    organizationId: '',
    departmentId: '',
    portfolioId: '',
    goalId: '',
    parentProjectId: '',
    teamLeadId: '',
    githubRepoUrl: '',
    githubBranch: 'main',
    templateKey: 'SOFTWARE_DEV',
    projectType: 'SOFTWARE',
    methodology: 'SCRUM',
    priority: 'HIGH',
    visibility: 'COMPANY',
    proposedBudget: '0',
    startDate: new Date().toISOString().split('T')[0],
    targetDate: '',
    description: '',
    objectives: '',
    submitForApproval: true,
  });

  const [taskForm, setTaskForm] = useState({
    projectId: '',
    itemType: 'TASK',
    title: '',
    description: '',
    priority: 'MEDIUM',
    status: 'TODO',
    assigneeId: '',
    sprintId: '',
    dueDate: '',
    storyPoints: '3',
    estimatedHours: '4',
    acceptanceCriteria: '',
  });

  const [riskForm, setRiskForm] = useState({
    projectId: '',
    recordType: 'RISK',
    title: '',
    description: '',
    severity: 'HIGH',
    mitigationPlan: '',
  });

  const [sprintForm, setSprintForm] = useState({
    projectId: '',
    name: '',
    goal: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
    capacityPoints: '40',
  });

  const [portfolioForm, setPortfolioForm] = useState({
    name: '',
    description: '',
    organizationId: '',
    ownerId: '',
    status: 'ACTIVE',
  });
  const [goalForm, setGoalForm] = useState({
    title: '',
    description: '',
    portfolioId: '',
    organizationId: '',
    ownerId: '',
    measurementPeriod: 'Q4 2026',
    targetValue: '100',
    unit: '%',
    status: 'ON_TRACK',
  });
  const [commentText, setCommentText] = useState('');
  const [timeHours, setTimeHours] = useState('2');
  const [timeDesc, setTimeDesc] = useState('');

  const [ecosystemData, setEcosystemData] = useState<any>(null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);

  const loadWorkspace = useCallback(async (silentArg?: boolean | unknown) => {
    const silent = silentArg === true;
    const cacheKey = `bems_projects_ws_v1_${selectedSubsidiaryId || 'ALL'}`;
    if (!silent && typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          setData((prev: any) => prev || parsed);
          const urlProjId = new URLSearchParams(window.location.search).get('project');
          if (urlProjId && parsed?.projects?.length) {
            const found = parsed.projects.find((p: any) => p.id === urlProjId);
            if (found) setSelectedProjectDossier((prev: any) => prev || found);
          }
        }
      } catch {}
    }

    if (!silent) setLoading(true);
    setError(null);
    try {
      const qs = selectedSubsidiaryId ? `?subsidiaryId=${encodeURIComponent(selectedSubsidiaryId)}` : '';
      // Fetch ecosystem data independently so it never blocks core workspace rendering
      fetch(`/api/projects/ecosystem${qs}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((ecoJson) => {
          if (ecoJson) setEcosystemData(ecoJson);
        })
        .catch(() => {});

      const res = await fetch(`/api/projects${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load Project Management workspace');
      setData(json);
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify(json));
        } catch {}
        const urlProjId = new URLSearchParams(window.location.search).get('project');
        if (urlProjId && json.projects?.length) {
          const found = json.projects.find((p: any) => p.id === urlProjId);
          if (found) setSelectedProjectDossier(found);
        }
      }
      if (json.subsidiaries?.length > 0 && !projectForm.organizationId) {
        setProjectForm((p) => ({ ...p, organizationId: selectedSubsidiaryId || json.subsidiaries[0].id }));
      }
      if (json.projects?.length > 0 && !taskForm.projectId) {
        setTaskForm((p) => ({ ...p, projectId: json.projects[0].id }));
        setRiskForm((p) => ({ ...p, projectId: json.projects[0].id }));
        setSprintForm((p) => ({ ...p, projectId: json.projects[0].id }));
      }
    } catch (e: any) {
      if (!silent) setError(e.message || 'Failed to load Project Management workspace');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedSubsidiaryId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const subsidiaries: any[] = data?.subsidiaries || [];
  const activeSub = useMemo(
    () => (selectedSubsidiaryId ? subsidiaries.find((s) => s.id === selectedSubsidiaryId) || null : null),
    [subsidiaries, selectedSubsidiaryId]
  );

  const activeBrandColor = activeSub?.brandColor || '#ea580c';
  const activeBusinessName = activeSub?.legalName || 'BEMS Group';
  const activeLogoUrl = activeSub ? activeSub.logoUrl || null : '/bems-group-logo.png?v=20261024';

  const actorRoleUpper = String(data?.actor?.role || 'STAFF').toUpperCase();
  const userName = data?.actor?.legalName || 'Team Member';
  const isAiAuthorized = useGmdAccess(actorRoleUpper);

  const aiManager = useAiFinancialManager({
    userName,
    userRole: actorRoleUpper,
    businessId: activeSub?.id || 'BEMS-GROUP',
    currentPage: `Projects · ${ALL_NAV_ITEMS.find((i) => i.id === activeSection)?.label || 'Overview'}`,
    businessName: activeBusinessName,
    moduleDomain: 'projects',
  });

  // Ensure Custom Admins who don't have "overview" granted land directly on their first permitted section
  useEffect(() => {
    if (!data?.actor || actorRoleUpper !== 'CUSTOM_ADMIN') return;
    const isPermitted = hasCategoryAccess(
      actorRoleUpper,
      data.actor.customAdminPermissions,
      'projects',
      ['backlog', 'sprints', 'roadmaps'].includes(activeSection) ? 'issues' : activeSection
    );
    if (!isPermitted) {
      const firstAllowed = ALL_NAV_ITEMS.find((item) =>
        hasCategoryAccess(actorRoleUpper, data.actor.customAdminPermissions, 'projects', item.id)
      );
      if (firstAllowed) {
        setActiveSectionState(firstAllowed.id);
      }
    }
  }, [data?.actor, actorRoleUpper, activeSection]);

  // If a Custom Admin does not have access to the currently selected sidebar section (e.g. Overview),
  // automatically redirect them to their first permitted Project Management section.
  useEffect(() => {
    if (actorRoleUpper !== 'CUSTOM_ADMIN' || !data?.actor) return;
    if (hasProjectCategory(data.actor, activeSection)) return;
    const firstAllowed = ALL_NAV_ITEMS.find((item) => hasProjectCategory(data.actor, item.id));
    if (firstAllowed && firstAllowed.id !== activeSection) {
      setActiveSectionState(firstAllowed.id);
    }
  }, [actorRoleUpper, data?.actor, activeSection]);

  const postAction = async (url: string, payload: Record<string, unknown>, successMessage: string) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Action failed');
      setToast(successMessage);
      setTimeout(() => setToast(null), 4000);
      await loadWorkspace();
      return true;
    } catch (e: any) {
      setError(e.message || 'Action failed');
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const projects: any[] = data?.projects || [];
  const workItems: any[] = data?.workItems || [];
  const milestones: any[] = data?.milestones || [];
  const sprints: any[] = data?.sprints || [];
  const portfolios: any[] = data?.portfolios || [];
  const goals: any[] = data?.goals || [];
  const risks: any[] = data?.risks || [];
  const approvals: any[] = data?.approvals || [];
  const timeEntries: any[] = data?.timeEntries || [];
  const staffOptions: any[] = data?.staffOptions || [];
  const departments: any[] = data?.departments || [];
  const templates: any[] = data?.templates || [];
  const workflows: any[] = data?.workflows || [];
  const teams: TeamRow[] = data?.teams || [];
  const labels: LabelRow[] = data?.labels || [];
  const savedViews: SavedViewRow[] = data?.savedViews || [];
  const slaRules: SlaRuleRow[] = data?.slaRules || [];
  const releases: ReleaseRow[] = data?.releases || [];
  const testCases: TestCaseRow[] = data?.testCases || [];
  const automations: LoopRuleRow[] = data?.automations || [];
  const activityLogs: ActivityLogRow[] = data?.activityLogs || [];
  const statusUpdates: any[] = data?.statusUpdates || [];
  const subscribedWorkItemIds: string[] = data?.subscribedWorkItemIds || [];

  const [quickCreateDefaults, setQuickCreateDefaults] = useState<{ status?: string; dueDate?: string }>({});
  const [activeViewPreset, setActiveViewPreset] = useState<{
    filters?: Partial<FilterConfig>;
    display?: Partial<DisplayConfig>;
  }>({});

  const patchWorkItem = async (id: string, patch: Record<string, any>) => {
    // Instant (<15ms) optimistic UI update in React state so card drag/status/points feel zero-latency
    setData((prev: any) => {
      if (!prev?.workItems) return prev;
      const nextAssignee =
        patch.assigneeId !== undefined
          ? (prev.staffOptions || []).find((s: any) => s.id === patch.assigneeId) || null
          : undefined;
      const nextSprint =
        patch.sprintId !== undefined
          ? (prev.sprints || []).find((s: any) => s.id === patch.sprintId) || null
          : undefined;
      const nextMilestone =
        patch.milestoneId !== undefined
          ? (prev.milestones || []).find((m: any) => m.id === patch.milestoneId) || null
          : undefined;

      const updatedItems = prev.workItems.map((w: any) => {
        if (w.id !== id) return w;
        return {
          ...w,
          ...patch,
          ...(nextAssignee !== undefined ? { assignee: nextAssignee } : {}),
          ...(nextSprint !== undefined ? { sprint: nextSprint } : {}),
          ...(nextMilestone !== undefined ? { milestone: nextMilestone } : {}),
          updatedAt: new Date().toISOString(),
        };
      });
      const nextData = { ...prev, workItems: updatedItems };
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.setItem(
            `bems_projects_ws_v1_${selectedSubsidiaryId || 'ALL'}`,
            JSON.stringify(nextData)
          );
        } catch {}
      }
      return nextData;
    });

    // Persist in background without triggering full-page loading spinner
    fetch('/api/projects/work-items', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...patch }),
    })
      .then(() => {
        void loadWorkspace(true);
      })
      .catch(() => {
        void loadWorkspace(true);
      });
  };

  const bulkPatchWorkItems = async (bulkIds: string[], patch: Record<string, any>) => {
    const idSet = new Set(bulkIds);
    setData((prev: any) => {
      if (!prev?.workItems) return prev;
      return {
        ...prev,
        workItems: prev.workItems.map((w: any) => (idSet.has(w.id) ? { ...w, ...patch } : w)),
      };
    });
    setToast(`Updated ${bulkIds.length} issues.`);
    setTimeout(() => setToast(null), 3000);
    fetch('/api/projects/work-items', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bulkIds, ...patch }),
    }).then(() => void loadWorkspace(true));
  };

  const patchProject = async (id: string, patch: Record<string, any>) => {
    setData((prev: any) => {
      if (!prev?.projects) return prev;
      return {
        ...prev,
        projects: prev.projects.map((p: any) => (p.id === id ? { ...p, ...patch } : p)),
      };
    });
    setSelectedProjectDossier((prev: any) => (prev && prev.id === id ? { ...prev, ...patch } : prev));
    await fetch('/api/projects', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...patch }),
    });
    void loadWorkspace(true);
  };

  const [seeding, setSeeding] = useState(false);

  const seedStarterWorkspace = async () => {
    setSeeding(true);
    try {
      const res = await fetch('/api/projects/seed', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load starter workspace');
      setToast('BEMS Starter Workspace loaded with projects, teams, cycle, and issues!');
      setTimeout(() => setToast(null), 4000);
      await loadWorkspace();
    } catch (e: any) {
      setError(e.message || 'Failed to load starter workspace');
    } finally {
      setSeeding(false);
    }
  };

  const saveView = async (name: string, filters: FilterConfig, display: DisplayConfig) => {
    await fetch('/api/projects/views', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, filtersJson: filters, displayJson: display }),
    });
    setToast(`Saved view "${name}".`);
    setTimeout(() => setToast(null), 3000);
    await loadWorkspace();
  };
  const metrics = data?.metrics || {
    totalProjects: 0,
    activeProjects: 0,
    awaitingApproval: 0,
    openTasks: 0,
    blockedTasks: 0,
    dueThisWeek: 0,
    myTasks: 0,
    pendingApprovals: 0,
    openRisks: 0,
  };

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.projectCode.toLowerCase().includes(q) ||
        (p.organization?.legalName || '').toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  const filteredWorkItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workItems.filter((w) => {
      if (selectedProjectId !== 'ALL' && w.projectId !== selectedProjectId) return false;
      if (!q) return true;
      return (
        w.title.toLowerCase().includes(q) ||
        w.itemKey.toLowerCase().includes(q) ||
        (w.assignee?.legalName || '').toLowerCase().includes(q)
      );
    });
  }, [workItems, selectedProjectId, searchQuery]);

  const departmentCompletion = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const w of workItems) {
      const dept = w.department?.name || 'General';
      const entry = map.get(dept) || { total: 0, done: 0 };
      entry.total += 1;
      if (['DONE', 'ACCEPTED'].includes(w.status)) entry.done += 1;
      map.set(dept, entry);
    }
    if (map.size === 0) {
      return [
        { name: 'Engineering', pct: 0, total: 0 },
        { name: 'Operations', pct: 0, total: 0 },
        { name: 'Finance', pct: 0, total: 0 },
        { name: 'Admin', pct: 0, total: 0 },
        { name: 'Infrastructure', pct: 0, total: 0 },
      ];
    }
    return Array.from(map.entries())
      .slice(0, 6)
      .map(([name, val]) => ({
        name,
        pct: val.total > 0 ? Math.round((val.done / val.total) * 100) : 0,
        total: val.total,
      }));
  }, [workItems]);

  const activeNav = ALL_NAV_ITEMS.find((i) => i.id === activeSection) || ALL_NAV_ITEMS[0];

  const handleQuickCreateTask = async (title: string, projectId: string) => {
    await postAction(
      '/api/projects/work-items',
      {
        action: 'CREATE_WORK_ITEM',
        projectId,
        title,
        itemType: 'TASK',
        priority: 'MEDIUM',
      },
      'Issue created'
    );
  };

  const handleUpdateTaskStatus = async (task: any, nextStatus: string) => {
    await postAction(
      '/api/projects/work-items',
      {
        action: 'UPDATE_WORK_ITEM',
        id: task.id,
        status: nextStatus,
        version: task.version,
      },
      `Moved ${task.itemKey} to ${nextStatus.replace(/_/g, ' ')}`
    );
  };

  const handleExportCsv = () => {
    const rows = [
      ['Project Code', 'Title', 'Subsidiary', 'Type', 'Status', 'Priority', 'Health', 'Approved Budget', 'Committed Spend'],
      ...filteredProjects.map((p) => [
        p.projectCode,
        `"${String(p.title).replace(/"/g, '""')}"`,
        `"${String(p.organization?.legalName || '').replace(/"/g, '""')}"`,
        p.projectType,
        p.status,
        p.priority,
        p.healthStatus,
        String(p.approvedBudgetNgn || p.proposedBudgetNgn || 0),
        String(p.committedSpendNgn || 0),
      ]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BEMS_Projects_Portfolio_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <UniversalClickToAskProvider
      currentPage={`Projects · ${ALL_NAV_ITEMS.find((i) => i.id === activeSection)?.label || 'Overview'}`}
      businessName={activeBusinessName}
      isInspectMode={isInspectMode}
      onToggleInspectMode={() => setIsInspectMode((prev) => !prev)}
      onAskContextualQuestion={(question) => aiManager.sendMessage(question)}
    >
      <main
        className={collapsed && !sidebarHovered ? 'app-shell collapsed' : 'app-shell'}
        data-subsidiary-branded={activeBrandColor.toLowerCase() !== '#ea580c' ? 'true' : undefined}
        style={{
          background: '#f8fafc',
          minHeight: '100vh',
          ['--brand-accent' as any]: activeBrandColor,
          ['--brand-accent-soft' as any]: `${activeBrandColor}14`,
          ['--brand-accent-border' as any]: `${activeBrandColor}44`,
        }}
      >
        <style>{`
          :root {
            --brand-primary: ${activeBrandColor} !important;
            --brand-tint: ${activeBrandColor}15 !important;
            --brand-shadow-color: ${activeBrandColor}45 !important;
          }
          .sidebar-circuit:before {
            content: '';
            position: absolute;
            left: -90px;
            top: 165px;
            width: 250px;
            height: 250px;
            border: 1.5px solid ${activeBrandColor}70 !important;
            border-radius: 50%;
            box-shadow: 0 0 0 35px ${activeBrandColor}12, 0 0 0 85px ${activeBrandColor}05 !important;
          }
          .nav-item.active {
            background: linear-gradient(90deg, ${activeBrandColor}, ${activeBrandColor}cc) !important;
            box-shadow: inset 3px 0 #ffffff, 0 6px 16px ${activeBrandColor}40 !important;
          }
          .nav-group > p {
            color: ${activeBrandColor} !important;
          }
        `}</style>

        {isAiAuthorized && showWelcome && (
          <AiMotionEntryScreen
            userName={userName}
            userRole={actorRoleUpper}
            businessName={activeBusinessName}
            brandColor={activeBrandColor}
            onComplete={() => setShowWelcome(false)}
          />
        )}

        {/* Sidebar */}
        <aside
          className="sidebar"
          onMouseEnter={() => setSidebarHovered(true)}
          onMouseLeave={() => setSidebarHovered(false)}
        >
          <div className="sidebar-circuit" aria-hidden="true">
            <i /><i /><i /><i /><i /><i />
          </div>
          <div
            className="side-brand"
            style={{ cursor: 'pointer' }}
            onClick={() => setCollapsed((c) => !c)}
            title="Toggle sidebar"
          >
            <span
              style={{
                width: 38,
                height: 38,
                borderRadius: 8,
                background: activeLogoUrl ? '#ffffff' : activeBrandColor,
                border: `1.5px solid ${activeBrandColor}50`,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                padding: activeLogoUrl ? 2 : 0,
                flexShrink: 0,
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '12px',
              }}
            >
              {activeLogoUrl ? (
                <img src={activeLogoUrl} alt={activeBusinessName} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              ) : (
                (activeSub?.code?.replace(/^BEMS-/, '') || activeBusinessName.slice(0, 3)).toUpperCase()
              )}
            </span>
            <div className="brand-title-wrap" style={{ display: 'inline-flex', alignItems: 'center', minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap' }}>
              <span className="brand-name" style={{ fontSize: '15px', fontWeight: 850, color: '#ffffff', maxWidth: 155, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {activeBusinessName.toUpperCase()}
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setCollapsed((c) => !c);
              }}
              aria-label="Toggle sidebar"
              title="Collapse or expand sidebar"
            >
              {collapsed ? '»' : '«'}
            </button>
          </div>

          <nav aria-label="Project navigation">
            {NAV_GROUPS.map((group) => {
              const items = group.items.filter((item) =>
                !['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN', 'CUSTOM_ADMIN'].includes(actorRoleUpper) ||
                hasCategoryAccess(actorRoleUpper, data?.actor?.customAdminPermissions, 'projects', item.id)
              );
              if (items.length === 0) return null;
              return (
              <div className="nav-group" key={group.label}>
                <p>{group.label}</p>
                {items.map((item) => {
                  const isActive =
                    activeSection === item.id ||
                    (item.id === 'issues' && ['backlog', 'sprints', 'roadmaps'].includes(activeSection));
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`nav-item${isActive ? ' active' : ''}`}
                      onClick={() => setActiveSection(item.id)}
                      title={item.label}
                    >
                      <span>{item.icon}</span>
                      <b>{item.label}</b>
                    </button>
                  );
                })}
              </div>
              );
            })}
          </nav>

          {hasProjectCategory(data?.actor, 'settings') && (
            <button
              type="button"
              className="help-button"
              onClick={() => setActiveSection('settings')}
            >
              <span>⚙</span>
              <div>
                <strong>Workflows &amp; Rules</strong>
                <small>{actorRoleUpper}</small>
              </div>
            </button>
          )}
        </aside>

        {/* Main Workspace */}
        <section className="workspace" style={{ flex: 1, minWidth: 0, paddingBottom: isAiAuthorized ? '96px' : '32px' }}>
          {/* Native BEMS ERP Topbar */}
          <header className="topbar">
            <div className="business-switch-wrap">
              <button
                type="button"
                className="business-switch"
                onClick={() => setWorkspaceMenuOpen((v) => !v)}
              >
                <div style={{ textAlign: 'left' }}>
                  <strong style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', display: 'block', lineHeight: 1.25 }}>
                    {activeBusinessName}
                  </strong>
                  <small style={{ fontSize: 10.5, color: '#64748b', display: 'block', marginTop: 2 }}>
                    Project, Product &amp; Work Management
                  </small>
                </div>
                <b style={{ color: '#94a3b8', fontSize: 12, marginLeft: 6 }}>⌄</b>
              </button>

              {workspaceMenuOpen && (
                <div
                  className="switch-menu"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    left: 0,
                    width: 300,
                    padding: 8,
                    borderRadius: 14,
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 16px 40px -8px rgba(15, 23, 42, 0.16)',
                    zIndex: 60,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 8px 8px', borderBottom: '1px solid #f1f5f9' }}>
                    <span style={{ fontSize: 10, fontWeight: 750, letterSpacing: '0.08em', color: '#64748b', textTransform: 'uppercase' }}>
                      Select Workspace
                    </span>
                    <span style={{ fontSize: 10, fontWeight: 650, color: '#94a3b8' }}>
                      {subsidiaries.length} entities
                    </span>
                  </div>
                  <div style={{ maxHeight: 280, overflowY: 'auto', padding: '6px 0', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSubsidiaryId('');
                        setWorkspaceMenuOpen(false);
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: !selectedSubsidiaryId ? `1px solid ${activeBrandColor}35` : '1px solid transparent',
                        background: !selectedSubsidiaryId ? `${activeBrandColor}12` : 'transparent',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <span
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 7,
                          background: '#ffffff',
                          border: `1px solid ${!selectedSubsidiaryId ? activeBrandColor : '#e2e8f0'}`,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          padding: 2,
                          flexShrink: 0,
                        }}
                      >
                        <img src="/bems-group-logo.png?v=20261024" alt="BEMS Group" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          BEMS Group
                        </div>
                        <div style={{ fontSize: 10.5, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          All Subsidiaries · Group Holding
                        </div>
                      </div>
                      {!selectedSubsidiaryId && (
                        <span style={{ fontSize: 12, fontWeight: 800, color: activeBrandColor, flexShrink: 0 }}>✓</span>
                      )}
                    </button>
                    {subsidiaries
                      .filter((sub) => String(sub.code || '').toUpperCase() !== 'BEMS-GROUP')
                      .map((sub) => {
                      const isSelected = selectedSubsidiaryId === sub.id;
                      const subColor = sub.brandColor || activeBrandColor;
                      const initials = String(sub.code || sub.legalName || 'SUB').replace('BEMS-', '').slice(0, 3).toUpperCase();
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setSelectedSubsidiaryId(sub.id);
                            setWorkspaceMenuOpen(false);
                          }}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: isSelected ? `1px solid ${subColor}35` : '1px solid transparent',
                            background: isSelected ? `${subColor}12` : 'transparent',
                            textAlign: 'left',
                            cursor: 'pointer',
                          }}
                        >
                          <span
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 7,
                              background: '#ffffff',
                              border: `1px solid ${isSelected ? subColor : '#e2e8f0'}`,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              overflow: 'hidden',
                              padding: sub.logoUrl ? 2 : 0,
                              fontSize: 10.5,
                              fontWeight: 800,
                              color: subColor,
                              flexShrink: 0,
                            }}
                          >
                            {sub.logoUrl ? (
                              <img
                                src={sub.logoUrl}
                                alt={sub.legalName}
                                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                              />
                            ) : (
                              initials
                            )}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {sub.legalName}
                            </div>
                            <div style={{ fontSize: 10.5, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {sub.code}
                            </div>
                          </div>
                          {isSelected && (
                            <span style={{ fontSize: 12, fontWeight: 800, color: subColor, flexShrink: 0 }}>✓</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="global-search">
              <span>⌕</span>
              <input
                aria-label="Search Project workspace"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${activeBusinessName} projects, issues, BEMS-101...`}
              />
              <kbd>⌘ K</kbd>
            </div>

            <div className="top-actions">
              {isAiAuthorized && (
                <button
                  type="button"
                  onClick={() => setShowWelcome(true)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: '8px',
                    border: `1px solid ${activeBrandColor}35`,
                    background: `${activeBrandColor}12`,
                    color: activeBrandColor,
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  AI Welcome
                </button>
              )}
              <Link
                href="/"
                style={{
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  background: '#ffffff',
                  color: '#334155',
                  fontSize: '12px',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                All Systems
              </Link>
              {hasProjectAction(data?.actor, 'reports', 'export_data') && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '7px 12px',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    background: '#ffffff',
                    color: '#334155',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Download size={13} /> Export
                </button>
              )}
              <button
                type="button"
                onClick={loadWorkspace}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '7px 10px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  background: '#ffffff',
                  color: '#334155',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
                title="Refresh workspace"
              >
                <RefreshCw size={13} />
              </button>
              {hasProjectAction(data?.actor, 'projects', 'create_edit_project') && (
                <button
                  type="button"
                  onClick={() => setShowCreateProjectModal(true)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    background: activeBrandColor,
                    color: '#ffffff',
                    fontSize: '12px',
                    fontWeight: 750,
                    cursor: 'pointer',
                  }}
                >
                  + New Project
                </button>
              )}
            </div>
          </header>

          {/* Content Container */}
          <div className="content">
            {!selectedProjectDossier && activeSection !== 'overview' && !['projects', 'my_work', 'backlog', 'inbox'].includes(activeSection) && (
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderLeft: `4px solid ${activeBrandColor}`,
                  borderRadius: '16px',
                  padding: '16px 20px',
                  marginBottom: '20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div>
                  <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 850, color: '#0f172a' }}>{activeNav.label}</h1>
                  <p style={{ margin: '3px 0 0', fontSize: '12px', color: '#64748b' }}>
                    {activeNav.subtitle} · <strong>{activeBusinessName}</strong>
                  </p>
                </div>
              </div>
            )}

            {toast && (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 flex items-center justify-between">
                <span>{toast}</span>
                <button onClick={() => setToast(null)}><X className="h-4 w-4" /></button>
              </div>
            )}
            {error && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 flex items-center justify-between">
                <span>{error}</span>
                <button onClick={() => setError(null)}><X className="h-4 w-4" /></button>
              </div>
            )}

            {loading && (
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
                <RefreshCw className="h-3 w-3 animate-spin" />
                <span>Syncing live workspace data...</span>
              </div>
            )}

            {!selectedProjectDossier && ['issues', 'sprints', 'roadmaps', 'backlog'].includes(activeSection) && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Cross-Project Rollup:
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      ['issues', 'Board & Issues'],
                      ['sprints', 'Sprints & Cycles'],
                      ['roadmaps', 'Timeline & Roadmap'],
                      ['backlog', 'Backlog & Blueprints'],
                    ] as const
                  ).map(([secId, label]) => {
                    const active = activeSection === secId;
                    return (
                      <button
                        key={secId}
                        type="button"
                        onClick={() => setActiveSection(secId)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'bg-slate-900 text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <TabErrorBoundary>
              {selectedProjectDossier ? (
                <ProjectHubView
                  project={projects.find((p) => p.id === selectedProjectDossier.id) || selectedProjectDossier}
                  allProjects={projects}
                  workItems={workItems}
                  milestones={milestones}
                  sprints={sprints}
                  releases={releases}
                  testCases={data?.testCases || []}
                  staffOptions={staffOptions}
                  timeEntries={data?.timeEntries || []}
                  savedViews={data?.savedViews || []}
                  automationRules={data?.automationRules || []}
                  ecosystem={ecosystemData}
                  actorId={data?.actor?.id}
                  actorRole={actorRoleUpper}
                  actorPermissions={data?.actor?.customAdminPermissions || null}
                  canDelete={hasProjectAction(data?.actor, 'issues', 'delete_issue')}
                  onClose={() => openProjectHubByObj(null)}
                  onOpenProjectHub={(proj) => openProjectHubByObj(proj)}
                  onSelectWorkItem={(item) => setSelectedWorkItem(item)}
                  onPatchWorkItem={patchWorkItem}
                  onOpenNewIssue={
                    hasProjectAction(data?.actor, 'issues', 'create_edit_issue')
                      ? (projectId, defaults) => {
                          setTaskForm((prev) => ({
                            ...prev,
                            projectId,
                            status: defaults?.status || prev.status,
                            sprintId: defaults?.sprintId ?? prev.sprintId,
                          }));
                          setQuickCreateDefaults({ status: defaults?.status, dueDate: defaults?.dueDate });
                          setShowCreateTaskModal(true);
                        }
                      : undefined
                  }
                  onAdvanceStatus={
                    hasProjectAction(data?.actor, 'projects', 'change_project_status')
                      ? async (projectId, status) => {
                          await postAction(
                            '/api/projects',
                            { action: 'ADVANCE_PROJECT_STATUS', projectId, status },
                            `Project moved to ${status}`
                          );
                        }
                      : undefined
                  }
                  onDeleteProject={
                    hasProjectAction(data?.actor, 'projects', 'delete_project')
                      ? async (projectId) => {
                          const res = await fetch(`/api/projects?id=${encodeURIComponent(projectId)}`, {
                            method: 'DELETE',
                          });
                          if (res.ok) {
                            openProjectHubByObj(null);
                            await loadWorkspace(true);
                          }
                        }
                      : undefined
                  }
                  onRefresh={() => loadWorkspace(true)}
                />
              ) : activeSection === 'overview' ? (
                <div className="space-y-4">
                  {/* Customizable Overview Widget Pinning Bar */}
                  {hasProjectAction(data?.actor, 'overview', 'pin_widgets') && (
                    <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Pinned Overview Widgets:
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          ['subprojects', 'Sub-Projects Rollup'],
                          ['sla_alerts', 'Staff SLA Alerts'],
                          ['handover_compliance', 'Handover & Vault'],
                        ].map(([key, label]) => {
                          const active = pinnedWidgets.includes(key);
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => togglePinnedWidget(key)}
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                                active
                                  ? 'border-orange-300 bg-orange-50 text-orange-800'
                                  : 'border-slate-200 bg-slate-50 text-slate-500 hover:text-slate-800'
                              }`}
                            >
                              {active ? '📌 ' : '+ '}
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {pinnedWidgets.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {pinnedWidgets.includes('subprojects') && (
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                          <div className="text-[11px] font-bold uppercase text-slate-500">Programs & Sub-Projects</div>
                          <div className="mt-1 text-2xl font-extrabold text-slate-900">
                            {filteredProjects.filter((p) => p.parentProjectId).length} Sub-projects
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveSection('projects')}
                            className="mt-2 text-xs font-bold text-orange-600 hover:underline"
                          >
                            Manage Hierarchy →
                          </button>
                        </div>
                      )}
                      {pinnedWidgets.includes('sla_alerts') && (
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                          <div className="text-[11px] font-bold uppercase text-slate-500">Staff Timeline SLA Alerts</div>
                          <div className="mt-1 text-2xl font-extrabold text-rose-600">
                            {filteredProjects.reduce(
                              (acc, p) =>
                                acc +
                                (p.members || []).filter((m: any) =>
                                  ['OVERDUE', 'AT_RISK', 'COMPLETED_LATE'].includes(m.slaStatus)
                                ).length,
                              0
                            )}{' '}
                            Flagged
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveSection('staff_timelines')}
                            className="mt-2 text-xs font-bold text-orange-600 hover:underline"
                          >
                            Review Staff Timelines →
                          </button>
                        </div>
                      )}
                      {pinnedWidgets.includes('handover_compliance') && (
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                          <div className="text-[11px] font-bold uppercase text-slate-500">Handover & Vault</div>
                          <div className="mt-1 text-2xl font-extrabold text-slate-900">
                            {filteredProjects.reduce((acc, p) => acc + (p.staffHandovers?.length || 0), 0)} Submissions
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveSection('handover_vault')}
                            className="mt-2 text-xs font-bold text-orange-600 hover:underline"
                          >
                            Open Vault & Media →
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                <ProjectOverviewSection
                  userName={userName}
                  activeBusinessName={activeBusinessName}
                  activeBrandColor={activeBrandColor}
                  metrics={{
                    totalProjects: metrics.totalProjects || projects.length,
                    activeProjects: metrics.activeProjects || 0,
                    awaitingApproval: metrics.awaitingApproval || 0,
                    totalWorkItems: workItems.length,
                    openTasks: metrics.openTasks || 0,
                    blockedTasks: metrics.blockedTasks || 0,
                    overdueTasks: workItems.filter(
                      (w) => w.dueDate && String(w.dueDate).slice(0, 10) < new Date().toISOString().split('T')[0] && !['DONE', 'ACCEPTED'].includes(w.status)
                    ).length,
                    completedTasks: workItems.filter((w) => ['DONE', 'ACCEPTED'].includes(w.status)).length,
                    myTasks: metrics.myTasks || 0,
                    pendingApprovals: metrics.pendingApprovals || 0,
                    openRisks: metrics.openRisks || 0,
                    totalApprovedBudgetNgn: projects.reduce((acc, pr) => acc + Number(pr.approvedBudgetNgn || pr.proposedBudgetNgn || 0), 0),
                    totalCommittedSpendNgn: projects.reduce((acc, pr) => acc + Number(pr.committedSpendNgn || 0), 0),
                    totalLoggedHours: timeEntries.reduce((acc, te) => acc + Number(te.hours || 0), 0),
                  }}
                  projects={filteredProjects}
                  workItems={workItems}
                  approvals={approvals}
                  risks={risks}
                  milestones={milestones}
                  departmentStats={departmentCompletion.map((d) => ({ name: d.name, count: d.total }))}
                  onNavigate={(sec) => setActiveSection(sec)}
                  onSelectProjectDossier={(proj) => setSelectedProjectDossier(proj)}
                  onSelectTaskDrawer={(task) => setSelectedWorkItem(task)}
                  onOpenNewProject={() => setShowCreateProjectModal(true)}
                  onOpenNewTask={() => setShowCreateTaskModal(true)}
                />
                </div>
              ) : activeSection === 'projects' ? (
                <ProjectsDirectoryView
                  projects={filteredProjects}
                  workItems={filteredWorkItems}
                  ecosystem={ecosystemData}
                  onOpenProjectHub={(proj) => openProjectHubByObj(proj)}
                  onSelectWorkItem={(item) => setSelectedWorkItem(item)}
                  onOpenNewIssue={(projectId) => {
                    setTaskForm((prev) => ({ ...prev, projectId }));
                    setShowCreateTaskModal(true);
                  }}
                  onPatchProject={patchProject}
                  onOpenNewProject={(parentId) => {
                    const parent = parentId ? projects.find((pr) => pr.id === parentId) : null;
                    setProjectForm((p) => ({
                      ...p,
                      title: '',
                      description: '',
                      githubRepoUrl: '',
                      githubBranch: parent?.githubBranch || 'main',
                      parentProjectId: parentId || '',
                      organizationId: parent?.organizationId || p.organizationId,
                      portfolioId: parent?.portfolioId || (parentId ? '' : p.portfolioId),
                      teamLeadId: '',
                    }));
                    setShowCreateProjectModal(true);
                  }}
                  onSeedStarter={seedStarterWorkspace}
                  seeding={seeding}
                  canCreateProject={hasProjectAction(data?.actor, 'projects', 'create_edit_project')}
                  canCreateSubProject={hasProjectAction(data?.actor, 'projects', 'create_subproject')}
                  canCreateIssue={hasProjectAction(data?.actor, 'issues', 'create_edit_issue')}
                  canEditProject={hasProjectAction(data?.actor, 'projects', 'create_edit_project')}
                />
              ) : activeSection === 'staff_timelines' ? (
                <ProjectStaffTimelinesView
                  projects={filteredProjects}
                  workItems={workItems}
                  staffOptions={staffOptions}
                  isExecutive={
                    hasProjectAction(data?.actor, 'staff_timelines', 'assign_staff_deadline') ||
                    hasProjectAction(data?.actor, 'staff_timelines', 'flag_payroll_penalty') ||
                    hasProjectAction(data?.actor, 'staff_timelines', 'review_delay_excuse') ||
                    hasProjectAction(data?.actor, 'staff_timelines', 'manage_sla_policy')
                  }
                  actorPermissions={data?.actor || null}
                  onRefresh={loadWorkspace}
                />
              ) : activeSection === 'handover_vault' ? (
                <ProjectHandoverVaultView
                  projects={filteredProjects}
                  actor={data?.actor || { id: '', legalName: userName, role: 'STAFF' }}
                  isExecutive={
                    hasProjectAction(data?.actor, 'handover_vault', 'manage_handover') ||
                    hasProjectAction(data?.actor, 'handover_vault', 'view_reveal_credentials') ||
                    hasProjectAction(data?.actor, 'handover_vault', 'add_edit_credentials') ||
                    hasProjectAction(data?.actor, 'handover_vault', 'push_subscription_finance')
                  }
                  canRevealCredentials={hasProjectAction(data?.actor, 'handover_vault', 'view_reveal_credentials')}
                  canVerifyHandover={hasProjectAction(data?.actor, 'handover_vault', 'manage_handover')}
                  canPushSubscription={hasProjectAction(data?.actor, 'handover_vault', 'push_subscription_finance')}
                  onRefresh={loadWorkspace}
                />
              ) : activeSection === 'project_chat' ? (
                <ProjectTeamsChatView
                  projects={filteredProjects}
                  departments={departments}
                  workItems={filteredWorkItems}
                  actor={data?.actor || { id: '', legalName: userName, role: 'GMD' }}
                  isExecutive={
                    hasProjectAction(data?.actor, 'project_chat', 'create_dept_channel') ||
                    hasProjectAction(data?.actor, 'project_chat', 'pin_message')
                  }
                  actorPermissions={data?.actor || null}
                  onRefreshWorkspace={loadWorkspace}
                />
              ) : activeSection === 'inbox' ? (
                <ProjectInboxTriageView
                  actorId={data?.actor?.id || ''}
                  workItems={filteredWorkItems}
                  sprints={sprints}
                  staffOptions={staffOptions}
                  canAccept={hasProjectAction(data?.actor, 'inbox', 'triage_accept_issue')}
                  canDismiss={hasProjectAction(data?.actor, 'inbox', 'triage_dismiss_issue')}
                  onPatchWorkItem={patchWorkItem}
                  onSelectWorkItem={(item) => setSelectedWorkItem(item)}
                />
              ) : activeSection === 'issues' || activeSection === 'my_work' || activeSection === 'backlog' ? (
                <ProjectIssuesWorkspace
                  mode={
                    activeSection === 'my_work'
                      ? 'my_work'
                      : activeSection === 'backlog'
                      ? 'backlog'
                      : 'issues'
                  }
                  actorId={data?.actor?.id || ''}
                  actorPermissions={data?.actor || null}
                  workItems={filteredWorkItems}
                  projects={projects}
                  sprints={sprints}
                  staffOptions={staffOptions}
                  labels={labels}
                  subscribedWorkItemIds={subscribedWorkItemIds}
                  activityLogs={activityLogs}
                  onPatchWorkItem={patchWorkItem}
                  onBulkPatchWorkItems={bulkPatchWorkItems}
                  onQuickCreateInline={async (payload) => {
                    await postAction(
                      '/api/projects/work-items',
                      { action: 'CREATE_WORK_ITEM', ...payload },
                      'Issue created.'
                    );
                  }}
                  onOpenCreateModal={(defaults) => {
                    setQuickCreateDefaults(defaults || {});
                    setShowCreateTaskModal(true);
                  }}
                  onSelectWorkItem={(item) => setSelectedWorkItem(item)}
                  onSaveView={saveView}
                  initialFilters={activeViewPreset.filters}
                  initialDisplay={activeViewPreset.display}
                />
              ) : activeSection === 'views' ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                    <h3 className="text-sm font-bold text-slate-900">Saved Custom Views ({savedViews.length})</h3>
                    <button
                      type="button"
                      onClick={() => setActiveSection('issues')}
                      className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Open Issues to Create View
                    </button>
                  </div>
                  {savedViews.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                      No saved views yet. Use &ldquo;Save View&rdquo; in Issues to bookmark custom filters &amp; layouts.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {savedViews.map((sv) => (
                        <div key={sv.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3">
                          <div>
                            <div className="text-[10px] font-bold uppercase text-orange-600">{sv.visibility}</div>
                            <h4 className="text-sm font-bold text-slate-900 mt-0.5">{sv.name}</h4>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                try {
                                  setActiveViewPreset({
                                    filters: JSON.parse(sv.filtersJson || '{}'),
                                    display: JSON.parse(sv.displayJson || '{}'),
                                  });
                                } catch {
                                  setActiveViewPreset({});
                                }
                                setActiveSection('issues');
                              }}
                              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                            >
                              Open View →
                            </button>
                            {hasProjectAction(data?.actor, 'settings', 'manage_saved_views') && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await fetch(`/api/projects/views?id=${encodeURIComponent(sv.id)}`, { method: 'DELETE' });
                                  await loadWorkspace();
                                }}
                                className="text-xs font-semibold text-slate-400 hover:text-red-600"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : activeSection === 'sprints' ? (
                <ProjectCyclesCockpit
                  sprints={sprints}
                  workItems={filteredWorkItems}
                  onPatchWorkItem={patchWorkItem}
                  onCreateSprint={() => setShowCreateSprintModal(true)}
                  onCarryOver={async (fromSprintId, toSprintId) => {
                    await postAction(
                      '/api/projects/teams',
                      { action: 'CARRY_OVER_CYCLE', fromSprintId, toSprintId },
                      'Cycle completed and unfinished work carried over.'
                    );
                  }}
                  onSelectWorkItem={(item) => setSelectedWorkItem(item)}
                />
              ) : activeSection === 'roadmaps' ? (
                <ProjectTimelineView
                  projects={filteredProjects}
                  milestones={milestones}
                  statusUpdates={statusUpdates}
                  onPatchProject={patchProject}
                />
              ) : activeSection === 'portfolios' ? (
                <ProjectPortfoliosOkrView
                  portfolios={portfolios}
                  goals={goals}
                  projects={filteredProjects}
                  subsidiaries={subsidiaries}
                  staffOptions={staffOptions}
                  canManagePortfolios={hasProjectAction(data?.actor, 'portfolios', 'create_edit_portfolio')}
                  canManageGoals={hasProjectAction(data?.actor, 'portfolios', 'create_edit_okr')}
                  onOpenNewPortfolio={() => setShowCreatePortfolioModal(true)}
                  onOpenNewGoal={(portfolioId?: string) => {
                    if (portfolioId) setGoalForm((p) => ({ ...p, portfolioId }));
                    setShowCreateGoalModal(true);
                  }}
                  onOpenNewProject={
                    hasProjectAction(data?.actor, 'projects', 'create_edit_project')
                      ? (portfolioId?: string) => {
                          if (portfolioId) setProjectForm((p) => ({ ...p, portfolioId }));
                          setShowCreateProjectModal(true);
                        }
                      : undefined
                  }
                  onOpenProjectHub={(proj) => openProjectHubByObj(proj)}
                  onRefresh={loadWorkspace}
                />
              ) : activeSection === 'approvals' ? (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                  <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
                    Project Approvals &amp; Deliverable Reviews ({approvals.length})
                  </div>
                  <div className="divide-y divide-slate-100">
                    {approvals.length === 0 ? (
                      <div className="p-10 text-center text-sm text-slate-500">No pending project approvals.</div>
                    ) : (
                      approvals.map((a) => (
                        <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="font-semibold text-slate-900">{a.title}</div>
                            <div className="text-xs text-slate-500">{a.category} · {a.project?.projectCode}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold">{a.status}</span>
                            {a.status === 'PENDING' && hasProjectAction(data?.actor, 'approvals', 'approve_deliverables') && (
                              <>
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() =>
                                    postAction('/api/projects/governance', { action: 'DECIDE_APPROVAL', approvalId: a.id, decision: 'APPROVED' }, 'Approval granted.')
                                  }
                                  className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() =>
                                    postAction('/api/projects/governance', { action: 'DECIDE_APPROVAL', approvalId: a.id, decision: 'REJECTED' }, 'Submission rejected.')
                                  }
                                  className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-bold text-white"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : activeSection === 'risks' ? (
                <div className="space-y-4">
                  {hasProjectAction(data?.actor, 'raid_governance', 'manage_risks_loops') && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setShowCreateRiskModal(true)}
                        className="rounded-lg px-3.5 py-2 text-xs font-bold text-white"
                        style={{ background: activeBrandColor }}
                      >
                        + Log Risk / Issue / Blocker
                      </button>
                    </div>
                  )}
                  <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Code &amp; Type</th>
                          <th className="px-4 py-3">Title &amp; Project</th>
                          <th className="px-4 py-3">Severity</th>
                          <th className="px-4 py-3">Owner</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {risks.length === 0 ? (
                          <tr><td colSpan={6} className="p-8 text-center text-slate-500">No risks, issues, or blockers logged.</td></tr>
                        ) : (
                          risks.map((r) => (
                            <tr key={r.id}>
                              <td className="px-4 py-3 text-xs font-bold">{r.riskCode} · {r.recordType}</td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-900">{r.title}</div>
                                <div className="text-xs text-slate-500">{r.project?.projectCode}</div>
                              </td>
                              <td className="px-4 py-3 text-xs font-bold">{r.severity}</td>
                              <td className="px-4 py-3 text-xs">{r.owner?.legalName || '—'}</td>
                              <td className="px-4 py-3 text-xs">{r.status}</td>
                              <td className="px-4 py-3 text-right">
                                {r.status !== 'RESOLVED' && hasProjectAction(data?.actor, 'raid_governance', 'manage_risks_loops') && (
                                  <button
                                    type="button"
                                    onClick={() => postAction('/api/projects/governance', { action: 'RESOLVE_RISK', id: r.id, status: 'RESOLVED' }, `${r.riskCode} resolved.`)}
                                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold"
                                  >
                                    Resolve
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : activeSection === 'workload' ? (
                <ProjectWorkloadRebalancer
                  staffOptions={staffOptions}
                  workItems={filteredWorkItems}
                  ecosystem={ecosystemData}
                  canRebalance={hasProjectAction(data?.actor, 'workload', 'rebalance_workload')}
                  onPatchWorkItem={patchWorkItem}
                  onSelectWorkItem={(item) => setSelectedWorkItem(item)}
                />
              ) : activeSection === 'templates' ? (() => {
                const savedProjectTemplates = (data?.issueTemplates || []).filter((it: any) =>
                  String(it.projectType || '').startsWith('FULL_PROJECT::')
                );
                return (
                  <div className="space-y-4">
                    {savedProjectTemplates.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-14 text-center space-y-2">
                        <div className="text-sm font-black text-slate-800">No Saved Project Templates Yet</div>
                        <p className="text-xs text-slate-500 max-w-md mx-auto">
                          Open any project and click <strong>✦ Save as Template</strong> in the project header to save its full configuration (methodology, custom workflow columns, sub-projects, milestones, cycles, PRDs, QA tests &amp; starter stories) here.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {savedProjectTemplates.map((st: any) => {
                          let meta: any = {};
                          let bp: any = {};
                          try {
                            meta = JSON.parse(st.defaultLabelsJson || '{}');
                          } catch {}
                          try {
                            bp = JSON.parse(st.subtasksJson || '{}');
                          } catch {}
                          return (
                            <div
                              key={st.id}
                              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs flex flex-col justify-between gap-4 hover:border-orange-300 transition"
                            >
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-orange-700">
                                    {meta.projectType || bp.projectType || 'SOFTWARE'} · {meta.methodology || bp.methodology || 'SCRUM'}
                                  </span>
                                  {hasProjectAction(data?.actor, 'templates', 'manage_views_templates') && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await fetch(`/api/projects/templates?id=${encodeURIComponent(st.id)}`, {
                                          method: 'DELETE',
                                        });
                                        await loadWorkspace(true);
                                      }}
                                      className="text-[11px] font-semibold text-slate-400 hover:text-rose-600"
                                    >
                                      Delete
                                    </button>
                                  )}
                                </div>
                                <h4 className="text-base font-black text-slate-900">{st.name}</h4>
                                {bp.description && (
                                  <p className="text-xs text-slate-600 line-clamp-2">{bp.description}</p>
                                )}
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                    {meta.subProjectsCount ?? (bp.subProjects?.length || 0)} Sub-Projects
                                  </span>
                                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                    {meta.milestonesCount ?? (bp.milestones?.length || 0)} Milestones
                                  </span>
                                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                    {meta.sprintsCount ?? (bp.sprints?.length || 0)} Cycles
                                  </span>
                                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                                    {meta.workItemsCount ?? (bp.workItems?.length || 0)} Stories/Tasks
                                  </span>
                                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                    {meta.documentsCount ?? (bp.documents?.length || 0)} PRDs/Specs
                                  </span>
                                  <span className="rounded-md bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                                    {meta.testCasesCount ?? (bp.testCases?.length || 0)} QA Checks
                                  </span>
                                </div>
                              </div>

                              {hasProjectAction(data?.actor, 'templates', 'clone_project_template') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCloneModalTemplate({ row: st, bp });
                                    setCloneForm({
                                      title: '',
                                      organizationId: selectedSubsidiaryId || subsidiaries[0]?.id || '',
                                      portfolioId: '',
                                      teamLeadId: '',
                                      proposedBudget: '0',
                                      startDate: new Date().toISOString().split('T')[0],
                                      targetDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
                                      description: bp.description || '',
                                    });
                                  }}
                                  className="w-full rounded-xl bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800 shadow-2xs"
                                >
                                  Use Template →
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })() : activeSection === 'releases' ? (
                <ProjectReleasesView
                  projects={projects}
                  releases={releases}
                  testCases={testCases}
                  actorPermissions={data?.actor || null}
                  onRefresh={loadWorkspace}
                />
              ) : activeSection === 'ecosystem' ? (
                <ProjectEcosystemSection
                  ecosystem={ecosystemData}
                  projects={filteredProjects}
                  onOpenProjectHub={(proj) => openProjectHubByObj(proj)}
                  onFilterByAssignee={(empId) => {
                    setActiveViewPreset({ filters: { assigneeId: empId } });
                    setActiveSection('issues');
                  }}
                />
              ) : activeSection === 'reports' ? (
                <ProjectChartsAndReports
                  projects={filteredProjects}
                  workItems={filteredWorkItems}
                  sprints={sprints}
                  staffOptions={staffOptions}
                  releases={releases}
                  testCases={testCases}
                  onFilterByAssignee={(empId) => {
                    setActiveViewPreset({ filters: { assigneeId: empId } });
                    setActiveSection('issues');
                  }}
                />
              ) : activeSection === 'teams' || activeSection === 'loops' || activeSection === 'settings' ? (
                <ProjectTeamsLoopsSettings
                  section={activeSection}
                  teams={teams}
                  projects={filteredProjects}
                  labels={labels}
                  slaRules={slaRules}
                  automations={automations}
                  workflows={workflows}
                  workItems={filteredWorkItems}
                  staffOptions={staffOptions}
                  actorPermissions={data?.actor || null}
                  onOpenProjectHub={(proj) => openProjectHubByObj(proj)}
                  onRefresh={loadWorkspace}
                />
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-2">
                  <h3 className="text-base font-bold text-slate-900">{activeNav.label}</h3>
                  <p className="text-sm text-slate-600">
                    {activeNav.subtitle} for <strong>{activeBusinessName}</strong>. Core records are synchronized with your active projects, tasks, and approvals.
                  </p>
                </div>
              )}
            </TabErrorBoundary>
          </div>
        </section>

        {/* Launch New Project from Saved Full-System Template Modal */}
        {cloneModalTemplate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
            <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-orange-700">
                    ✦ Clone Full Project System · {cloneModalTemplate.bp?.methodology || 'SCRUM'}
                  </span>
                  <h3 className="text-base font-black text-slate-900 mt-1">
                    Launch New Project from &ldquo;{cloneModalTemplate.row?.name}&rdquo;
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Clones all workflow columns, sub-projects, milestones, cycles, PRD/spec templates, QA tests &amp; starter user stories. Only enter the new project name &amp; context below.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCloneModalTemplate(null)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await postAction(
                    '/api/projects',
                    {
                      action: 'CLONE_PROJECT_FROM_TEMPLATE',
                      templateId: cloneModalTemplate.row.id,
                      ...cloneForm,
                      organizationId:
                        activeSub && !activeSub.isHoldingCompany
                          ? activeSub.id
                          : cloneForm.organizationId || subsidiaries[0]?.id,
                    },
                    `Launched "${cloneForm.title}" with full cloned project system!`
                  );
                  if (ok) {
                    setCloneModalTemplate(null);
                    setActiveSection('projects');
                  }
                }}
                className="space-y-3 text-xs"
              >
                <div>
                  <label className="block font-bold text-slate-700 mb-1">New Project Title</label>
                  <input
                    autoFocus
                    required
                    value={cloneForm.title}
                    onChange={(e) => setCloneForm({ ...cloneForm, title: e.target.value })}
                    placeholder="e.g. SmartAIRS Delta State Rollout"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-900"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Owning Subsidiary</label>
                    <select
                      value={activeSub && !activeSub.isHoldingCompany ? activeSub.id : cloneForm.organizationId}
                      disabled={Boolean(activeSub && !activeSub.isHoldingCompany)}
                      onChange={(e) => setCloneForm({ ...cloneForm, organizationId: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                    >
                      {(activeSub && !activeSub.isHoldingCompany ? [activeSub] : subsidiaries).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.legalName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Portfolio (Optional)</label>
                    <select
                      value={cloneForm.portfolioId}
                      onChange={(e) => setCloneForm({ ...cloneForm, portfolioId: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                    >
                      <option value="">Standalone (No Portfolio)</option>
                      {portfolios.map((pf: any) => (
                        <option key={pf.id} value={pf.id}>
                          {pf.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Project Team Lead</label>
                    <select
                      value={cloneForm.teamLeadId}
                      onChange={(e) => setCloneForm({ ...cloneForm, teamLeadId: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold"
                    >
                      <option value="">Current Signed-In User</option>
                      {staffOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.legalName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Start Date</label>
                    <input
                      type="date"
                      value={cloneForm.startDate}
                      onChange={(e) => setCloneForm({ ...cloneForm, startDate: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Target Finish Date</label>
                    <input
                      type="date"
                      value={cloneForm.targetDate}
                      onChange={(e) => setCloneForm({ ...cloneForm, targetDate: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">New Project Description / Scope Override</label>
                  <textarea
                    rows={2}
                    value={cloneForm.description}
                    onChange={(e) => setCloneForm({ ...cloneForm, description: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCloneModalTemplate(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-xl bg-orange-600 px-4 py-2 font-bold text-white hover:bg-orange-700 shadow-2xs"
                  >
                    {submitting ? 'Cloning Full System...' : '✦ Launch Cloned Project System'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Create Project / Sub-Project Modal */}
        {showCreateProjectModal && (() => {
          const isSubProject = Boolean(projectForm.parentProjectId);
          const parentProj = isSubProject ? projects.find((pr) => pr.id === projectForm.parentProjectId) || null : null;
          const siblingRepos = isSubProject
            ? projects.filter((pr) => pr.parentProjectId === projectForm.parentProjectId && pr.githubRepoUrl)
            : [];
          return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <div>
                  {isSubProject && parentProj && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[10px] font-bold text-orange-700 mb-1">
                      Attached to {parentProj.projectCode} · {parentProj.title}
                    </span>
                  )}
                  <h3 className="text-lg font-bold text-slate-900">
                    {isSubProject ? 'Create Sub-Project' : 'Create Project (Template-Driven)'}
                  </h3>
                  {isSubProject && (
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Inherits Portfolio &amp; Owning Subsidiary automatically from the parent project.
                    </p>
                  )}
                </div>
                <button onClick={() => setShowCreateProjectModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const payload = {
                    ...projectForm,
                    organizationId: isSubProject && parentProj
                      ? parentProj.organizationId
                      : activeSub && !activeSub.isHoldingCompany
                      ? activeSub.id
                      : projectForm.organizationId,
                    portfolioId: isSubProject && parentProj ? parentProj.portfolioId || '' : projectForm.portfolioId,
                  };
                  const ok = await postAction(
                    '/api/projects',
                    { action: 'CREATE_PROJECT', ...payload },
                    isSubProject ? 'Sub-project created!' : 'Project created!'
                  );
                  if (ok) {
                    setShowCreateProjectModal(false);
                    setProjectForm((p) => ({ ...p, title: '', description: '', parentProjectId: '', githubRepoUrl: '' }));
                  }
                }}
                className="space-y-4"
              >
                <div className={`grid grid-cols-1 ${isSubProject ? '' : 'sm:grid-cols-2'} gap-3`}>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {isSubProject ? 'Sub-Project Name' : 'Project Name'}
                    </label>
                    <input
                      required
                      value={projectForm.title}
                      onChange={(e) => setProjectForm((p) => ({ ...p, title: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder={isSubProject ? 'e.g. Staff Mobile App or GMD App' : 'e.g. Bems ERP or Informal Sector'}
                    />
                  </div>
                  {!isSubProject && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Owning Subsidiary</label>
                      <select
                        value={activeSub && !activeSub.isHoldingCompany ? activeSub.id : projectForm.organizationId}
                        disabled={Boolean(activeSub && !activeSub.isHoldingCompany)}
                        onChange={(e) => setProjectForm((p) => ({ ...p, organizationId: e.target.value }))}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
                      >
                        {(activeSub && !activeSub.isHoldingCompany ? [activeSub] : subsidiaries).map((s) => (
                          <option key={s.id} value={s.id}>{s.legalName}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                {!isSubProject && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Portfolio Register (Optional)</label>
                    <select
                      value={projectForm.portfolioId}
                      onChange={(e) => setProjectForm((p) => ({ ...p, portfolioId: e.target.value, goalId: '' }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      <option value="">Standalone (No Portfolio)</option>
                      {portfolios
                        .filter((pf: any) =>
                          activeSub && !activeSub.isHoldingCompany
                            ? !pf.organizationId || pf.organizationId === activeSub.id
                            : true
                        )
                        .map((pf: any) => (
                          <option key={pf.id} value={pf.id}>{pf.name}</option>
                        ))}
                    </select>
                    {projectForm.portfolioId && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        Projects in this portfolio are automatically shared with all Goals / OKRs inside it.
                      </p>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Template</label>
                    <select
                      value={projectForm.templateKey}
                      onChange={(e) => {
                        const tpl = templates.find((t) => t.key === e.target.value);
                        setProjectForm((p) => ({
                          ...p,
                          templateKey: e.target.value,
                          projectType: tpl?.projectType || p.projectType,
                          methodology: tpl?.methodology || p.methodology,
                        }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      {templates.map((t) => (
                        <option key={t.key} value={t.key}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Methodology</label>
                    <select
                      value={projectForm.methodology}
                      onChange={(e) => setProjectForm((p) => ({ ...p, methodology: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      {['SCRUM', 'KANBAN', 'AGILE', 'WATERFALL', 'HYBRID'].map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Proposed Budget (NGN)</label>
                    <input
                      type="number"
                      min="0"
                      value={projectForm.proposedBudget}
                      onChange={(e) => setProjectForm((p) => ({ ...p, proposedBudget: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
                    <select
                      value={projectForm.priority}
                      onChange={(e) => setProjectForm((p) => ({ ...p, priority: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      {['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((pr) => <option key={pr} value={pr}>{pr}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
                    <input type="date" value={projectForm.startDate} onChange={(e) => setProjectForm((p) => ({ ...p, startDate: e.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Target Date</label>
                    <input type="date" value={projectForm.targetDate} onChange={(e) => setProjectForm((p) => ({ ...p, targetDate: e.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isSubProject ? 'Sub-Project Lead' : 'Project Team Leader'}
                  </label>
                  <select
                    value={projectForm.teamLeadId}
                    onChange={(e) => setProjectForm((p) => ({ ...p, teamLeadId: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">{isSubProject ? 'Select Sub-Project Lead...' : 'Select Team Leader...'}</option>
                    {staffOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.legalName} {s.jobTitle ? `(${s.jobTitle})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">GitHub Repository URL (Optional — Tech Projects)</label>
                      {isSubProject && (parentProj?.githubRepoUrl || siblingRepos.length > 0) && (
                        <div className="flex items-center gap-1.5">
                          {parentProj?.githubRepoUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setProjectForm((p) => ({
                                  ...p,
                                  githubRepoUrl: parentProj.githubRepoUrl || '',
                                  githubBranch: parentProj.githubBranch || 'main',
                                }))
                              }
                              className="rounded border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-700 hover:bg-orange-100"
                            >
                              Use Parent Repo
                            </button>
                          )}
                          {siblingRepos.length > 0 && (
                            <select
                              value=""
                              onChange={(e) => {
                                const src = siblingRepos.find((sr) => sr.id === e.target.value);
                                if (!src) return;
                                setProjectForm((p) => ({
                                  ...p,
                                  githubRepoUrl: src.githubRepoUrl || '',
                                  githubBranch: src.githubBranch || 'main',
                                }));
                              }}
                              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                            >
                              <option value="">Share sibling repo...</option>
                              {siblingRepos.map((sr) => (
                                <option key={sr.id} value={sr.id}>{sr.title}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                    <input
                      value={projectForm.githubRepoUrl}
                      onChange={(e) => setProjectForm((p) => ({ ...p, githubRepoUrl: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="https://github.com/org/repo"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Default Branch</label>
                    <input
                      value={projectForm.githubBranch}
                      onChange={(e) => setProjectForm((p) => ({ ...p, githubBranch: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="main"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Description &amp; Objectives</label>
                  <textarea
                    rows={3}
                    value={projectForm.description}
                    onChange={(e) => setProjectForm((p) => ({ ...p, description: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowCreateProjectModal(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold">Cancel</button>
                  <button type="submit" disabled={submitting} className="rounded-lg px-4 py-2 text-xs font-bold text-white" style={{ background: activeBrandColor }}>
                    {submitting ? 'Creating...' : isSubProject ? 'Create Sub-Project' : 'Create Project'}
                  </button>
                </div>
              </form>
            </div>
          </div>
          );
        })()}

        {/* Global Cmd+K Command Palette */}
        <CommandPaletteModal
          open={showCommandPalette}
          onClose={() => setShowCommandPalette(false)}
          projects={projects}
          workItems={workItems}
          teams={teams}
          savedViews={savedViews}
          actorPermissions={data?.actor || null}
          onNavigateSection={(sec) => {
            setSelectedProjectDossier(null);
            setActiveSection(sec);
          }}
          onOpenProjectHub={(proj) => setSelectedProjectDossier(proj)}
          onOpenWorkItem={(item) => setSelectedWorkItem(item)}
          onOpenNewIssue={() => setShowCreateTaskModal(true)}
          onOpenNewProject={() => setShowCreateProjectModal(true)}
        />

        {/* Compact Linear-Style Quick-Create Issue Modal */}
        <QuickCreateIssueModal
          open={showCreateTaskModal}
          onClose={() => setShowCreateTaskModal(false)}
          onCreated={loadWorkspace}
          projects={projects}
          teams={teams}
          sprints={sprints}
          staffOptions={staffOptions}
          labels={labels}
          workItems={workItems}
          issueTemplates={data?.issueTemplates || []}
          leaveEmployeeIds={(ecosystemData?.leaves || []).map((l: any) => l.employeeId)}
          defaultProjectId={taskForm.projectId || projects[0]?.id}
          defaultStatus={quickCreateDefaults.status}
          defaultDueDate={quickCreateDefaults.dueDate}
        />

        {/* Work Item Detail Drawer */}
        {selectedWorkItem && (
          <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
            <div className="w-full max-w-xl bg-white h-full overflow-y-auto p-6 shadow-2xl space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-mono font-bold text-slate-500">{selectedWorkItem.itemKey} · {selectedWorkItem.itemType}</div>
                  <h3 className="text-lg font-bold text-slate-900 mt-1">{selectedWorkItem.title}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await postAction(
                        '/api/projects/work-items',
                        { action: 'TOGGLE_SUBSCRIPTION', workItemId: selectedWorkItem.id },
                        subscribedWorkItemIds.includes(selectedWorkItem.id) ? 'Unsubscribed from issue.' : 'Subscribed to issue updates.'
                      );
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                      subscribedWorkItemIds.includes(selectedWorkItem.id)
                        ? 'border-orange-300 bg-orange-50 text-orange-700'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {subscribedWorkItemIds.includes(selectedWorkItem.id) ? '★ Subscribed' : '☆ Subscribe'}
                  </button>
                  <button onClick={() => setSelectedWorkItem(null)}><X className="h-5 w-5 text-slate-400" /></button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-500 block mb-1">Status</span>
                  <select
                    value={selectedWorkItem.status}
                    onChange={async (e) => {
                      const next = e.target.value;
                      setSelectedWorkItem((p: any) => ({ ...p, status: next }));
                      await patchWorkItem(selectedWorkItem.id, { status: next });
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold text-slate-800"
                  >
                    {['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'QA_TESTING', 'BLOCKED', 'DONE', 'ACCEPTED'].map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="text-slate-500 block mb-1">Priority</span>
                  <select
                    value={selectedWorkItem.priority}
                    onChange={async (e) => {
                      const next = e.target.value;
                      setSelectedWorkItem((p: any) => ({ ...p, priority: next }));
                      await patchWorkItem(selectedWorkItem.id, { priority: next });
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold text-slate-800"
                  >
                    {['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((pr) => (
                      <option key={pr} value={pr}>{pr}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="text-slate-500 block mb-1">Assignee</span>
                  <select
                    value={selectedWorkItem.assigneeId || ''}
                    onChange={async (e) => {
                      const next = e.target.value || null;
                      setSelectedWorkItem((p: any) => ({ ...p, assigneeId: next }));
                      await patchWorkItem(selectedWorkItem.id, { assigneeId: next });
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-800"
                  >
                    <option value="">Unassigned</option>
                    {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.legalName}</option>)}
                  </select>
                </div>
                <div>
                  <span className="text-slate-500 block mb-1">Due Date</span>
                  <input
                    type="date"
                    value={selectedWorkItem.dueDate || ''}
                    onChange={async (e) => {
                      const next = e.target.value || null;
                      setSelectedWorkItem((p: any) => ({ ...p, dueDate: next }));
                      await patchWorkItem(selectedWorkItem.id, { dueDate: next });
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-800"
                  />
                </div>
              </div>
              {selectedWorkItem.acceptanceCriteria && (
                <div>
                  <div className="text-xs font-bold uppercase text-slate-500 mb-1">Acceptance Criteria</div>
                  <p className="text-sm text-slate-700 whitespace-pre-wrap">{selectedWorkItem.acceptanceCriteria}</p>
                </div>
              )}
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <div className="text-xs font-bold uppercase text-slate-500">Log Work Time</div>
                <div className="flex gap-2">
                  <input type="number" step="0.5" value={timeHours} onChange={(e) => setTimeHours(e.target.value)} className="w-20 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs" placeholder="Hrs" />
                  <input value={timeDesc} onChange={(e) => setTimeDesc(e.target.value)} className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs" placeholder="What did you work on?" />
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await postAction('/api/projects/work-items', {
                        action: 'LOG_TIME',
                        projectId: selectedWorkItem.projectId,
                        workItemId: selectedWorkItem.id,
                        hours: Number(timeHours),
                        description: timeDesc,
                      }, 'Time entry logged.');
                      if (ok) setTimeDesc('');
                    }}
                    className="rounded-lg px-3 py-1.5 text-xs font-bold text-white"
                    style={{ background: activeBrandColor }}
                  >
                    Log
                  </button>
                </div>
              </div>
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <div className="text-xs font-bold uppercase text-slate-500">Add Comment</div>
                <div className="flex gap-2">
                  <input value={commentText} onChange={(e) => setCommentText(e.target.value)} className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs" placeholder="Write a comment or @mention..." />
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await postAction('/api/projects/work-items', {
                        action: 'ADD_COMMENT',
                        projectId: selectedWorkItem.projectId,
                        workItemId: selectedWorkItem.id,
                        body: commentText,
                      }, 'Comment added.');
                      if (ok) setCommentText('');
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    Post
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Risk Modal */}
        {showCreateRiskModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-slate-900">Log Risk / Issue / Blocker</h3>
                <button onClick={() => setShowCreateRiskModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await postAction('/api/projects/governance', { action: 'CREATE_RISK', ...riskForm }, 'Risk logged.');
                  if (ok) setShowCreateRiskModal(false);
                }}
                className="space-y-3"
              >
                <select required value={riskForm.projectId} onChange={(e) => setRiskForm((p) => ({ ...p, projectId: e.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <option value="">Select project...</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.projectCode} — {p.title}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-3">
                  <select value={riskForm.recordType} onChange={(e) => setRiskForm((p) => ({ ...p, recordType: e.target.value }))} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <option value="RISK">RISK</option>
                    <option value="ISSUE">ISSUE</option>
                    <option value="BLOCKER">BLOCKER</option>
                  </select>
                  <select value={riskForm.severity} onChange={(e) => setRiskForm((p) => ({ ...p, severity: e.target.value }))} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>
                <input required value={riskForm.title} onChange={(e) => setRiskForm((p) => ({ ...p, title: e.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="Title" />
                <textarea required rows={3} value={riskForm.description} onChange={(e) => setRiskForm((p) => ({ ...p, description: e.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="Description & impact" />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowCreateRiskModal(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold">Cancel</button>
                  <button type="submit" className="rounded-lg px-4 py-2 text-xs font-bold text-white" style={{ background: activeBrandColor }}>Save</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Sprint Modal */}
        {showCreateSprintModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-slate-900">Create Sprint / Cycle</h3>
                <button onClick={() => setShowCreateSprintModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await postAction('/api/projects', { action: 'CREATE_SPRINT', ...sprintForm }, 'Sprint created.');
                  if (ok) setShowCreateSprintModal(false);
                }}
                className="space-y-3"
              >
                <input required value={sprintForm.name} onChange={(e) => setSprintForm((p) => ({ ...p, name: e.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="Sprint 1 — Core API" />
                <input value={sprintForm.goal} onChange={(e) => setSprintForm((p) => ({ ...p, goal: e.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="Sprint goal" />
                <div className="grid grid-cols-2 gap-3">
                  <input type="date" value={sprintForm.startDate} onChange={(e) => setSprintForm((p) => ({ ...p, startDate: e.target.value }))} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <input type="date" value={sprintForm.endDate} onChange={(e) => setSprintForm((p) => ({ ...p, endDate: e.target.value }))} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowCreateSprintModal(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold">Cancel</button>
                  <button type="submit" className="rounded-lg px-4 py-2 text-xs font-bold text-white" style={{ background: activeBrandColor }}>Create Sprint</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Portfolio Modal */}
        {showCreatePortfolioModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              <h3 className="text-lg font-bold text-slate-900 mb-3">Create Portfolio</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await postAction(
                    '/api/projects',
                    {
                      action: 'CREATE_PORTFOLIO',
                      ...portfolioForm,
                      organizationId: portfolioForm.organizationId || selectedSubsidiaryId || undefined,
                    },
                    'Portfolio created.'
                  );
                  if (ok) {
                    setShowCreatePortfolioModal(false);
                    setPortfolioForm({ name: '', description: '', organizationId: '', ownerId: '', status: 'ACTIVE' });
                  }
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Portfolio Name</label>
                  <input
                    required
                    value={portfolioForm.name}
                    onChange={(e) => setPortfolioForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                    placeholder="e.g. 2026 GovTech Expansion"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Subsidiary Scope</label>
                    {activeSub && !activeSub.isHoldingCompany ? (
                      <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 truncate">
                        {activeSub.legalName}
                      </div>
                    ) : (
                      <select
                        value={portfolioForm.organizationId || selectedSubsidiaryId || ''}
                        onChange={(e) => setPortfolioForm((p) => ({ ...p, organizationId: e.target.value }))}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                      >
                        <option value="">All / BEMS Group</option>
                        {subsidiaries.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.legalName}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Portfolio Status</label>
                    <select
                      value={portfolioForm.status}
                      onChange={(e) => setPortfolioForm((p) => ({ ...p, status: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="ON_HOLD">On Hold</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Portfolio Owner</label>
                  <select
                    value={portfolioForm.ownerId}
                    onChange={(e) => setPortfolioForm((p) => ({ ...p, ownerId: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                  >
                    <option value="">Current Signed-In Executive</option>
                    {staffOptions.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.legalName} ({st.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={portfolioForm.description}
                    onChange={(e) => setPortfolioForm((p) => ({ ...p, description: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                    placeholder="Strategic scope and objectives..."
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCreatePortfolioModal(false)}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg px-4 py-2 text-xs font-bold text-white"
                    style={{ background: activeBrandColor }}
                  >
                    Create
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Goal Modal (always attached to a specific Portfolio) */}
        {showCreateGoalModal && (() => {
          const attachedPortfolio = portfolios.find((pf) => pf.id === goalForm.portfolioId) || null;
          return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              {attachedPortfolio && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[10px] font-bold text-orange-700 mb-1.5">
                  Portfolio: {attachedPortfolio.name}
                </span>
              )}
              <h3 className="text-lg font-bold text-slate-900 mb-3">Create Strategic Goal / OKR</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await postAction(
                    '/api/projects',
                    {
                      action: 'CREATE_GOAL',
                      ...goalForm,
                      organizationId: attachedPortfolio?.organizationId || goalForm.organizationId || selectedSubsidiaryId || undefined,
                    },
                    'Goal created.'
                  );
                  if (ok) {
                    setShowCreateGoalModal(false);
                    setGoalForm({
                      title: '',
                      description: '',
                      portfolioId: '',
                      organizationId: '',
                      ownerId: '',
                      measurementPeriod: 'Q4 2026',
                      targetValue: '100',
                      unit: '%',
                      status: 'ON_TRACK',
                    });
                  }
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Objective / Goal Title</label>
                  <input
                    required
                    value={goalForm.title}
                    onChange={(e) => setGoalForm((p) => ({ ...p, title: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                    placeholder="e.g. Deploy SmartAIRS Edo State Pilot & Biometric Ops"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Subsidiary Scope</label>
                    {activeSub && !activeSub.isHoldingCompany ? (
                      <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 truncate">
                        {activeSub.legalName}
                      </div>
                    ) : (
                      <select
                        value={goalForm.organizationId || selectedSubsidiaryId || ''}
                        onChange={(e) => setGoalForm((p) => ({ ...p, organizationId: e.target.value }))}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                      >
                        <option value="">All / BEMS Group</option>
                        {subsidiaries.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.legalName}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Goal Owner</label>
                    <select
                      value={goalForm.ownerId}
                      onChange={(e) => setGoalForm((p) => ({ ...p, ownerId: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                    >
                      <option value="">Current Signed-In Executive</option>
                      {staffOptions.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.legalName} ({st.role})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Period</label>
                    <input
                      value={goalForm.measurementPeriod}
                      onChange={(e) => setGoalForm((p) => ({ ...p, measurementPeriod: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                      placeholder="Q4 2026"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Target Value</label>
                    <input
                      type="number"
                      min="1"
                      value={goalForm.targetValue}
                      onChange={(e) => setGoalForm((p) => ({ ...p, targetValue: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                      placeholder="100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Unit</label>
                    <select
                      value={goalForm.unit}
                      onChange={(e) => setGoalForm((p) => ({ ...p, unit: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                    >
                      <option value="%">% Completion</option>
                      <option value="Sites">Sites</option>
                      <option value="₦">₦ Naira</option>
                      <option value="Users">Users</option>
                      <option value="Tasks">Deliverables</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Health Status</label>
                  <select
                    value={goalForm.status}
                    onChange={(e) => setGoalForm((p) => ({ ...p, status: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                  >
                    <option value="ON_TRACK">On Track</option>
                    <option value="AT_RISK">At Risk</option>
                    <option value="OFF_TRACK">Off Track</option>
                    <option value="ACHIEVED">Achieved</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Key Results & Success Criteria</label>
                  <textarea
                    rows={2}
                    value={goalForm.description}
                    onChange={(e) => setGoalForm((p) => ({ ...p, description: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                    placeholder="Define measurable key results, KPIs, or sign-off criteria..."
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCreateGoalModal(false)}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg px-4 py-2 text-xs font-bold text-white"
                    style={{ background: activeBrandColor }}
                  >
                    Create
                  </button>
                </div>
              </form>
            </div>
          </div>
          );
        })()}

        {/* GMD-Only BEMi Ambient AI Bar */}
        {isAiAuthorized && (
          <>
            <AiScreenEdgeGlow isActive={true} isProcessing={aiManager.isTyping} brandColor={activeBrandColor} />
            <AmbientBottomAiBar
              currentPage={`Projects · ${activeNav.label}`}
              businessName={activeBusinessName}
              userName={userName}
              userRole={actorRoleUpper}
              messages={aiManager.messages}
              isTyping={aiManager.isTyping}
              isInspectMode={isInspectMode}
              agentMode={aiManager.agentMode}
              onSetAgentMode={aiManager.setAgentMode}
              onToggleInspectMode={() => setIsInspectMode((v) => !v)}
              onSendMessage={aiManager.sendMessage}
              onConfirmAction={aiManager.handleConfirmAction}
              onCancelAction={aiManager.handleCancelAction}
              onNewChat={aiManager.startNewChat}
              onOpenHistory={() => aiManager.setIsHistoryOpen(true)}
              onOpenFullCockpit={() => setAiDrawerOpen(true)}
              onNavigate={(tab) => {
                const match = ALL_NAV_ITEMS.find((i) => i.label.toLowerCase() === tab.toLowerCase());
                if (match) setActiveSection(match.id);
              }}
            />
            <AiChatHistoryDrawer
              isOpen={aiManager.isHistoryOpen}
              onClose={() => aiManager.setIsHistoryOpen(false)}
              sessions={aiManager.sessions}
              activeSessionId={aiManager.activeSessionId}
              onSelectSession={(session) => aiManager.loadSession(session)}
              onNewChat={aiManager.startNewChat}
              onDeleteSession={(id) => aiManager.deleteSession(id)}
            />
            <AiFinancialManagerDrawer
              isOpen={aiDrawerOpen}
              onClose={() => setAiDrawerOpen(false)}
              userRole={actorRoleUpper}
              userName={userName}
              businessId={activeSub?.id || 'BEMS-GROUP'}
              currentPage={`Projects · ${activeNav.label}`}
              businessName={activeBusinessName}
              sharedMessages={aiManager.messages}
              sharedIsTyping={aiManager.isTyping}
              onSendMessage={aiManager.sendMessage}
              onConfirmAction={aiManager.handleConfirmAction}
              onCancelAction={aiManager.handleCancelAction}
              onNewChat={aiManager.startNewChat}
            />
          </>
        )}
      </main>
    </UniversalClickToAskProvider>
  );
}
