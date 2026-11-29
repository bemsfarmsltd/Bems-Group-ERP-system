'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  DollarSign,
  FileWarning,
  Plus,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { AssigneeAvatarChip } from '@/components/projects/pmUiPrimitives';

interface ProjectStaffTimelinesViewProps {
  projects: any[];
  workItems?: any[];
  staffOptions: Array<{
    id: string;
    legalName: string;
    jobTitle?: string | null;
    employeeNumber?: string | null;
    monthlySalaryMinor?: string | number | null;
  }>;
  isExecutive: boolean;
  onRefresh: () => Promise<void>;
}

const SLA_STYLES: Record<string, string> = {
  ON_TRACK: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  AT_RISK: 'border-amber-200 bg-amber-50 text-amber-800',
  OVERDUE: 'border-rose-200 bg-rose-50 text-rose-700',
  COMPLETED_ON_TIME: 'border-emerald-300 bg-emerald-100 text-emerald-800',
  COMPLETED_LATE: 'border-rose-300 bg-rose-100 text-rose-800',
};

const ROLE_OPTIONS = [
  'TEAM_LEAD',
  'DEVELOPER',
  'OPERATIONS_OFFICER',
  'MEDIA_PRODUCER',
  'QA_ENGINEER',
  'DESIGNER',
  'PRODUCT_OWNER',
  'PROJECT_MEMBER',
];

function computeDaysDelta(targetDate?: string | null): { text: string; overdue: boolean } {
  if (!targetDate) return { text: 'No deadline set', overdue: false };
  const today = new Date().toISOString().split('T')[0];
  const diff = Math.round((new Date(targetDate).getTime() - new Date(today).getTime()) / 86400000);
  if (diff < 0) return { text: `${Math.abs(diff)}d overdue`, overdue: true };
  if (diff === 0) return { text: 'Due today', overdue: false };
  return { text: `${diff}d left`, overdue: false };
}

function addDaysIso(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

function getTaskGraceState(task: any, graceDays: number) {
  const done = ['DONE', 'ACCEPTED', 'ARCHIVED'].includes(String(task.status || '').toUpperCase());
  if (!task.dueDate) {
    return { done, pastDue: false, pastGrace: false, graceCutoff: null, daysPastDue: 0 };
  }
  const today = new Date().toISOString().split('T')[0];
  const graceCutoff = addDaysIso(task.dueDate, graceDays);
  const daysPastDue = Math.round((new Date(today).getTime() - new Date(task.dueDate).getTime()) / 86400000);
  const pastDue = !done && today > task.dueDate;
  const pastGrace = !done && today > graceCutoff;
  return { done, pastDue, pastGrace, graceCutoff, daysPastDue };
}

export default function ProjectStaffTimelinesView({
  projects,
  workItems = [],
  staffOptions,
  isExecutive,
  onRefresh,
}: ProjectStaffTimelinesViewProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || '');
  const [assignEmpId, setAssignEmpId] = useState('');
  const [assignRole, setAssignRole] = useState('DEVELOPER');
  const [assignStart, setAssignStart] = useState(() => new Date().toISOString().split('T')[0]);
  const [assignTarget, setAssignTarget] = useState('');
  const [assignAlloc, setAssignAlloc] = useState(100);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const [policyPercent, setPolicyPercent] = useState<string>(String(activeProject?.slaPenaltyPercent ?? 5));
  const [policyGraceDays, setPolicyGraceDays] = useState<string>(String(activeProject?.slaGraceDays ?? 1));

  useEffect(() => {
    if (activeProject) {
      setPolicyPercent(String(activeProject.slaPenaltyPercent ?? 5));
      setPolicyGraceDays(String(activeProject.slaGraceDays ?? 1));
    }
  }, [activeProject]);

  const [inspectedMember, setInspectedMember] = useState<any | null>(null);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [penaltyTaskInputs, setPenaltyTaskInputs] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  const [deductionModalMember, setDeductionModalMember] = useState<any | null>(null);
  const [deductionAmountNgn, setDeductionAmountNgn] = useState('5000');
  const [deductionReason, setDeductionReason] = useState('');

  const members = useMemo(() => activeProject?.members || [], [activeProject]);
  const graceDays = Number(activeProject?.slaGraceDays ?? 1);
  const penaltyPct = Number(activeProject?.slaPenaltyPercent ?? 5);

  const projectTasks = useMemo(
    () => (activeProject ? workItems.filter((w) => w.projectId === activeProject.id) : []),
    [workItems, activeProject]
  );

  const tasksByEmployee = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const w of projectTasks) {
      if (!w.assigneeId) continue;
      if (!map[w.assigneeId]) map[w.assigneeId] = [];
      map[w.assigneeId].push(w);
    }
    return map;
  }, [projectTasks]);

  const summary = useMemo(() => {
    const total = members.length;
    const overdue = members.filter((m: any) => {
      const mTasks = tasksByEmployee[m.employeeId] || [];
      const hasTaskOverdue = mTasks.some((t) => getTaskGraceState(t, graceDays).pastGrace);
      return m.slaStatus === 'OVERDUE' || m.slaStatus === 'COMPLETED_LATE' || hasTaskOverdue;
    }).length;
    const completed = members.filter((m: any) => String(m.slaStatus).startsWith('COMPLETED')).length;
    const flagged = members.filter((m: any) => m.salaryDeductionFlagged).length;
    const pendingExcuses = projectTasks.filter((t) => t.excuseStatus === 'PENDING').length;
    return { total, overdue, completed, flagged, pendingExcuses };
  }, [members, tasksByEmployee, graceDays, projectTasks]);

  const getSuggestedPenaltyNgn = (empId: string) => {
    const staff = staffOptions.find((s) => s.id === empId);
    const salaryMinor = Number(staff?.monthlySalaryMinor || 0);
    if (salaryMinor <= 0) return 5000;
    return Math.round(((salaryMinor / 100) * penaltyPct) / 100);
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject?.id) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/projects/staff-timelines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_PROJECT_SLA_POLICY',
          projectId: activeProject.id,
          slaPenaltyPercent: Number(policyPercent || 0),
          slaGraceDays: Number(policyGraceDays || 0),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update SLA policy');
      setFeedback('Project SLA Penalty % & Grace Days updated.');
      await onRefresh();
    } catch (err: any) {
      setFeedback(err?.message || 'Error updating SLA policy.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject?.id || !assignEmpId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/projects/staff-timelines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProject.id,
          employeeId: assignEmpId,
          projectRole: assignRole,
          assignedStartDate: assignStart,
          targetCompletionDate: assignTarget || null,
          allocationPercent: assignAlloc,
        }),
      });
      if (res.ok) {
        setAssignEmpId('');
        setAssignTarget('');
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateTimeline = async (memberId: string, patch: Record<string, any>) => {
    setBusy(true);
    try {
      await fetch('/api/projects/staff-timelines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, ...patch }),
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleApplyTaskPenalty = async (task: any) => {
    setBusy(true);
    setFeedback(null);
    try {
      const customVal = penaltyTaskInputs[task.id];
      const res = await fetch('/api/projects/staff-timelines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'APPLY_TASK_SLA_PENALTY',
          workItemId: task.id,
          deductionAmountNgn: customVal !== undefined && customVal !== '' ? Number(customVal) : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to apply SLA penalty');
      setFeedback(`SLA salary penalty applied for ${task.itemKey} and synced to HR & Finance.`);
      await onRefresh();
    } catch (err: any) {
      setFeedback(err?.message || 'Failed to apply SLA penalty.');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewExcuse = async (task: any, decision: 'WAIVE' | 'REJECT') => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/projects/staff-timelines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REVIEW_TASK_EXCUSE',
          workItemId: task.id,
          decision,
          reviewNote: reviewNotes[task.id] || '',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to review excuse');
      setFeedback(
        decision === 'WAIVE'
          ? `Excuse approved & penalty waived for ${task.itemKey} (HR & Finance updated).`
          : `Excuse rejected for ${task.itemKey} — deduction confirmed for HR Payroll & Finance.`
      );
      await onRefresh();
    } catch (err: any) {
      setFeedback(err?.message || 'Failed to review excuse.');
    } finally {
      setBusy(false);
    }
  };

  const handleFlagDeduction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deductionModalMember) return;
    setBusy(true);
    try {
      const res = await fetch('/api/projects/staff-timelines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: deductionModalMember.id,
          action: 'FLAG_DEDUCTION',
          deductionAmountNgn: Number(deductionAmountNgn || 0),
          reason: deductionReason,
        }),
      });
      if (res.ok) {
        setDeductionModalMember(null);
        setDeductionReason('');
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setBusy(true);
    try {
      await fetch(`/api/projects/staff-timelines?memberId=${encodeURIComponent(memberId)}`, {
        method: 'DELETE',
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const inspectedTasks = useMemo(
    () => (inspectedMember ? tasksByEmployee[inspectedMember.employeeId] || [] : []),
    [inspectedMember, tasksByEmployee]
  );

  return (
    <div className="space-y-5">
      {/* Header & Project Selector */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Select Project / Sub-Project
            </label>
            <select
              value={activeProject?.id || ''}
              onChange={(e) => {
                setSelectedProjectId(e.target.value);
                setInspectedMember(null);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 min-w-[260px]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectCode} · {p.title}
                </option>
              ))}
            </select>
          </div>
          {activeProject?.teamLead && (
            <div className="rounded-xl border border-orange-200 bg-orange-50/70 px-3.5 py-2 flex items-center gap-2">
              <Crown className="h-4 w-4 text-orange-600" />
              <div>
                <div className="text-[10px] font-bold uppercase text-orange-700">Project Team Leader</div>
                <div className="text-xs font-extrabold text-slate-900">{activeProject.teamLead.legalName}</div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-bold text-slate-700">
            Assigned Staff: <span className="text-slate-900">{summary.total}</span>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-700">
            Completed: {summary.completed}
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-bold text-rose-700">
            Overdue / Past Grace: {summary.overdue}
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 font-bold text-amber-800">
            Deduction Flagged: {summary.flagged}
          </div>
          {summary.pendingExcuses > 0 && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 font-bold text-indigo-700">
              Pending Excuses: {summary.pendingExcuses}
            </div>
          )}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-emerald-700 hover:text-emerald-900">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* SLA Penalty % & Grace Days Policy Bar (Executive Only) */}
      {isExecutive && activeProject && (
        <form
          onSubmit={handleSavePolicy}
          className="rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm flex flex-wrap items-end justify-between gap-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-orange-600">
              <Sliders className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-slate-900">SLA Penalty &amp; Grace Period Policy</div>
              <div className="text-[11px] text-slate-500">
                Configures salary deduction percentage and grace days after task deadline before penalty applies.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Penalty (% of Salary)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={policyPercent}
                onChange={(e) => setPolicyPercent(e.target.value)}
                className="w-28 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Grace Days After Deadline</label>
              <input
                type="number"
                min={0}
                max={60}
                value={policyGraceDays}
                onChange={(e) => setPolicyGraceDays(e.target.value)}
                className="w-28 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-900"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Save SLA Policy
            </button>
          </div>
        </form>
      )}

      {/* Assign New Staff & Timeline Form */}
      {activeProject && (
        <form
          onSubmit={handleAssignStaff}
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
        >
          <div className="md:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Staff Member</label>
            <select
              required
              value={assignEmpId}
              onChange={(e) => setAssignEmpId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <option value="">Select staff...</option>
              {staffOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.legalName} {s.jobTitle ? `(${s.jobTitle})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Project Role</label>
            <select
              value={assignRole}
              onChange={(e) => setAssignRole(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Start Date</label>
            <input
              type="date"
              value={assignStart}
              onChange={(e) => setAssignStart(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Completion Deadline</label>
            <input
              type="date"
              value={assignTarget}
              onChange={(e) => setAssignTarget(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Assign Timeline
            </button>
          </div>
        </form>
      )}

      {/* Staff Timelines & SLA Accountability Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-600">
            Click any staff row to open their full Task, Deadline, Excuse &amp; Penalty Review Modal
          </span>
          <span className="text-[11px] font-semibold text-slate-500">
            Active Policy: <strong className="text-slate-800">{penaltyPct}% penalty</strong> after{' '}
            <strong className="text-slate-800">{graceDays} grace day(s)</strong>
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Staff Member</th>
                <th className="px-4 py-3">Assigned Tasks</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Deadline</th>
                <th className="px-4 py-3">SLA &amp; Variance</th>
                <th className="px-4 py-3">Performance / Payroll Impact</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((m: any) => {
                const delta = computeDaysDelta(m.targetCompletionDate);
                const mTasks = tasksByEmployee[m.employeeId] || [];
                const overdueTasks = mTasks.filter((t) => getTaskGraceState(t, graceDays).pastGrace);
                const pendingExcuses = mTasks.filter((t) => t.excuseStatus === 'PENDING');
                const activeTaskPenaltyMinor = mTasks.reduce(
                  (sum, t) => sum + (t.slaPenaltyApplied ? Number(t.slaPenaltyMinor || 0) : 0),
                  0
                );
                const totalPenaltyMinor = Math.max(Number(m.proposedDeductionMinor || 0), activeTaskPenaltyMinor);

                return (
                  <tr
                    key={m.id}
                    onClick={() => {
                      setInspectedMember(m);
                      setExpandedTaskId(mTasks[0]?.id || null);
                    }}
                    className="hover:bg-orange-50/40 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <AssigneeAvatarChip name={m.employee?.legalName || 'Staff'} size={28} />
                        <div>
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            {m.employee?.legalName || 'Unknown'}
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {m.employee?.jobTitle || m.employee?.employeeNumber || 'Staff'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => {
                          setInspectedMember(m);
                          setExpandedTaskId(mTasks[0]?.id || null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:border-orange-300 hover:bg-orange-50"
                      >
                        <span>{mTasks.length} Task(s)</span>
                        {overdueTasks.length > 0 && (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-700">
                            {overdueTasks.length} Overdue
                          </span>
                        )}
                        {pendingExcuses.length > 0 && (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-700">
                            {pendingExcuses.length} Excuse
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={m.projectRole || 'PROJECT_MEMBER'}
                        onChange={(e) => void handleUpdateTimeline(m.id, { projectRole: e.target.value })}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-800"
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {r.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="date"
                        defaultValue={m.targetCompletionDate || ''}
                        onBlur={(e) =>
                          void handleUpdateTimeline(m.id, { targetCompletionDate: e.target.value || null })
                        }
                        className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          SLA_STYLES[m.slaStatus] || SLA_STYLES.ON_TRACK
                        }`}
                      >
                        {m.slaStatus === 'OVERDUE' || m.slaStatus === 'COMPLETED_LATE' ? (
                          <AlertTriangle className="h-3 w-3" />
                        ) : String(m.slaStatus).startsWith('COMPLETED') ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {String(m.slaStatus || 'ON_TRACK').replace(/_/g, ' ')}
                      </span>
                      <div
                        className={`text-[10px] mt-1 font-semibold ${
                          delta.overdue ? 'text-rose-600' : 'text-slate-500'
                        }`}
                      >
                        {delta.text}
                      </div>
                    </td>
                    <td className="px-4 py-3 max-w-[240px]">
                      {m.salaryDeductionFlagged || totalPenaltyMinor > 0 ? (
                        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                          <div className="font-extrabold flex items-center gap-1">
                            <DollarSign className="h-3 w-3" /> Deduction: ₦
                            {(totalPenaltyMinor / 100).toLocaleString()}
                          </div>
                          {m.performanceImpactNote && (
                            <div className="text-[10px] text-rose-700 mt-0.5 line-clamp-2">
                              {m.performanceImpactNote}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">No penalty flagged</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        {!String(m.slaStatus).startsWith('COMPLETED') && (
                          <button
                            type="button"
                            onClick={() => void handleUpdateTimeline(m.id, { action: 'MARK_COMPLETED' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                          >
                            <UserCheck className="h-3 w-3" /> Done
                          </button>
                        )}
                        {isExecutive && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeductionModalMember(m);
                              setDeductionAmountNgn(String(getSuggestedPenaltyNgn(m.employeeId)));
                              setDeductionReason(
                                `Missed SLA deadline on ${activeProject?.projectCode} (${activeProject?.title}).`
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                          >
                            <DollarSign className="h-3 w-3" /> SLA Penalty
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleRemoveMember(m.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Remove from project"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {members.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-400">
                    No staff assigned to this project yet. Use the bar above to assign staff and deadlines.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Big Staff Task, Deadline, Penalty & Excuse Review Modal */}
      {inspectedMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
              <div className="flex items-center gap-3">
                <AssigneeAvatarChip name={inspectedMember.employee?.legalName || 'Staff'} size={36} />
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {inspectedMember.employee?.legalName} — Task Fulfillment &amp; SLA Accountability
                  </h3>
                  <p className="text-xs text-slate-500">
                    {activeProject?.projectCode} · {activeProject?.title} · Policy: {penaltyPct}% salary penalty after{' '}
                    {graceDays} grace day(s)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedMember(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-slate-50/40">
              {inspectedTasks.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
                  No tasks assigned to {inspectedMember.employee?.legalName} on this project yet.
                </div>
              ) : (
                inspectedTasks.map((task) => {
                  const gs = getTaskGraceState(task, graceDays);
                  const expanded = expandedTaskId === task.id;
                  const suggestedNgn = getSuggestedPenaltyNgn(inspectedMember.employeeId);
                  const currentPenaltyInput =
                    penaltyTaskInputs[task.id] !== undefined ? penaltyTaskInputs[task.id] : String(suggestedNgn);

                  return (
                    <div
                      key={task.id}
                      className={`rounded-2xl border bg-white shadow-2xs overflow-hidden transition ${
                        gs.pastGrace && !task.slaPenaltyApplied && task.excuseStatus !== 'APPROVED_WAIVED'
                          ? 'border-rose-200'
                          : 'border-slate-200'
                      }`}
                    >
                      {/* Task Summary Row */}
                      <button
                        type="button"
                        onClick={() => setExpandedTaskId(expanded ? null : task.id)}
                        className="w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50/70"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-black text-orange-700">{task.itemKey}</span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              {task.status}
                            </span>
                            {gs.pastGrace ? (
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-700">
                                {gs.daysPastDue}d OVERDUE · PAST GRACE
                              </span>
                            ) : gs.pastDue ? (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                                IN GRACE PERIOD ({gs.graceCutoff})
                              </span>
                            ) : gs.done ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                                FULFILLED
                              </span>
                            ) : (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                ON TRACK
                              </span>
                            )}
                            {task.excuseStatus === 'PENDING' && (
                              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700">
                                EXCUSE PENDING REVIEW
                              </span>
                            )}
                            {task.excuseStatus === 'APPROVED_WAIVED' && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                                EXCUSE APPROVED &amp; WAIVED
                              </span>
                            )}
                            {task.slaPenaltyApplied && (
                              <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                                PENALTY: ₦{(Number(task.slaPenaltyMinor || 0) / 100).toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-extrabold text-slate-900">{task.title}</div>
                        </div>

                        <div className="text-right text-[11px] text-slate-500 shrink-0">
                          <div>
                            Deadline: <strong className="text-slate-800">{task.dueDate || 'None'}</strong>
                          </div>
                          {gs.graceCutoff && (
                            <div>
                              Grace Cutoff: <strong className="text-slate-800">{gs.graceCutoff}</strong>
                            </div>
                          )}
                        </div>
                      </button>

                      {/* Expanded Task Detail + Excuse & Penalty Controls */}
                      {expanded && (
                        <div className="border-t border-slate-100 bg-slate-50/50 p-5 space-y-4 text-xs">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5">
                              <div className="text-[10px] font-extrabold uppercase text-slate-500">
                                Task Description &amp; Specs
                              </div>
                              <div className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                                {task.description || 'No technical description provided.'}
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5">
                              <div className="text-[10px] font-extrabold uppercase text-slate-500">
                                Acceptance Criteria / Definition of Done
                              </div>
                              <div className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                                {task.acceptanceCriteria || 'No acceptance criteria specified.'}
                              </div>
                            </div>
                          </div>

                          {/* Staff Excuse Note Section */}
                          {task.excuseNote && (
                            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-indigo-800">
                                  <FileWarning className="h-3.5 w-3.5" /> Staff Delay Excuse / Explanation
                                </span>
                                <span className="text-[10px] font-bold text-indigo-600">
                                  Status: {task.excuseStatus || 'PENDING'}
                                </span>
                              </div>
                              <p className="text-xs font-medium text-slate-800 whitespace-pre-wrap">{task.excuseNote}</p>
                              {task.excuseReviewNote && (
                                <p className="text-[11px] text-slate-600 border-t border-indigo-200/70 pt-2">
                                  <strong>Admin Review Note:</strong> {task.excuseReviewNote}
                                </p>
                              )}

                              {isExecutive && task.excuseStatus === 'PENDING' && (
                                <div className="pt-2 flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    value={reviewNotes[task.id] || ''}
                                    onChange={(e) =>
                                      setReviewNotes((prev) => ({ ...prev, [task.id]: e.target.value }))
                                    }
                                    placeholder="Optional admin review / waiver note..."
                                    className="flex-1 min-w-[220px] rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleReviewExcuse(task, 'WAIVE')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                                  >
                                    <ShieldCheck className="h-3.5 w-3.5" /> Approve &amp; Waive Penalty
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleReviewExcuse(task, 'REJECT')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                                  >
                                    Reject Excuse &amp; Enforce
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Apply Salary Penalty Bar (Executive Only, if Past Grace & not already penalized/waived) */}
                          {isExecutive && gs.pastGrace && !task.slaPenaltyApplied && task.excuseStatus !== 'APPROVED_WAIVED' && (
                            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="text-xs font-extrabold text-rose-900">
                                  Task Past Grace Period ({gs.daysPastDue}d overdue, grace {graceDays}d)
                                </div>
                                <div className="text-[11px] text-rose-700">
                                  Flagging this penalty creates a HR Payroll &amp; Finance deduction record.
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-bold text-rose-800">Deduction (₦):</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={currentPenaltyInput}
                                  onChange={(e) =>
                                    setPenaltyTaskInputs((prev) => ({ ...prev, [task.id]: e.target.value }))
                                  }
                                  className="w-28 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                                />
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleApplyTaskPenalty(task)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                                >
                                  <DollarSign className="h-3.5 w-3.5" /> Apply Salary Penalty
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Member-Level SLA Deduction Proposal Modal */}
      {deductionModalMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleFlagDeduction}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-2 text-rose-700">
              <CalendarClock className="h-5 w-5" />
              <h3 className="text-base font-extrabold">Flag SLA Payroll Deduction</h3>
            </div>
            <p className="text-xs text-slate-600">
              Propose a salary deduction in HR Payroll &amp; Finance for{' '}
              <strong>{deductionModalMember.employee?.legalName}</strong> due to missed project timelines.
            </p>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Proposed Deduction (₦)
              </label>
              <input
                type="number"
                min={0}
                required
                value={deductionAmountNgn}
                onChange={(e) => setDeductionAmountNgn(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Performance / SLA Reason
              </label>
              <textarea
                rows={3}
                required
                value={deductionReason}
                onChange={(e) => setDeductionReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeductionModalMember(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                Flag &amp; Send to HR Payroll
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
