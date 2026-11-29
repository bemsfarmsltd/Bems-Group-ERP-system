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
  ListChecks,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import ProjectIssuesWorkspace from '@/components/projects/ProjectIssuesWorkspace';
import ProjectHandoverVaultView from '@/components/projects/ProjectHandoverVaultView';
import ProjectStaffTimelinesView from '@/components/projects/ProjectStaffTimelinesView';
import ProjectTeamsChatView from '@/components/projects/ProjectTeamsChatView';
import QuickCreateIssueModal from '@/components/projects/QuickCreateIssueModal';
import ProjectHubView from '@/components/projects/ProjectHubView';
import JiraIssueSidePanel from '@/components/projects/methodology/JiraIssueSidePanel';
import { parseWorkflowColumns } from '@/components/projects/methodology/types';

type StaffTab = 'projects' | 'tasks' | 'timesheets' | 'chat' | 'handover' | 'team_lead';

function computeDaysDelta(targetDate?: string | null): { text: string; overdue: boolean } {
  if (!targetDate) return { text: 'No deadline set', overdue: false };
  const today = new Date().toISOString().split('T')[0];
  const diff = Math.round((new Date(targetDate).getTime() - new Date(today).getTime()) / 86400000);
  if (diff < 0) return { text: `${Math.abs(diff)}d overdue`, overdue: true };
  if (diff === 0) return { text: 'Due today', overdue: false };
  return { text: `${diff}d left`, overdue: false };
}

export default function StaffProjectsPortalClient() {
  const [tab, setTab] = useState<StaffTab>('projects');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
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
      const res = await fetch('/api/projects?view=staff', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load your projects.');
      setData(json);
    } catch (err: any) {
      setError(err?.message || 'Failed to load your projects.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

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

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {/* Top Staff Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-6 py-3.5">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/staff"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Staff Portal
            </Link>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <FolderKanban className="h-4 w-4 text-orange-600" />
                My Projects &amp; Deliverables
              </h1>
              <p className="text-xs text-slate-500">
                Execution workspace for <strong>{actor.legalName}</strong> · Deadlines, tasks, handover docs &amp; credentials
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {projects.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCreateDefaults({});
                  setShowCreateModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
              >
                + New Task
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-6 space-y-5">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        {/* Staff KPI Strip */}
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

        {/* Focused Staff Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
          {(
            [
              ['projects', 'My Projects & Timelines', CalendarClock],
              ['tasks', 'My Tasks & Board', ListChecks],
              ['timesheets', 'Timesheets & Hours', Clock],
              ['chat', 'Project Chat (Slack)', MessageSquare],
              ['handover', 'Handover, Tools, Vault & Media', KeyRound],
              ...(ledProjects.length > 0 ? [['team_lead', 'Team Lead Controls', Crown] as const] : []),
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id as StaffTab)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                tab === id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Tab Content (or Full Project Hub Parity View when a project is opened) */}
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
            onOpenNewIssue={(projectId, defs) => {
              setCreateDefaults({ ...defs, projectId });
              setShowCreateModal(true);
            }}
            onRefresh={loadData}
          />
        ) : (
          <>
        {tab === 'projects' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.length === 0 ? (
              <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                You are not assigned to any active projects yet.
              </div>
            ) : (
              projects.map((p) => {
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
                          {p.parentProject && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              <FolderTree className="h-3 w-3" /> {p.parentProject.projectCode}
                            </span>
                          )}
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
                              onClick={() => handleMarkMyDeliverableDone(me.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Mark Done
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {me?.salaryDeductionFlagged && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                        <strong>SLA Penalty Notice:</strong> {me.performanceImpactNote || 'Missed deadline flagged for payroll review.'}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                      <span className="text-slate-500">
                        Handover:{' '}
                        <strong className={myHandover?.submissionStatus === 'VERIFIED' ? 'text-emerald-700' : 'text-amber-700'}>
                          {myHandover?.submissionStatus || 'PENDING'}
                        </strong>
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setTab('handover')}
                          className="font-semibold text-slate-600 hover:text-orange-600"
                        >
                          Submit Docs &amp; Vault
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedProjectHubId(p.id)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-orange-600 transition"
                        >
                          Open Full Project Hub →
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'tasks' && (
          <ProjectIssuesWorkspace
            mode="my_work"
            actorId={actor.id}
            workItems={workItems}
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
              setCreateDefaults(defs || {});
              setShowCreateModal(true);
            }}
            onSelectWorkItem={(item) => setSelectedWorkItemId(item.id)}
            onSaveView={async () => {}}
          />
        )}

        {tab === 'timesheets' && (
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
                        No hours logged yet. Use the form above to log your daily project hours.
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

        {tab === 'chat' && (
          <ProjectTeamsChatView
            projects={projects}
            departments={departments}
            workItems={workItems}
            actor={actor}
            isExecutive={false}
            onRefreshWorkspace={loadData}
          />
        )}

        {tab === 'handover' && (
          <ProjectHandoverVaultView
            projects={projects}
            actor={actor}
            isExecutive={false}
            onRefresh={loadData}
          />
        )}

        {tab === 'team_lead' && ledProjects.length > 0 && (
          <ProjectStaffTimelinesView
            projects={ledProjects}
            staffOptions={staffOptions}
            isExecutive={false}
            onRefresh={loadData}
          />
        )}
          </>
        )}
      </main>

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
        />
      )}
    </div>
  );
}

