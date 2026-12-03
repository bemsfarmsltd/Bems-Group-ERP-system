'use client';

import React, { useMemo, useState } from 'react';
import {
  Users,
  Clock,
  MessageSquare,
  Plus,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Calendar,
  TrendingUp,
} from 'lucide-react';
import { postProjectAction } from './types';
import ProjectTeamsChatView from '../ProjectTeamsChatView';
import { hasProjectAction, type ProjectActorLike } from '@/lib/projects/project-permissions';

interface ProjectResourceTimesheetHubProps {
  project: any;
  workItems: any[];
  timeEntries: any[];
  staffOptions: any[];
  actorPermissions?: ProjectActorLike | null;
  onSelectWorkItem: (item: any) => void;
  onRefresh: () => Promise<void>;
}

const DEFAULT_HOURLY_RATE_NGN = 4500;

export default function ProjectResourceTimesheetHub({
  project,
  workItems,
  timeEntries,
  staffOptions,
  actorPermissions,
  onSelectWorkItem,
  onRefresh,
}: ProjectResourceTimesheetHubProps) {
  const can = (category: string, action: string) =>
    !actorPermissions || hasProjectAction(actorPermissions, category, action);
  const canLogTime = can('workload', 'log_time_entry');
  const canApproveTimesheets = can('workload', 'approve_timesheets');
  const canViewChat = can('project_chat', 'view_chat');
  const [subTab, setSubTab] = useState<'capacity' | 'timesheets' | 'chat'>('capacity');
  const [busy, setBusy] = useState(false);

  const projTimeEntries = useMemo(
    () => (timeEntries || []).filter((t: any) => t.projectId === project.id || t.project?.id === project.id),
    [timeEntries, project.id]
  );

  const members: any[] = useMemo(() => project.members || [], [project.members]);

  // Build resource capacity matrix combining assigned members + work item assignees
  const resourceRows = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeId: string;
        name: string;
        role: string;
        raci: string;
        allocationPct: number;
        weeklyCapacityHrs: number;
        openTasks: number;
        completedTasks: number;
        estimatedHrs: number;
        loggedHrs: number;
        billableHrs: number;
        slaStatus: string;
      }
    >();

    for (const m of members) {
      const empId = m.employeeId || m.employee?.id;
      if (!empId) continue;
      const alloc = Number(m.allocationPercent || 100);
      map.set(empId, {
        employeeId: empId,
        name: m.employee?.legalName || 'Staff Member',
        role: String(m.projectRole || 'MEMBER').replace(/_/g, ' '),
        raci: m.raciRole || 'R',
        allocationPct: alloc,
        weeklyCapacityHrs: Math.round((40 * alloc) / 100),
        openTasks: 0,
        completedTasks: 0,
        estimatedHrs: 0,
        loggedHrs: 0,
        billableHrs: 0,
        slaStatus: m.slaStatus || 'ON_TRACK',
      });
    }

    for (const w of workItems) {
      const empId = w.assigneeId || w.assignee?.id;
      if (!empId) continue;
      if (!map.has(empId)) {
        map.set(empId, {
          employeeId: empId,
          name: w.assignee?.legalName || 'Assigned Staff',
          role: w.assignee?.jobTitle || 'CONTRIBUTOR',
          raci: 'R',
          allocationPct: 100,
          weeklyCapacityHrs: 40,
          openTasks: 0,
          completedTasks: 0,
          estimatedHrs: 0,
          loggedHrs: 0,
          billableHrs: 0,
          slaStatus: 'ON_TRACK',
        });
      }
      const row = map.get(empId)!;
      const isDone = ['DONE', 'ACCEPTED'].includes(String(w.status).toUpperCase());
      if (isDone) row.completedTasks += 1;
      else row.openTasks += 1;
      row.estimatedHrs += Number(w.estimatedHours || (w.storyPoints ? w.storyPoints * 3 : 4));
    }

    for (const t of projTimeEntries) {
      const empId = t.employeeId || t.employee?.id;
      if (!empId) continue;
      if (!map.has(empId)) {
        map.set(empId, {
          employeeId: empId,
          name: t.employee?.legalName || 'Contributor',
          role: 'CONTRIBUTOR',
          raci: 'R',
          allocationPct: 100,
          weeklyCapacityHrs: 40,
          openTasks: 0,
          completedTasks: 0,
          estimatedHrs: 0,
          loggedHrs: 0,
          billableHrs: 0,
          slaStatus: 'ON_TRACK',
        });
      }
      const row = map.get(empId)!;
      const hrs = Number(t.hours || 0);
      row.loggedHrs += hrs;
      if (t.isBillable !== false) row.billableHrs += hrs;
    }

    return Array.from(map.values());
  }, [members, workItems, projTimeEntries]);

  const totalLoggedHrs = useMemo(
    () => projTimeEntries.reduce((s, t) => s + Number(t.hours || 0), 0),
    [projTimeEntries]
  );
  const totalBillableHrs = useMemo(
    () => projTimeEntries.filter((t) => t.isBillable !== false).reduce((s, t) => s + Number(t.hours || 0), 0),
    [projTimeEntries]
  );
  const totalLaborCostNgn = Math.round(totalBillableHrs * DEFAULT_HOURLY_RATE_NGN);

  const [timeForm, setTimeForm] = useState({
    employeeId: '',
    workItemId: '',
    workDate: new Date().toISOString().split('T')[0],
    hours: '4',
    isBillable: true,
    description: '',
  });

  const handleLogTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!timeForm.description.trim() || Number(timeForm.hours) <= 0) return;
    setBusy(true);
    try {
      await postProjectAction({
        action: 'LOG_TIME_ENTRY',
        projectId: project.id,
        employeeId: timeForm.employeeId || undefined,
        workItemId: timeForm.workItemId || null,
        workDate: timeForm.workDate,
        hours: Number(timeForm.hours),
        isBillable: timeForm.isBillable,
        description: timeForm.description.trim(),
      });
      setTimeForm({
        ...timeForm,
        hours: '4',
        description: '',
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Sub-Tabs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-blue-700">
            <Users className="h-3 w-3" /> Stage 3 · Resources, Capacity, Timesheets &amp; Team Chat
          </span>
          <h3 className="text-sm font-black text-slate-900 mt-0.5">
            Resource Utilization Heatmap, Billable/Non-Billable Timesheets &amp; Project Channels
          </h3>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setSubTab('capacity')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'capacity' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5 text-orange-600" /> Resource Capacity &amp; Utilization ({resourceRows.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('timesheets')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'timesheets' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="h-3.5 w-3.5 text-emerald-600" /> Timesheets &amp; Work Logs ({projTimeEntries.length})
          </button>
          {canViewChat && (
          <button
            type="button"
            onClick={() => setSubTab('chat')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              subTab === 'chat' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 text-indigo-600" /> Project Chat Channels
          </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="text-[10px] font-extrabold uppercase text-slate-400">Active Project Resources</span>
          <div className="text-xl font-black text-slate-900 mt-1">{resourceRows.length}</div>
          <span className="text-[11px] text-slate-500">Assigned across R/A/C/I roles</span>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="text-[10px] font-extrabold uppercase text-slate-400">Total Logged Hours</span>
          <div className="text-xl font-black text-slate-900 mt-1">{totalLoggedHrs.toFixed(1)}h</div>
          <span className="text-[11px] text-emerald-700 font-semibold">{totalBillableHrs.toFixed(1)}h billable</span>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="text-[10px] font-extrabold uppercase text-slate-400">Estimated Workload</span>
          <div className="text-xl font-black text-slate-900 mt-1">
            {resourceRows.reduce((s, r) => s + r.estimatedHrs, 0).toFixed(0)}h
          </div>
          <span className="text-[11px] text-slate-500">From story points &amp; task estimates</span>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="text-[10px] font-extrabold uppercase text-slate-400">Imputed Labor Burn</span>
          <div className="text-xl font-black text-orange-600 mt-1">₦{totalLaborCostNgn.toLocaleString()}</div>
          <span className="text-[11px] text-slate-500">@ ₦{DEFAULT_HOURLY_RATE_NGN.toLocaleString()}/hr blended rate</span>
        </div>
      </div>

      {/* 1. RESOURCE CAPACITY & WORKLOAD HEATMAP */}
      {subTab === 'capacity' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black text-slate-900">Resource Allocation &amp; Utilization Heatmap</h4>
              <p className="text-xs text-slate-500">
                Compare each team member&apos;s weekly capacity against assigned task hours and actual logged timesheets.
              </p>
            </div>
            <span className="text-[11px] font-bold text-slate-500">
              🟢 Optimal (≤85%) · 🟠 High Load (86–100%) · 🔴 Overallocated (&gt;100%)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Resource / Staff</th>
                  <th className="py-2.5 px-3">Role &amp; RACI</th>
                  <th className="py-2.5 px-3">Allocation</th>
                  <th className="py-2.5 px-3">Open / Done Tasks</th>
                  <th className="py-2.5 px-3">Est. Workload</th>
                  <th className="py-2.5 px-3">Logged Hrs</th>
                  <th className="py-2.5 px-3 w-48">Utilization Heatbar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {resourceRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                      No staff assigned yet. Assign stakeholders in Stage 1 (Charter &amp; RACI) or assign tasks on the board.
                    </td>
                  </tr>
                ) : (
                  resourceRows.map((r) => {
                    const loadPct = Math.min(
                      160,
                      Math.round((Math.max(r.estimatedHrs, r.loggedHrs) / Math.max(1, r.weeklyCapacityHrs)) * 100)
                    );
                    const barColor =
                      loadPct > 100 ? 'bg-rose-600' : loadPct > 85 ? 'bg-amber-500' : 'bg-emerald-500';
                    return (
                      <tr key={r.employeeId} className="hover:bg-slate-50/80">
                        <td className="py-3 px-3 font-black text-slate-900">{r.name}</td>
                        <td className="py-3 px-3">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 mr-1.5">
                            {r.role}
                          </span>
                          <span className="rounded-md bg-orange-50 border border-orange-200 px-1.5 py-0.5 text-[10px] font-black text-orange-700">
                            {r.raci}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-700">
                          {r.allocationPct}% ({r.weeklyCapacityHrs}h/wk)
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-bold text-slate-900">{r.openTasks} open</span> ·{' '}
                          <span className="text-emerald-700 font-semibold">{r.completedTasks} done</span>
                        </td>
                        <td className="py-3 px-3 font-semibold text-slate-700">{r.estimatedHrs.toFixed(1)}h</td>
                        <td className="py-3 px-3 font-bold text-slate-900">{r.loggedHrs.toFixed(1)}h</td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${barColor}`}
                                style={{ width: `${Math.min(100, loadPct)}%` }}
                              />
                            </div>
                            <span
                              className={`text-[11px] font-black ${
                                loadPct > 100
                                  ? 'text-rose-600'
                                  : loadPct > 85
                                  ? 'text-amber-600'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {loadPct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. TIMESHEET & WORK LOG REGISTER */}
      {subTab === 'timesheets' && (
        <div className="space-y-4">
          {canLogTime && (
          <form
            onSubmit={handleLogTime}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs grid grid-cols-1 gap-3 md:grid-cols-12 items-end"
          >
            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Staff Member</label>
              <select
                value={timeForm.employeeId}
                onChange={(e) => setTimeForm({ ...timeForm, employeeId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold"
              >
                <option value="">Current Signed-In User</option>
                {staffOptions.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.legalName}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Linked Task / Deliverable</label>
              <select
                value={timeForm.workItemId}
                onChange={(e) => setTimeForm({ ...timeForm, workItemId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold"
              >
                <option value="">General Project Engineering</option>
                {workItems.map((w: any) => (
                  <option key={w.id} value={w.id}>
                    {w.itemKey} · {w.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Work Date</label>
              <input
                type="date"
                value={timeForm.workDate}
                onChange={(e) => setTimeForm({ ...timeForm, workDate: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
              />
            </div>
            <div className="md:col-span-1">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Hours</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="24"
                value={timeForm.hours}
                onChange={(e) => setTimeForm({ ...timeForm, hours: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-black"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Work Summary</label>
              <input
                required
                value={timeForm.description}
                onChange={(e) => setTimeForm({ ...timeForm, description: e.target.value })}
                placeholder="What was accomplished?"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="md:col-span-2 flex items-center gap-2">
              <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={timeForm.isBillable}
                  onChange={(e) => setTimeForm({ ...timeForm, isBillable: e.target.checked })}
                  className="rounded border-slate-300 text-orange-600"
                />
                Billable
              </label>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-orange-600 px-3 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Plus className="h-3.5 w-3.5" /> Log Hours
              </button>
            </div>
          </form>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <h4 className="text-sm font-black text-slate-900 mb-3">Project Timesheet &amp; Approval Ledger</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Staff Member</th>
                    <th className="py-2.5 px-3">Task / Ticket</th>
                    <th className="py-2.5 px-3">Work Description</th>
                    <th className="py-2.5 px-3">Hours</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3 text-right">Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {projTimeEntries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                        No timesheet entries logged for this project yet. Use the form above to log billable or non-billable engineering hours.
                      </td>
                    </tr>
                  ) : (
                    projTimeEntries.map((t: any) => (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">{t.workDate}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">{t.employee?.legalName || 'Staff'}</td>
                        <td className="py-2.5 px-3">
                          {t.workItem ? (
                            <span className="font-mono font-bold text-orange-600">{t.workItem.itemKey}</span>
                          ) : (
                            <span className="text-slate-400">General</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{t.description}</td>
                        <td className="py-2.5 px-3 font-black text-slate-900">{Number(t.hours || 0).toFixed(1)}h</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              t.isBillable !== false
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {t.isBillable !== false ? 'Billable' : 'Non-Billable'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                t.approvalStatus === 'APPROVED'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : t.approvalStatus === 'REJECTED'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {t.approvalStatus || 'PENDING'}
                            </span>
                            {t.approvalStatus !== 'APPROVED' && canApproveTimesheets && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await postProjectAction({
                                    action: 'UPDATE_TIME_ENTRY_STATUS',
                                    entryId: t.id,
                                    approvalStatus: 'APPROVED',
                                  });
                                  await onRefresh();
                                }}
                                className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700"
                              >
                                Approve
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. EMBEDDED PROJECT CHAT & CHANNELS */}
      {subTab === 'chat' && canViewChat && (
        <ProjectTeamsChatView
          projects={[project]}
          workItems={workItems}
          departments={[]}
          actor={{
            id: (actorPermissions as any)?.id || staffOptions[0]?.id || 'actor',
            legalName: (actorPermissions as any)?.legalName || staffOptions[0]?.legalName || 'Project Lead',
            role: actorPermissions?.role || 'GMD',
          }}
          actorPermissions={actorPermissions}
          isExecutive={
            !actorPermissions ||
            ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN', 'CUSTOM_ADMIN'].includes(
              String(actorPermissions.role || '').toUpperCase()
            )
          }
          initialProjectId={project.id}
          onRefreshWorkspace={onRefresh}
        />
      )}
    </div>
  );
}
