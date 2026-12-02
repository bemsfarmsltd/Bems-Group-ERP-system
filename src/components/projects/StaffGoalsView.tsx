'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronRight,
  Clock,
  DollarSign,
  FileWarning,
  Plus,
  ShieldCheck,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { AssigneeAvatarChip } from '@/components/projects/pmUiPrimitives';

interface StaffGoalsViewProps {
  staffMode?: boolean;
  isExecutive?: boolean;
  initialGoalId?: string | null;
}

function getStaffAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw =
      window.localStorage.getItem('flutter.bems_staff_user') ||
      window.localStorage.getItem('bems_staff_user');
    if (!raw) return {};
    let parsed: any = JSON.parse(raw);
    if (typeof parsed === 'string') parsed = JSON.parse(parsed);
    const token = parsed?.token ? String(parsed.token).trim() : '';
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

function addDaysIso(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

function isPastGrace(goal: any): { pastDue: boolean; pastGrace: boolean; graceCutoff: string; daysPastDue: number } {
  const today = new Date().toISOString().split('T')[0];
  const graceCutoff = addDaysIso(goal.deadline, Number(goal.graceDays ?? 1));
  const daysPastDue = Math.round((new Date(today).getTime() - new Date(goal.deadline).getTime()) / 86400000);
  const done = goal.status === 'ACHIEVED' || goal.status === 'EXCUSED_WAIVED';
  return {
    pastDue: !done && today > goal.deadline,
    pastGrace: !done && today > graceCutoff,
    graceCutoff,
    daysPastDue,
  };
}

export default function StaffGoalsView({ staffMode = false, isExecutive = false, initialGoalId = null }: StaffGoalsViewProps) {
  const [loading, setLoading] = useState(true);
  const [goals, setGoals] = useState<any[]>([]);
  const [staffOptions, setStaffOptions] = useState<any[]>([]);
  const [periodFilter, setPeriodFilter] = useState<'ALL' | 'MONTHLY' | 'ANNUAL'>('ALL');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    employeeId: '',
    periodType: 'MONTHLY' as 'MONTHLY' | 'ANNUAL',
    periodLabel: new Date().toISOString().slice(0, 7),
    title: '',
    description: '',
    targetValue: '10',
    unit: 'posts',
    deadline: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().split('T')[0],
    penaltyPercent: '5',
    graceDays: '1',
  });

  const [inspectedEmpId, setInspectedEmpId] = useState<string | null>(null);
  const [managedGoalId, setManagedGoalId] = useState<string | null>(initialGoalId);
  const [penaltyInputs, setPenaltyInputs] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [progressInputs, setProgressInputs] = useState<Record<string, { val: string; note: string }>>({});
  const [excuseInputs, setExcuseInputs] = useState<Record<string, string>>({});

  const loadGoals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = staffMode ? getStaffAuthHeaders() : {};
      const res = await fetch(`/api/staff-goals${staffMode ? '?view=staff' : ''}`, {
        cache: 'no-store',
        credentials: 'include',
        headers,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load staff goals');
      setGoals(json.goals || []);
      setStaffOptions(json.staffOptions || []);
    } catch (err: any) {
      setError(err?.message || 'Could not load staff goals.');
    } finally {
      setLoading(false);
    }
  }, [staffMode]);

  useEffect(() => {
    void loadGoals();
  }, [loadGoals]);

  useEffect(() => {
    if (initialGoalId) {
      setManagedGoalId(initialGoalId);
    }
  }, [initialGoalId]);

  const filteredGoals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals.filter((g) => {
      if (periodFilter !== 'ALL' && g.periodType !== periodFilter) return false;
      if (!q) return true;
      return (
        String(g.title || '').toLowerCase().includes(q) ||
        String(g.employee?.legalName || '').toLowerCase().includes(q) ||
        String(g.periodLabel || '').toLowerCase().includes(q)
      );
    });
  }, [goals, periodFilter, search]);

  const groupedByStaff = useMemo(() => {
    const map = new Map<string, { employee: any; goals: any[] }>();
    for (const g of filteredGoals) {
      const empId = g.employeeId;
      if (!map.has(empId)) {
        map.set(empId, { employee: g.employee || { id: empId, legalName: 'Staff' }, goals: [] });
      }
      map.get(empId)!.goals.push(g);
    }
    return Array.from(map.values());
  }, [filteredGoals]);

  const getSuggestedPenaltyNgn = (empId: string, pct: number) => {
    const st = staffOptions.find((s) => s.id === empId);
    const salaryMinor = Number(st?.monthlySalaryMinor || 0);
    if (salaryMinor <= 0) return 5000;
    return Math.round(((salaryMinor / 100) * pct) / 100);
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.employeeId || !form.title.trim() || !form.deadline) return;
    setBusy(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch('/api/staff-goals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          targetValue: Number(form.targetValue || 1),
          penaltyPercent: Number(form.penaltyPercent || 5),
          graceDays: Number(form.graceDays || 1),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to assign goal');
      setForm((prev) => ({ ...prev, title: '', description: '' }));
      setFeedback('Staff goal assigned successfully.');
      await loadGoals();
    } catch (err: any) {
      setError(err?.message || 'Failed to assign goal.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyPenalty = async (goal: any) => {
    setBusy(true);
    setFeedback(null);
    try {
      const custom = penaltyInputs[goal.id];
      const res = await fetch('/api/staff-goals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'APPLY_GOAL_PENALTY',
          goalId: goal.id,
          deductionAmountNgn: custom !== undefined && custom !== '' ? Number(custom) : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to apply penalty');
      setFeedback(`Salary deduction flagged for "${goal.title}" and synced to HR Payroll & Finance.`);
      await loadGoals();
    } catch (err: any) {
      setError(err?.message || 'Failed to apply penalty.');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewExcuse = async (goal: any, decision: 'WAIVE' | 'REJECT') => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/staff-goals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REVIEW_GOAL_EXCUSE',
          goalId: goal.id,
          decision,
          reviewNote: reviewNotes[goal.id] || '',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to review excuse');
      setFeedback(
        decision === 'WAIVE'
          ? `Excuse approved & penalty waived for "${goal.title}" (HR & Finance updated).`
          : `Excuse rejected for "${goal.title}" — penalty confirmed for HR Payroll & Finance.`
      );
      await loadGoals();
    } catch (err: any) {
      setError(err?.message || 'Failed to review excuse.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateProgress = async (goal: any) => {
    const entry = progressInputs[goal.id];
    const nextVal = entry?.val !== undefined ? Number(entry.val) : goal.achievedValue;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/staff-goals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_PROGRESS',
          goalId: goal.id,
          achievedValue: nextVal,
          progressNote: entry?.note ?? goal.progressNote ?? '',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update progress');
      setFeedback('Goal progress updated.');
      await loadGoals();
    } catch (err: any) {
      setError(err?.message || 'Failed to update progress.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitExcuse = async (goal: any) => {
    const note = (excuseInputs[goal.id] ?? goal.excuseNote ?? '').trim();
    if (!note) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/staff-goals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SUBMIT_GOAL_EXCUSE',
          goalId: goal.id,
          excuseNote: note,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit excuse');
      setFeedback('Excuse submitted to GMD / Admin for waiver review.');
      await loadGoals();
    } catch (err: any) {
      setError(err?.message || 'Failed to submit excuse.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteGoal = async (goalId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/staff-goals?id=${encodeURIComponent(goalId)}`, { method: 'DELETE' });
      if (res.ok) await loadGoals();
    } finally {
      setBusy(false);
    }
  };

  const inspectedGroup = useMemo(
    () => (inspectedEmpId ? groupedByStaff.find((g) => g.employee.id === inspectedEmpId) || null : null),
    [inspectedEmpId, groupedByStaff]
  );

  return (
    <div className="space-y-5">
      {/* Filter & Summary Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'MONTHLY', 'ANNUAL'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriodFilter(p)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                periodFilter === p ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {p === 'ALL' ? 'All Goals' : p === 'MONTHLY' ? 'Monthly Goals' : 'Annual Goals'}
            </button>
          ))}
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff, goal, or period..."
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs min-w-[220px]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-700">
            Total Goals: {filteredGoals.length}
          </span>
          <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-700">
            Achieved: {filteredGoals.filter((g) => g.status === 'ACHIEVED').length}
          </span>
          <span className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-rose-700">
            Past Grace: {filteredGoals.filter((g) => isPastGrace(g).pastGrace).length}
          </span>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* Assign Monthly / Annual Goal Form (Executive / GMD Only) */}
      {!staffMode && isExecutive && (
        <form
          onSubmit={handleCreateGoal}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
            <Target className="h-4 w-4 text-orange-600" />
            <span>Assign Monthly or Annual Staff Goal</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Staff Member</label>
              <select
                required
                value={form.employeeId}
                onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value }))}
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
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Cadence</label>
              <select
                value={form.periodType}
                onChange={(e) => {
                  const pt = e.target.value as 'MONTHLY' | 'ANNUAL';
                  setForm((f) => ({
                    ...f,
                    periodType: pt,
                    periodLabel: pt === 'ANNUAL' ? new Date().toISOString().slice(0, 4) : new Date().toISOString().slice(0, 7),
                  }));
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
              >
                <option value="MONTHLY">Monthly Goal</option>
                <option value="ANNUAL">Annual Goal</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Period</label>
              <input
                required
                value={form.periodLabel}
                onChange={(e) => setForm((f) => ({ ...f, periodLabel: e.target.value }))}
                placeholder="2026-11 or 2026"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Target</label>
              <input
                type="number"
                min={1}
                required
                value={form.targetValue}
                onChange={(e) => setForm((f) => ({ ...f, targetValue: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Unit</label>
              <input
                required
                value={form.unit}
                onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                placeholder="posts, builds, %"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Goal Deliverable Title</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Publish 30 Instagram Reels / Build ERP Payroll"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Deadline *</label>
              <input
                type="date"
                required
                value={form.deadline}
                onChange={(e) => setForm((f) => ({ ...f, deadline: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Penalty (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={form.penaltyPercent}
                onChange={(e) => setForm((f) => ({ ...f, penaltyPercent: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Grace Days</label>
              <input
                type="number"
                min={0}
                max={60}
                value={form.graceDays}
                onChange={(e) => setForm((f) => ({ ...f, graceDays: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
              />
            </div>
            <div>
              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Assign Goal
              </button>
            </div>
          </div>
        </form>
      )}

      {/* STAFF VIEW: Direct Progress & Excuse Cards */}
      {staffMode ? (
        <div className="space-y-3">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              Loading your Monthly &amp; Annual Goals...
            </div>
          ) : filteredGoals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              No Monthly or Annual Goals assigned to you yet.
            </div>
          ) : (
            filteredGoals.map((goal) => {
              const gs = isPastGrace(goal);
              const pct = Math.min(100, Math.round((Number(goal.achievedValue || 0) / Math.max(1, Number(goal.targetValue || 1))) * 100));
              const prog = progressInputs[goal.id] ?? { val: String(goal.achievedValue ?? 0), note: goal.progressNote || '' };
              return (
                <div key={goal.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-extrabold text-orange-700">
                          {goal.periodType} · {goal.periodLabel}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                          {goal.status.replace(/_/g, ' ')}
                        </span>
                        {gs.pastGrace && (
                          <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-700">
                            {gs.daysPastDue}d OVERDUE · PAST GRACE
                          </span>
                        )}
                        {goal.penaltyApplied && (
                          <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                            PENALTY: ₦{(Number(goal.penaltyMinor || 0) / 100).toLocaleString()}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-900 mt-1.5">{goal.title}</h4>
                      {goal.description && <p className="text-xs text-slate-500 mt-0.5">{goal.description}</p>}
                    </div>
                    <div className="text-right text-xs text-slate-500 flex flex-col items-end gap-1.5">
                      <div>Deadline: <strong className="text-slate-900">{goal.deadline}</strong></div>
                      <div>Progress: <strong className="text-slate-900">{goal.achievedValue} / {goal.targetValue} {goal.unit}</strong> ({pct}%)</div>
                      <button
                        type="button"
                        onClick={() => setManagedGoalId(goal.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-3 py-1 text-[11px] font-bold text-orange-700 hover:bg-orange-100"
                      >
                        Manage Goal <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-orange-600 transition-all" style={{ width: `${pct}%` }} />
                  </div>

                  {/* Update Progress */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <label className="text-[11px] font-bold text-slate-600">Achieved ({goal.unit}):</label>
                    <input
                      type="number"
                      min={0}
                      value={prog.val}
                      onChange={(e) => setProgressInputs((p) => ({ ...p, [goal.id]: { ...prog, val: e.target.value } }))}
                      className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold"
                    />
                    <input
                      type="text"
                      value={prog.note}
                      onChange={(e) => setProgressInputs((p) => ({ ...p, [goal.id]: { ...prog, note: e.target.value } }))}
                      placeholder="Proof link / deliverable note..."
                      className="flex-1 min-w-[200px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUpdateProgress(goal)}
                      className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      Save Progress
                    </button>
                  </div>

                  {/* Delay Excuse if overdue or penalized */}
                  {(gs.pastDue || goal.penaltyApplied || goal.excuseNote) && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-extrabold text-rose-800">
                        <span>Delay Excuse / Waiver Request to GMD &amp; Admin</span>
                        {goal.excuseStatus && <span>Status: {goal.excuseStatus}</span>}
                      </div>
                      <textarea
                        rows={2}
                        value={excuseInputs[goal.id] ?? goal.excuseNote ?? ''}
                        onChange={(e) => setExcuseInputs((p) => ({ ...p, [goal.id]: e.target.value }))}
                        placeholder="Explain why this target wasn't met on time..."
                        className="w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs"
                      />
                      {goal.excuseReviewNote && (
                        <div className="text-[11px] text-slate-700"><strong>Admin Review:</strong> {goal.excuseReviewNote}</div>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSubmitExcuse(goal)}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700"
                        >
                          Submit Excuse for Waiver
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* ADMIN / GMD VIEW: Staff Goals Accountability Table */
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[11px] font-bold text-slate-600">
            Click any staff row to inspect all Monthly &amp; Annual Goals, review excuses, and apply or waive salary deductions
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Staff Member</th>
                  <th className="px-4 py-3">Goals Assigned</th>
                  <th className="px-4 py-3">Fulfillment</th>
                  <th className="px-4 py-3">Past Grace / Excuses</th>
                  <th className="px-4 py-3">Payroll Impact</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedByStaff.map(({ employee, goals: empGoals }) => {
                  const achieved = empGoals.filter((g) => g.status === 'ACHIEVED').length;
                  const overdue = empGoals.filter((g) => isPastGrace(g).pastGrace).length;
                  const pendingExcuses = empGoals.filter((g) => g.excuseStatus === 'PENDING').length;
                  const totalPenaltyMinor = empGoals.reduce(
                    (s, g) => s + (g.penaltyApplied ? Number(g.penaltyMinor || 0) : 0),
                    0
                  );
                  return (
                    <tr
                      key={employee.id}
                      onClick={() => setInspectedEmpId(employee.id)}
                      className="hover:bg-orange-50/40 cursor-pointer"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <AssigneeAvatarChip name={employee.legalName} size={28} />
                          <div>
                            <div className="font-bold text-slate-900 flex items-center gap-1">
                              {employee.legalName}
                              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                            </div>
                            <div className="text-[11px] text-slate-500">{employee.jobTitle || employee.employeeNumber}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800">{empGoals.length} Goal(s)</td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                          {achieved} / {empGoals.length} Achieved
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {overdue > 0 ? (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-700">
                              {overdue} Past Grace
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">On track</span>
                          )}
                          {pendingExcuses > 0 && (
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700">
                              {pendingExcuses} Excuse
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {totalPenaltyMinor > 0 ? (
                          <span className="font-extrabold text-rose-700">
                            Deduction: ₦{(totalPenaltyMinor / 100).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-slate-400">No penalty</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedEmpId(employee.id);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-orange-300 hover:bg-orange-50"
                        >
                          Inspect Goals
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {groupedByStaff.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-400">
                      {loading ? 'Loading staff goals...' : 'No staff goals assigned yet. Use the form above to assign Monthly or Annual Goals.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Large Goal Fulfillment, Penalty & Excuse Review Modal */}
      {inspectedGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
              <div className="flex items-center gap-3">
                <AssigneeAvatarChip name={inspectedGroup.employee.legalName} size={36} />
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {inspectedGroup.employee.legalName} — Monthly &amp; Annual Goals
                  </h3>
                  <p className="text-xs text-slate-500">
                    Track quantitative fulfillment, review delay excuses, and apply or waive salary deductions
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedEmpId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-slate-50/40">
              {inspectedGroup.goals.map((goal) => {
                const gs = isPastGrace(goal);
                const pct = Math.min(100, Math.round((Number(goal.achievedValue || 0) / Math.max(1, Number(goal.targetValue || 1))) * 100));
                const suggested = getSuggestedPenaltyNgn(goal.employeeId, Number(goal.penaltyPercent ?? 5));
                const penaltyVal = penaltyInputs[goal.id] !== undefined ? penaltyInputs[goal.id] : String(suggested);

                return (
                  <div key={goal.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-2xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-extrabold text-orange-700">
                            {goal.periodType} · {goal.periodLabel}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            {goal.status.replace(/_/g, ' ')}
                          </span>
                          {gs.pastGrace && (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-700">
                              {gs.daysPastDue}d OVERDUE · PAST GRACE ({gs.graceCutoff})
                            </span>
                          )}
                          {goal.penaltyApplied && (
                            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                              PENALTY: ₦{(Number(goal.penaltyMinor || 0) / 100).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-extrabold text-slate-900 mt-1">{goal.title}</div>
                        {goal.progressNote && (
                          <div className="text-xs text-slate-600 mt-0.5"><strong>Staff Note:</strong> {goal.progressNote}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        <div className="text-right">
                          <div>Deadline: <strong>{goal.deadline}</strong></div>
                          <div>Fulfilled: <strong>{goal.achievedValue} / {goal.targetValue} {goal.unit}</strong> ({pct}%)</div>
                        </div>
                        {isExecutive && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteGoal(goal.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Delete goal"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-orange-600" style={{ width: `${pct}%` }} />
                    </div>

                    {goal.excuseNote && (
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between font-extrabold text-indigo-800">
                          <span className="inline-flex items-center gap-1.5"><FileWarning className="h-3.5 w-3.5" /> Staff Delay Excuse</span>
                          <span>{goal.excuseStatus}</span>
                        </div>
                        <p className="text-slate-800">{goal.excuseNote}</p>
                        {isExecutive && goal.excuseStatus === 'PENDING' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={reviewNotes[goal.id] || ''}
                              onChange={(e) => setReviewNotes((p) => ({ ...p, [goal.id]: e.target.value }))}
                              placeholder="Optional review note..."
                              className="flex-1 min-w-[200px] rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleReviewExcuse(goal, 'WAIVE')}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" /> Approve &amp; Waive Penalty
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleReviewExcuse(goal, 'REJECT')}
                              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                            >
                              Reject Excuse &amp; Enforce
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {isExecutive && gs.pastGrace && !goal.penaltyApplied && goal.excuseStatus !== 'APPROVED_WAIVED' && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-extrabold text-rose-900">
                            Goal Missed Past Grace ({goal.penaltyPercent}% penalty, {goal.graceDays}d grace)
                          </div>
                          <div className="text-[11px] text-rose-700">
                            Creates an HR Payroll &amp; Finance salary deduction entry.
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-rose-800">Deduction (₦):</span>
                          <input
                            type="number"
                            min={0}
                            value={penaltyVal}
                            onChange={(e) => setPenaltyInputs((p) => ({ ...p, [goal.id]: e.target.value }))}
                            className="w-28 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleApplyPenalty(goal)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                          >
                            <DollarSign className="h-3.5 w-3.5" /> Apply Salary Penalty
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Staff Goal Management Modal */}
      {staffMode && managedGoalId && (() => {
        const goal = goals.find((g) => g.id === managedGoalId);
        if (!goal) return null;
        const gs = isPastGrace(goal);
        const pct = Math.min(
          100,
          Math.round((Number(goal.achievedValue || 0) / Math.max(1, Number(goal.targetValue || 1))) * 100)
        );
        const prog = progressInputs[goal.id] ?? {
          val: String(goal.achievedValue ?? 0),
          note: goal.progressNote || '',
        };
        return (
          <div
            className="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
            onClick={() => setManagedGoalId(null)}
          >
            <div
              className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600">
                    {goal.periodType} Goal · {goal.periodLabel}
                  </div>
                  <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">{goal.title}</h3>
                  {goal.description && <p className="text-xs text-slate-500 mt-0.5">{goal.description}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => setManagedGoalId(null)}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="overflow-y-auto p-6 space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Target</div>
                    <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                      {goal.targetValue} {goal.unit}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Achieved</div>
                    <div className="text-sm font-extrabold text-orange-600 mt-0.5">
                      {goal.achievedValue} ({pct}%)
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Deadline</div>
                    <div className="text-sm font-extrabold text-slate-900 mt-0.5">{goal.deadline}</div>
                    <div className="text-[10px] text-slate-500">Grace: {goal.graceDays ?? 1}d</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Status</div>
                    <div className="text-xs font-extrabold text-slate-900 mt-1">{goal.status.replace(/_/g, ' ')}</div>
                    <div className="text-[10px] text-slate-500">Penalty: {goal.penaltyPercent ?? 5}%</div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1.5">
                    <span>Completion Progress</span>
                    <span>{pct}%</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-orange-600 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="text-xs font-extrabold text-slate-900">Update Your Progress</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">Achieved ({goal.unit})</span>
                      <input
                        type="number"
                        min={0}
                        value={prog.val}
                        onChange={(e) => setProgressInputs((p) => ({ ...p, [goal.id]: { ...prog, val: e.target.value } }))}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-[11px] font-bold text-slate-600">Proof Link / Deliverable Note</span>
                      <input
                        type="text"
                        value={prog.note}
                        onChange={(e) => setProgressInputs((p) => ({ ...p, [goal.id]: { ...prog, note: e.target.value } }))}
                        placeholder="Paste link or describe completed deliverable..."
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUpdateProgress(goal)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Save Progress
                    </button>
                  </div>
                </div>

                {(gs.pastDue || goal.penaltyApplied || goal.excuseNote) && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-extrabold text-rose-800">
                      <span>Delay Excuse / Waiver Request to GMD &amp; Admin</span>
                      {goal.excuseStatus && <span>Status: {goal.excuseStatus}</span>}
                    </div>
                    <textarea
                      rows={2}
                      value={excuseInputs[goal.id] ?? goal.excuseNote ?? ''}
                      onChange={(e) => setExcuseInputs((p) => ({ ...p, [goal.id]: e.target.value }))}
                      placeholder="Explain why this target wasn't met on time..."
                      className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs text-slate-900"
                    />
                    {goal.excuseReviewNote && (
                      <div className="text-xs text-slate-700">
                        <strong>Admin Review:</strong> {goal.excuseReviewNote}
                      </div>
                    )}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSubmitExcuse(goal.id)}
                        className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        Submit Excuse
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
