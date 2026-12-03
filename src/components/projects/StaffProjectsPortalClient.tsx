'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  Crown,
  FolderKanban,
  FolderTree,
  GitBranch,
  KeyRound,
  LayoutGrid,
  ListChecks,
  MessageSquare,
  RefreshCw,
  Search,
  ChevronRight,
} from 'lucide-react';
import ProjectIssuesWorkspace from '@/components/projects/ProjectIssuesWorkspace';
import ProjectHandoverVaultView from '@/components/projects/ProjectHandoverVaultView';
import ProjectStaffTimelinesView from '@/components/projects/ProjectStaffTimelinesView';
import ProjectTeamsChatView from '@/components/projects/ProjectTeamsChatView';
import QuickCreateIssueModal from '@/components/projects/QuickCreateIssueModal';
import ProjectHubView from '@/components/projects/ProjectHubView';
import ProjectsDirectoryView from '@/components/projects/ProjectsDirectoryView';
import JiraIssueSidePanel from '@/components/projects/methodology/JiraIssueSidePanel';
import { parseWorkflowColumns } from '@/components/projects/methodology/types';
import StaffGoalsView from '@/components/projects/StaffGoalsView';
import { Target } from 'lucide-react';

type StaffSection = 'overview' | 'tasks' | 'goals' | 'projects' | 'timesheets' | 'chat' | 'handover' | 'team_lead';

function computeDaysDelta(targetDate?: string | null): { text: string; overdue: boolean } {
  if (!targetDate) return { text: 'No deadline set', overdue: false };
  const today = new Date().toISOString().split('T')[0];
  const diff = Math.round((new Date(targetDate).getTime() - new Date(today).getTime()) / 86400000);
  if (diff < 0) return { text: `${Math.abs(diff)}d overdue`, overdue: true };
  if (diff === 0) return { text: 'Due today', overdue: false };
  return { text: `${diff}d left`, overdue: false };
}

function getStaffPortalToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.localStorage.getItem('flutter.bems_staff_user') ||
      window.localStorage.getItem('bems_staff_user');
    if (!raw) return null;
    let parsed: any = JSON.parse(raw);
    if (typeof parsed === 'string') parsed = JSON.parse(parsed);
    return parsed?.token ? String(parsed.token) : null;
  } catch {
    return null;
  }
}

const VALID_STAFF_SECTIONS: StaffSection[] = [
  'overview',
  'tasks',
  'goals',
  'projects',
  'timesheets',
  'chat',
  'handover',
  'team_lead',
];

export default function StaffProjectsPortalClient() {
  const [section, setSection] = useState<StaffSection>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [myGoals, setMyGoals] = useState<any[]>([]);
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [goalsRefreshKey, setGoalsRefreshKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createDefaults, setCreateDefaults] = useState<{ status?: string; dueDate?: string; projectId?: string }>({});
  const [selectedProjectHubId, setSelectedProjectHubId] = useState<string | null>(null);
  const [selectedWorkItemId, setSelectedWorkItemId] = useState<string | null>(null);
  const [timeForm, setTimeForm] = useState({
    projectId: '',
    workItemId: '',
    workDate: new Date().toISOString().split('T')[0],
    hours: '4',
    isBillable: true,
    description: '',
  });
  const [loggingTime, setLoggingTime] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const staffToken = getStaffPortalToken();
      const headers: Record<string, string> = {};
      if (staffToken) headers['Authorization'] = `Bearer ${staffToken}`;
      const [res, goalsRes] = await Promise.all([
        fetch('/api/projects?view=staff', { cache: 'no-store', headers }),
        fetch('/api/staff-goals?view=staff', { cache: 'no-store', headers }).catch(() => null),
      ]);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load your projects.');
      if (!staffToken && json?.actor?.role && !['STAFF'].includes(String(json.actor.role).toUpperCase())) {
        throw new Error('No active Staff session found. Please sign in with your Staff account at /staff.');
      }
      setData(json);
      if (goalsRes && goalsRes.ok) {
        const goalsJson = await goalsRes.json().catch(() => null);
        if (Array.isArray(goalsJson?.goals)) {
          setMyGoals(goalsJson.goals);
        }
      }
      setGoalsRefreshKey((k) => k + 1);
    } catch (err: any) {
      setError(err?.message || 'Failed to load your projects.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const origFetch = window.fetch.bind(window);
      window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const staffToken = getStaffPortalToken();
        if (staffToken && (url.startsWith('/api/projects') || url.startsWith('/api/staff-goals'))) {
          const nextHeaders = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
          if (!nextHeaders.has('Authorization')) {
            nextHeaders.set('Authorization', `Bearer ${staffToken}`);
          }
          return origFetch(input, { ...init, headers: nextHeaders });
        }
        return origFetch(input, init);
      };
      void loadData();
      return () => {
        window.fetch = origFetch;
      };
    }
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab') as StaffSection | null;
    const hubParam = params.get('projectHub');
    if (tabParam && VALID_STAFF_SECTIONS.includes(tabParam)) {
      setSection(tabParam);
    }
    if (hubParam) {
      setSelectedProjectHubId(hubParam);
    }
    setUrlHydrated(true);
  }, []);

  useEffect(() => {
    if (!urlHydrated || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('tab', section);
    if (selectedProjectHubId) {
      url.searchParams.set('projectHub', selectedProjectHubId);
    } else {
      url.searchParams.delete('projectHub');
    }
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, [section, selectedProjectHubId, urlHydrated]);

  const actor = data?.actor || { id: '', legalName: 'Staff', role: 'STAFF' };
  const projects: any[] = data?.projects || [];
  const workItems: any[] = data?.workItems || [];
  const sprints: any[] = data?.sprints || [];
  const staffOptions: any[] = data?.staffOptions || [];
  const labels: any[] = data?.labels || [];
  const teams: any[] = data?.teams || [];
  const departments: any[] = data?.departments || [];
  const activityLogs: any[] = data?.activityLogs || [];
  const subscribedWorkItemIds: string[] = data?.subscribedWorkItemIds || [];
  const milestones: any[] = data?.milestones || [];
  const timeEntries: any[] = data?.timeEntries || [];

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        String(p.title || '').toLowerCase().includes(q) ||
        String(p.projectCode || '').toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  const filteredWorkItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return workItems;
    return workItems.filter(
      (w) =>
        String(w.title || '').toLowerCase().includes(q) ||
        String(w.itemKey || '').toLowerCase().includes(q)
    );
  }, [workItems, searchQuery]);

  const myTimeEntries = useMemo(
    () => timeEntries.filter((t) => t.employeeId === actor.id || t.employee?.id === actor.id),
    [timeEntries, actor.id]
  );

  const selectedWorkItem = useMemo(
    () => (selectedWorkItemId ? workItems.find((w) => w.id === selectedWorkItemId) || null : null),
    [selectedWorkItemId, workItems]
  );

  const selectedItemProject = useMemo(
    () => (selectedWorkItem ? projects.find((p) => p.id === selectedWorkItem.projectId) || projects[0] || null : null),
    [selectedWorkItem, projects]
  );

  const selectedProjectHub = useMemo(
    () => (selectedProjectHubId ? projects.find((p) => p.id === selectedProjectHubId) || null : null),
    [selectedProjectHubId, projects]
  );

  const ledProjects = useMemo(
    () => projects.filter((p) => p.teamLeadId === actor.id),
    [projects, actor.id]
  );
  const isTeamLead = ledProjects.length > 0;

  const myStats = useMemo(() => {
    const myOpenTasks = workItems.filter(
      (w) => w.assigneeId === actor.id && !['DONE', 'ACCEPTED', 'ARCHIVED'].includes(w.status)
    ).length;
    const overdueDeadlines = projects.filter((p) => {
      const me = (p.members || []).find((m: any) => m.employeeId === actor.id);
      return me && ['OVERDUE', 'COMPLETED_LATE'].includes(me.slaStatus);
    }).length;
    const pendingHandovers = projects.filter((p) => {
      const h = (p.staffHandovers || []).find((x: any) => x.employeeId === actor.id);
      return !h || h.submissionStatus === 'PENDING';
    }).length;
    return {
      assignedProjects: projects.length,
      myOpenTasks,
      overdueDeadlines,
      pendingHandovers,
    };
  }, [projects, workItems, actor.id]);

  const handleMarkMyDeliverableDone = async (memberId: string) => {
    await fetch('/api/projects/staff-timelines?view=staff', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId, action: 'MARK_COMPLETED' }),
    });
    await loadData();
  };

  const handlePatchWorkItem = async (id: string, patch: Record<string, any>) => {
    await fetch('/api/projects/work-items?view=staff', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...patch }),
    });
    await loadData();
  };

  const handleBulkPatchWorkItems = async (ids: string[], patch: Record<string, any>) => {
    await fetch('/api/projects/work-items?view=staff', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bulkIds: ids, ...patch }),
    });
    await loadData();
  };

  const handleQuickCreateInline = async (payload: {
    title: string;
    status: string;
    projectId: string;
    dueDate?: string;
  }) => {
    await fetch('/api/projects/work-items?view=staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_WORK_ITEM',
        ...payload,
        assigneeId: actor.id,
      }),
    });
    await loadData();
  };

  const navGroups: Array<{
    label: string;
    items: Array<{ id: StaffSection; label: string; subtitle: string; icon: any }>;
  }> = [
    {
      label: 'WORKSPACE VIEWS',
      items: [
        { id: 'overview', label: 'Overview', subtitle: 'Assigned projects, SLA & deliverables', icon: LayoutGrid },
        { id: 'tasks', label: 'My Issues', subtitle: 'Board, Table, Calendar & User Stories', icon: ListChecks },
        { id: 'goals', label: 'My Goals (Monthly/Annual)', subtitle: 'Track assigned targets, progress & excuses', icon: Target },
      ],
    },
    {
      label: 'PROJECTS & EXECUTION',
      items: [
        { id: 'projects', label: 'Projects & Sub-Projects', subtitle: 'Open full Project Hub, Boards & Sprints', icon: FolderKanban },
        { id: 'timesheets', label: 'Timesheets & Hours', subtitle: 'Log billable & non-billable hours', icon: Clock },
        { id: 'chat', label: 'Project Chat (Slack)', subtitle: 'Project, Sub-Project, Issue & DM loops', icon: MessageSquare },
        { id: 'handover', label: 'Handover, Tools & Vault', subtitle: 'Submit credentials, docs & media', icon: KeyRound },
        ...(ledProjects.length > 0
          ? [{ id: 'team_lead' as StaffSection, label: 'Team Lead Controls', subtitle: 'Manage team timelines & deadlines', icon: Crown }]
          : []),
      ],
    },
  ];

  const activeNav = navGroups.flatMap((g) => g.items).find((i) => i.id === section) || navGroups[0].items[0];

  const activeSub =
    data?.actor?.primarySubsidiary ||
    (data?.subsidiaries || []).find((s: any) => String(s.type || '').toUpperCase() !== 'GROUP') ||
    (data?.subsidiaries || [])[0] ||
    null;
  const activeBrandColor = String(activeSub?.brandColor || '#ea580c');
  const activeBrandLogo = String(activeSub?.logoUrl || '/bems-group-logo.png?v=20261024');
  const activeBrandName = String(activeSub?.legalName || 'BEMS GROUP');

  const isSidebarCollapsed = sidebarCollapsed && !sidebarHovered;

  return (
    <div
      className="min-h-screen flex bg-[#f8fafc] text-slate-900"
      data-subsidiary-branded={activeBrandColor.toLowerCase() !== '#ea580c' ? 'true' : undefined}
      style={{
        ['--brand-accent' as any]: activeBrandColor,
        ['--brand-accent-soft' as any]: `${activeBrandColor}14`,
        ['--brand-accent-border' as any]: `${activeBrandColor}44`,
      }}
    >
      {/* =====================================================================
          DARK LEFT SIDEBAR (EXACT IMAGE 2 DESKTOP SHELL FOR STAFF)
         ===================================================================== */}
      <aside
        onMouseEnter={() => setSidebarHovered(true)}
        onMouseLeave={() => setSidebarHovered(false)}
        className={`${
          isSidebarCollapsed ? 'w-[72px]' : 'w-[252px]'
        } shrink-0 bg-[#0b0f17] text-slate-300 flex flex-col border-r border-slate-800/80 transition-all duration-200 sticky top-0 h-screen`}
      >
        <div className="px-4 py-4 flex items-center justify-between border-b border-slate-800/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={activeBrandLogo}
              alt={activeBrandName}
              className="h-8 w-8 rounded-lg bg-white p-0.5 object-contain shrink-0"
            />
            {!isSidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-xs font-extrabold tracking-wide text-white truncate">{activeBrandName}</div>
                <div className="text-[10px] font-semibold text-orange-400 truncate">Staff Project Portal</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="rounded-lg border border-slate-800 bg-slate-900/80 p-1.5 text-slate-400 hover:text-white"
            title="Toggle sidebar"
          >
            <ChevronRight className={`h-3.5 w-3.5 transition-transform ${isSidebarCollapsed ? '' : 'rotate-180'}`} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              {!isSidebarCollapsed && (
                <div className="px-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-orange-500/90">
                  {group.label}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = !selectedProjectHub && section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedProjectHubId(null);
                      setSection(item.id);
                    }}
                    title={item.label}
                    className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-orange-600 text-white font-bold shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                    {!isSidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-800/80 space-y-2">
          {!isSidebarCollapsed && (
            <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2">
              <div className="text-[11px] font-bold text-white truncate">{actor.legalName}</div>
              <div className="text-[10px] font-semibold text-slate-400 uppercase">{actor.role || 'STAFF'}</div>
            </div>
          )}
          <Link
            href="/staff"
            className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {!isSidebarCollapsed && <span>Back to Staff Hub</span>}
          </Link>
        </div>
      </aside>

      {/* =====================================================================
          MAIN DESKTOP WORKSPACE (EXACT IMAGE 2 LIGHT THEME)
         ===================================================================== */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top White Header Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-extrabold text-slate-900">{activeBrandName} · Staff Project Workspace</div>
            <div className="text-[11px] text-slate-500">
              {selectedProjectHub
                ? `${selectedProjectHub.projectCode} · ${selectedProjectHub.title}`
                : `${activeNav.label} — ${activeNav.subtitle}`}
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-1 max-w-md">
            <div className="relative w-full">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search assigned projects, issues, BEMS-101..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs focus:bg-white focus:border-orange-300 outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/staff"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              All Staff Modules
            </Link>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              title="Refresh"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            {isTeamLead && projects.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCreateDefaults({ projectId: selectedProjectHub?.id || projects[0]?.id });
                  setShowCreateModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
              >
                + New Issue
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          {/* If a project is opened, render the EXACT Admin ProjectHubView (scoped to Staff) */}
          {selectedProjectHub ? (
            <ProjectHubView
              project={selectedProjectHub}
              allProjects={projects}
              workItems={workItems}
              milestones={milestones}
              sprints={sprints}
              releases={data?.releases || []}
              testCases={data?.testCases || []}
              staffOptions={staffOptions}
              timeEntries={timeEntries}
              savedViews={data?.savedViews || []}
              automationRules={data?.automations || []}
              ecosystem={null}
              onClose={() => setSelectedProjectHubId(null)}
              onOpenProjectHub={(proj) => setSelectedProjectHubId(proj.id)}
              onSelectWorkItem={(item) => setSelectedWorkItemId(item.id)}
              onPatchWorkItem={handlePatchWorkItem}
              onOpenNewIssue={
                selectedProjectHub.teamLeadId === actor.id
                  ? (projectId, defs) => {
                      setCreateDefaults({ ...defs, projectId });
                      setShowCreateModal(true);
                    }
                  : undefined
              }
              onRefresh={loadData}
              staffMode={true}
              actorId={actor.id}
            />
          ) : (
            <>
              {section === 'overview' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="text-[11px] font-bold uppercase text-slate-500">Assigned Projects</div>
                      <div className="mt-1 text-2xl font-extrabold text-slate-900">{myStats.assignedProjects}</div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="text-[11px] font-bold uppercase text-slate-500">My Open Tasks</div>
                      <div className="mt-1 text-2xl font-extrabold text-orange-600">{myStats.myOpenTasks}</div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="text-[11px] font-bold uppercase text-slate-500">Overdue Deadlines</div>
                      <div className="mt-1 text-2xl font-extrabold text-rose-600">{myStats.overdueDeadlines}</div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="text-[11px] font-bold uppercase text-slate-500">Pending Handovers</div>
                      <div className="mt-1 text-2xl font-extrabold text-amber-600">{myStats.pendingHandovers}</div>
                    </div>
                  </div>

                  {/* My Monthly & Annual Goals Quick-Access Card */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600">
                          Monthly &amp; Annual Targets
                        </div>
                        <h3 className="text-sm font-extrabold text-slate-900">
                          My Assigned Goals ({myGoals.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGoalId(null);
                          setSection('goals');
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-700 hover:bg-orange-100"
                      >
                        Open Goals Desk <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {myGoals.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-500">
                        No Monthly or Annual Goals assigned to you yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {myGoals.map((g) => {
                          const pct = Math.min(
                            100,
                            Math.round((Number(g.achievedValue || 0) / Math.max(1, Number(g.targetValue || 1))) * 100)
                          );
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => {
                                setSelectedGoalId(g.id);
                                setSection('goals');
                              }}
                              className="text-left rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-orange-50/50 hover:border-orange-200 p-3.5 transition space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-extrabold text-orange-700">
                                  {g.periodType} · {g.periodLabel}
                                </span>
                                <span className="text-[11px] font-bold text-slate-600">
                                  {g.achievedValue} / {g.targetValue} {g.unit} ({pct}%)
                                </span>
                              </div>
                              <div className="text-xs font-extrabold text-slate-900 truncate">{g.title}</div>
                              <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                <div className="h-full bg-orange-600" style={{ width: `${pct}%` }} />
                              </div>
                              <div className="flex items-center justify-between text-[10.5px] text-slate-500">
                                <span>Deadline: {g.deadline}</span>
                                <span className="font-bold text-orange-700">Manage Goal →</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredProjects.map((p) => {
                      const me = (p.members || []).find((m: any) => m.employeeId === actor.id);
                      const delta = computeDaysDelta(me?.targetCompletionDate);
                      const myHandover = (p.staffHandovers || []).find((h: any) => h.employeeId === actor.id);
                      const isLead = p.teamLeadId === actor.id;
                      return (
                        <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-bold text-orange-700">{p.projectCode}</span>
                                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                  {p.methodology || 'SCRUM'}
                                </span>
                                {isLead && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-800">
                                    <Crown className="h-3 w-3" /> Team Lead
                                  </span>
                                )}
                              </div>
                              <h3 className="text-base font-extrabold text-slate-900 mt-1">{p.title}</h3>
                              <p className="text-xs text-slate-500 mt-0.5">{p.description || p.projectType}</p>
                            </div>
                            {p.githubRepoUrl && (
                              <a
                                href={p.githubRepoUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-orange-300"
                              >
                                <GitBranch className="h-3.5 w-3.5 text-orange-600" /> GitHub
                              </a>
                            )}
                          </div>

                          {me && (
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-3">
                              <div className="text-xs space-y-0.5">
                                <div className="text-slate-500">
                                  Role: <strong className="text-slate-900">{me.projectRole?.replace(/_/g, ' ')}</strong>
                                </div>
                                <div className="text-slate-500">
                                  My Deadline:{' '}
                                  <strong className="text-slate-900">{me.targetCompletionDate || 'Not set'}</strong>{' '}
                                  {!me.completedAt && (
                                    <span className={`ml-1 font-bold ${delta.overdue ? 'text-rose-600' : 'text-emerald-700'}`}>
                                      ({delta.text})
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                    me.slaStatus === 'OVERDUE' || me.slaStatus === 'COMPLETED_LATE'
                                      ? 'bg-rose-100 text-rose-700'
                                      : me.slaStatus?.startsWith('COMPLETED')
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {me.slaStatus === 'OVERDUE' ? <AlertTriangle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                                  {String(me.slaStatus || 'ON_TRACK').replace(/_/g, ' ')}
                                </span>
                                {!me.completedAt && (
                                  <button
                                    type="button"
                                    onClick={() => void handleMarkMyDeliverableDone(me.id)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark Done
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                            <span className="text-slate-500">
                              Handover:{' '}
                              <strong className={myHandover?.submissionStatus === 'VERIFIED' ? 'text-emerald-700' : 'text-amber-700'}>
                                {myHandover?.submissionStatus || 'PENDING'}
                              </strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedProjectHubId(p.id)}
                              className="rounded-lg bg-slate-900 px-3.5 py-1.5 font-bold text-white hover:bg-orange-600 transition"
                            >
                              Open Full Project Hub →
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {section === 'goals' && (
                <StaffGoalsView key={goalsRefreshKey} staffMode={true} initialGoalId={selectedGoalId} />
              )}

              {section === 'projects' && (
                <ProjectsDirectoryView
                  projects={filteredProjects}
                  workItems={filteredWorkItems}
                  ecosystem={null}
                  onOpenProjectHub={(proj) => setSelectedProjectHubId(proj.id)}
                  onSelectWorkItem={(item) => setSelectedWorkItemId(item.id)}
                  onOpenNewIssue={(projectId) => {
                    if (!isTeamLead) return;
                    setCreateDefaults({ projectId });
                    setShowCreateModal(true);
                  }}
                  onOpenNewProject={() => { if (isTeamLead) setShowCreateModal(true); }}
                  onPatchProject={async () => {}}
                />
              )}

              {section === 'tasks' && (
                <ProjectIssuesWorkspace
                  mode="my_work"
                  actorId={actor.id}
                  workItems={filteredWorkItems}
                  projects={projects}
                  sprints={sprints}
                  staffOptions={staffOptions}
                  labels={labels}
                  subscribedWorkItemIds={subscribedWorkItemIds}
                  activityLogs={activityLogs}
                  onPatchWorkItem={handlePatchWorkItem}
                  onBulkPatchWorkItems={handleBulkPatchWorkItems}
                  onQuickCreateInline={handleQuickCreateInline}
                  onOpenCreateModal={(defs) => {
                    if (!isTeamLead) return;
                    setCreateDefaults(defs || {});
                    setShowCreateModal(true);
                  }}
                  onSelectWorkItem={(item) => setSelectedWorkItemId(item.id)}
                  onSaveView={async () => {}}
                />
              )}

              {section === 'timesheets' && (
                <div className="space-y-4">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const targetProjectId = timeForm.projectId || projects[0]?.id;
                      if (!targetProjectId || !timeForm.description.trim() || Number(timeForm.hours) <= 0) return;
                      setLoggingTime(true);
                      try {
                        const res = await fetch('/api/projects?view=staff', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            action: 'LOG_TIME_ENTRY',
                            projectId: targetProjectId,
                            workItemId: timeForm.workItemId || null,
                            workDate: timeForm.workDate,
                            hours: Number(timeForm.hours),
                            isBillable: timeForm.isBillable,
                            description: timeForm.description.trim(),
                          }),
                        });
                        if (res.ok) {
                          setTimeForm((prev) => ({ ...prev, hours: '4', description: '' }));
                          await loadData();
                        }
                      } finally {
                        setLoggingTime(false);
                      }
                    }}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs"
                  >
                    <div className="md:col-span-3">
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Project</label>
                      <select
                        value={timeForm.projectId || projects[0]?.id || ''}
                        onChange={(e) => setTimeForm((p) => ({ ...p, projectId: e.target.value }))}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-900"
                      >
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.projectCode} · {p.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Task / Ticket (Optional)</label>
                      <select
                        value={timeForm.workItemId}
                        onChange={(e) => setTimeForm((p) => ({ ...p, workItemId: e.target.value }))}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-800"
                      >
                        <option value="">General Project Work</option>
                        {workItems.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.itemKey} · {w.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Date</label>
                      <input
                        type="date"
                        value={timeForm.workDate}
                        onChange={(e) => setTimeForm((p) => ({ ...p, workDate: e.target.value }))}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                      />
                    </div>
                    <div className="md:col-span-1">
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Hours</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="24"
                        required
                        value={timeForm.hours}
                        onChange={(e) => setTimeForm((p) => ({ ...p, hours: e.target.value }))}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-bold"
                      />
                    </div>
                    <div className="md:col-span-3 flex items-end gap-2">
                      <div className="flex-1">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Work Summary</label>
                        <input
                          required
                          value={timeForm.description}
                          onChange={(e) => setTimeForm((p) => ({ ...p, description: e.target.value }))}
                          placeholder="What did you complete?"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={loggingTime || projects.length === 0}
                        className="rounded-xl bg-orange-600 px-4 py-2 font-bold text-white hover:bg-orange-700 shrink-0"
                      >
                        {loggingTime ? 'Saving...' : '+ Log Hours'}
                      </button>
                    </div>
                  </form>

                  <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
                    <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between text-xs">
                      <span className="font-extrabold text-slate-900">My Logged Timesheets ({myTimeEntries.length})</span>
                      <span className="font-bold text-orange-700">
                        Total: {myTimeEntries.reduce((s, t) => s + Number(t.hours || 0), 0).toFixed(1)} hrs
                      </span>
                    </div>
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-4">Project</th>
                          <th className="py-2.5 px-4">Work Summary</th>
                          <th className="py-2.5 px-4">Hours</th>
                          <th className="py-2.5 px-4">Approval</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {myTimeEntries.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-slate-400">
                              No hours logged yet.
                            </td>
                          </tr>
                        ) : (
                          myTimeEntries.map((te: any) => (
                            <tr key={te.id} className="hover:bg-slate-50">
                              <td className="py-2.5 px-4 font-semibold text-slate-700">{te.workDate}</td>
                              <td className="py-2.5 px-4 font-mono font-bold text-orange-700">
                                {te.project?.projectCode || projects.find((p) => p.id === te.projectId)?.projectCode || '—'}
                              </td>
                              <td className="py-2.5 px-4 text-slate-900">{te.description}</td>
                              <td className="py-2.5 px-4 font-extrabold text-slate-900">{te.hours}h</td>
                              <td className="py-2.5 px-4">
                                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                                  {te.approvalStatus || 'PENDING'}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {section === 'chat' && (
                <ProjectTeamsChatView
                  projects={projects}
                  departments={departments}
                  workItems={workItems}
                  actor={actor}
                  isExecutive={false}
                  onRefreshWorkspace={loadData}
                />
              )}

              {section === 'handover' && (
                <ProjectHandoverVaultView
                  projects={projects}
                  actor={actor}
                  isExecutive={false}
                  onRefresh={loadData}
                />
              )}

              {section === 'team_lead' && ledProjects.length > 0 && (
                <ProjectStaffTimelinesView
                  projects={ledProjects}
                  workItems={workItems}
                  staffOptions={staffOptions}
                  isExecutive={false}
                  onRefresh={loadData}
                />
              )}
            </>
          )}
        </main>
      </div>

      <QuickCreateIssueModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreated={loadData}
        projects={projects}
        teams={teams}
        sprints={sprints}
        staffOptions={staffOptions}
        labels={labels}
        workItems={workItems}
        issueTemplates={data?.issueTemplates || []}
        defaultProjectId={createDefaults.projectId || projects[0]?.id}
        defaultStatus={createDefaults.status}
        defaultDueDate={createDefaults.dueDate}
      />

      {selectedWorkItem && selectedItemProject && (
        <JiraIssueSidePanel
          item={selectedWorkItem}
          project={selectedItemProject}
          allProjectItems={workItems.filter((w) => w.projectId === selectedItemProject.id)}
          staffOptions={staffOptions}
          sprints={sprints.filter((s) => !s.projectId || s.projectId === selectedItemProject.id)}
          milestones={milestones.filter((m) => m.projectId === selectedItemProject.id)}
          columns={parseWorkflowColumns(selectedItemProject)}
          timeEntries={timeEntries}
          onClose={() => setSelectedWorkItemId(null)}
          onPatchWorkItem={handlePatchWorkItem}
          onRefresh={loadData}
          canManage={selectedItemProject?.teamLeadId === actor.id}
          canEditExecution={
            selectedItemProject?.teamLeadId === actor.id || selectedWorkItem.assigneeId === actor.id
          }
        />
      )}
    </div>
  );
}
