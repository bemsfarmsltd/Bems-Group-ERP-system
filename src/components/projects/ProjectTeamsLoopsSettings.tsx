'use client';

import React, { useState } from 'react';
import { Users, Repeat, Settings, Plus, Play, Trash2, Download, Shield } from 'lucide-react';
import { AssigneeAvatarChip } from './pmUiPrimitives';
import type { LabelRow, LoopRuleRow, SlaRuleRow, TeamRow } from './pmTypes';
import { hasProjectAction, type ProjectActorLike } from '@/lib/projects/project-permissions';

interface ProjectTeamsLoopsSettingsProps {
  section: 'teams' | 'loops' | 'settings';
  teams: TeamRow[];
  projects?: any[];
  labels: LabelRow[];
  slaRules: SlaRuleRow[];
  automations: LoopRuleRow[];
  workflows: any[];
  workItems: any[];
  staffOptions: any[];
  actorPermissions?: ProjectActorLike | null;
  onOpenProjectHub?: (project: any) => void;
  onRefresh: () => Promise<void>;
}

const LOOP_TEMPLATES = [
  {
    name: 'Project hygiene',
    triggerType: 'SCHEDULED_WEEKLY',
    actionType: 'PROJECT_HYGIENE_CHECK',
    description: 'Reviews active projects for overdue target dates and flags stale health statuses.',
    cadence: 'Weekly → Flag AT_RISK',
  },
  {
    name: 'Weekly wrap',
    triggerType: 'SCHEDULED_WEEKLY',
    actionType: 'WEEKLY_WRAP_DIGEST',
    description: 'Summarizes completed deliverables across teams for executive review.',
    cadence: 'Weekly → Compile digest',
  },
  {
    name: 'Escalate overdue priority',
    triggerType: 'SCHEDULED_DAILY',
    actionType: 'ESCALATE_OVERDUE_PRIORITY',
    description: 'Raises issue priority to URGENT when due dates pass without completion.',
    cadence: 'Daily → Raise priority',
  },
  {
    name: 'Triage queue routing',
    triggerType: 'ON_ISSUE_CREATED',
    actionType: 'TRIAGE_ROUTING',
    description: 'Evaluates new backlog/todo requests against team ownership and SLA rules.',
    cadence: 'Triage → Route & tag',
  },
];

export default function ProjectTeamsLoopsSettings({
  section,
  teams,
  projects = [],
  labels,
  slaRules,
  automations,
  workflows,
  workItems,
  staffOptions,
  actorPermissions,
  onOpenProjectHub,
  onRefresh,
}: ProjectTeamsLoopsSettingsProps) {
  const can = (category: string, action: string) =>
    !actorPermissions || hasProjectAction(actorPermissions, category, action);
  const canCreateEditTeam = can('teams', 'create_edit_team');
  const canManageTeamMembers = can('teams', 'manage_team_members');
  const canManageLoops = can('settings', 'manage_automation_loops');
  const canManageSettings = can('settings', 'manage_project_settings');
  const canExport = can('reports', 'export_data');
  const [settingsTab, setSettingsTab] = useState<'cycles' | 'loops' | 'labels' | 'slas' | 'workflows' | 'import_export'>('cycles');
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [teamForm, setTeamForm] = useState({
    name: '',
    key: '',
    description: '',
    color: '#ea580c',
    leadEmployeeId: '',
    projectId: '',
  });
  const [labelForm, setLabelForm] = useState({ name: '', color: '#3b82f6', scope: 'ISSUE' });
  const [slaForm, setSlaForm] = useState({ name: '', priority: 'URGENT', responseMinutes: '60', resolutionMinutes: '1440' });
  const [loopFeedback, setLoopFeedback] = useState('');

  const createTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch('/api/projects/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'CREATE_TEAM', ...teamForm }),
    });
    setShowTeamModal(false);
    setTeamForm({ name: '', key: '', description: '', color: '#ea580c', leadEmployeeId: '', projectId: '' });
    await onRefresh();
  };

  const addMemberToTeam = async (teamId: string, employeeId: string, role = 'MEMBER') => {
    if (!employeeId) return;
    await fetch('/api/projects/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ADD_TEAM_MEMBER', teamId, employeeId, role }),
    });
    await onRefresh();
  };

  const removeMemberFromTeam = async (memberId: string) => {
    await fetch('/api/projects/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REMOVE_TEAM_MEMBER', memberId }),
    });
    await onRefresh();
  };

  const assignProjectToTeam = async (teamId: string | null, projectId: string) => {
    if (!projectId) return;
    await fetch('/api/projects/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ASSIGN_TEAM_PROJECT', teamId, projectId }),
    });
    await onRefresh();
  };

  const toggleTeamCycleSetting = async (team: TeamRow, field: string, value: boolean) => {
    const current = (() => {
      try {
        return JSON.parse(team.cycleAutomationJson || '{}');
      } catch {
        return {};
      }
    })();
    if (field === 'cyclesEnabled') {
      await fetch('/api/projects/teams', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: team.id, cyclesEnabled: value }),
      });
    } else {
      await fetch('/api/projects/teams', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: team.id, cycleAutomationJson: { ...current, [field]: value } }),
      });
    }
    await onRefresh();
  };

  const createLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!labelForm.name.trim()) return;
    await fetch('/api/projects/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'CREATE_LABEL', ...labelForm }),
    });
    setLabelForm({ name: '', color: '#3b82f6', scope: 'ISSUE' });
    await onRefresh();
  };

  const createSla = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slaForm.name.trim()) return;
    await fetch('/api/projects/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'CREATE_SLA_RULE', ...slaForm }),
    });
    setSlaForm({ name: '', priority: 'URGENT', responseMinutes: '60', resolutionMinutes: '1440' });
    await onRefresh();
  };

  const activateLoopTemplate = async (tpl: (typeof LOOP_TEMPLATES)[number]) => {
    await fetch('/api/projects/loops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_LOOP',
        name: tpl.name,
        triggerType: tpl.triggerType,
        actionType: tpl.actionType,
      }),
    });
    await onRefresh();
  };

  const runLoopNow = async (id: string) => {
    const res = await fetch('/api/projects/loops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'RUN_LOOP', id }),
    });
    const json = await res.json();
    if (json.summary) setLoopFeedback(json.summary);
    await onRefresh();
  };

  const toggleLoopActive = async (id: string, isActive: boolean) => {
    await fetch('/api/projects/loops', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, isActive }),
    });
    await onRefresh();
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ workItems, teams, labels }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bems-projects-export-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (section === 'teams') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-2xs">
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-orange-600" />
              <h3 className="text-sm font-black text-slate-900">Teams &amp; Squads Directory ({teams.length})</h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Group staff into functional squads (e.g. <code className="font-mono font-bold text-slate-700">ENG</code>,{' '}
              <code className="font-mono font-bold text-slate-700">OPS</code>,{' '}
              <code className="font-mono font-bold text-slate-700">QA</code>), assign Team Leads, attach Active Projects, and govern sprint cycle cadence.
            </p>
          </div>
          {canCreateEditTeam && (
          <button
            type="button"
            onClick={() => setShowTeamModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-700 shadow-2xs"
          >
            <Plus className="h-3.5 w-3.5" /> Create Team / Squad
          </button>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Team &amp; Scope</th>
                <th className="py-3 px-4">Key</th>
                <th className="py-3 px-4">Team Lead &amp; Members</th>
                <th className="py-3 px-4">Active Projects Linked</th>
                <th className="py-3 px-4">Cycle Cadence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teams.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    No teams created yet. Click <strong>+ Create Team / Squad</strong> above to create a team (e.g.{' '}
                    <strong>BEM · BemsSoft Engineering</strong>), assign members, and attach projects.
                  </td>
                </tr>
              ) : (
                teams.map((t: any) => {
                  const teamProjects = projects.filter((p) => p.teamId === t.id);
                  const teamMembers: any[] = t.members || [];
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3.5 px-4">
                        <div className="font-black text-slate-900 flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                          {t.name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{t.description || 'Cross-functional project delivery squad'}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                          {t.key}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 space-y-2">
                        <div className="flex flex-wrap gap-1.5">
                          {teamMembers.map((m: any) => (
                            <span
                              key={m.id}
                              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800"
                            >
                              <AssigneeAvatarChip name={m.employee?.legalName || 'M'} size={18} />
                              <span>{m.employee?.legalName}</span>
                              {m.role === 'LEAD' && (
                                <span className="rounded bg-orange-100 px-1 text-[9px] font-black text-orange-700">
                                  LEAD
                                </span>
                              )}
                              {canManageTeamMembers && (
                              <button
                                type="button"
                                onClick={() => void removeMemberFromTeam(m.id)}
                                className="text-slate-400 hover:text-rose-600 ml-0.5"
                                title="Remove member from team"
                              >
                                ×
                              </button>
                              )}
                            </span>
                          ))}
                        </div>
                        {canManageTeamMembers && (
                        <div className="flex items-center gap-1.5">
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              if (!e.target.value) return;
                              void addMemberToTeam(t.id, e.target.value, 'MEMBER');
                              e.target.value = '';
                            }}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                          >
                            <option value="">+ Add Staff Member...</option>
                            {staffOptions.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.legalName} ({s.jobTitle || s.role})
                              </option>
                            ))}
                          </select>
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              if (!e.target.value) return;
                              void addMemberToTeam(t.id, e.target.value, 'LEAD');
                              e.target.value = '';
                            }}
                            className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] font-bold text-orange-800"
                          >
                            <option value="">★ Set Team Lead...</option>
                            {staffOptions.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.legalName}
                              </option>
                            ))}
                          </select>
                        </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 space-y-2">
                        <div className="flex flex-wrap gap-1.5">
                          {teamProjects.length === 0 ? (
                            <span className="text-[11px] text-slate-400">No projects linked yet</span>
                          ) : (
                            teamProjects.map((p) => (
                              <span
                                key={p.id}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800"
                              >
                                <button
                                  type="button"
                                  onClick={() => onOpenProjectHub?.(p)}
                                  className="hover:text-orange-600"
                                >
                                  <span className="font-mono text-orange-700 mr-1">{p.projectCode}</span>
                                  {p.title}
                                </button>
                                {canCreateEditTeam && (
                                <button
                                  type="button"
                                  onClick={() => void assignProjectToTeam(null, p.id)}
                                  className="text-slate-400 hover:text-rose-600"
                                  title="Unlink project from team"
                                >
                                  ×
                                </button>
                                )}
                              </span>
                            ))
                          )}
                        </div>
                        {canCreateEditTeam && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (!e.target.value) return;
                            void assignProjectToTeam(t.id, e.target.value);
                            e.target.value = '';
                          }}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                        >
                          <option value="">+ Attach Project / Sub-Project...</option>
                          {projects
                            .filter((p) => p.teamId !== t.id)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.projectCode} · {p.title}
                              </option>
                            ))}
                        </select>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {canCreateEditTeam ? (
                          <button
                            type="button"
                            onClick={() => void toggleTeamCycleSetting(t, 'cyclesEnabled', !t.cyclesEnabled)}
                            className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold transition ${
                              t.cyclesEnabled
                                ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {t.cyclesEnabled ? `✓ Cycles Active (${t.cycleDurationDays}d)` : 'Cycles Off'}
                          </button>
                        ) : (
                          <span
                            className={`inline-block rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                              t.cyclesEnabled
                                ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {t.cyclesEnabled ? `✓ Cycles Active (${t.cycleDurationDays}d)` : 'Cycles Off'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {showTeamModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
            <form
              onSubmit={createTeam}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-3"
            >
              <h4 className="text-sm font-black text-slate-900">Create Team / Functional Squad</h4>
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  value={teamForm.name}
                  onChange={(e) => setTeamForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Team name (e.g. Core Engineering)"
                  className="col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
                <input
                  required
                  value={teamForm.key}
                  onChange={(e) => setTeamForm((p) => ({ ...p, key: e.target.value.toUpperCase() }))}
                  placeholder="KEY (ENG)"
                  maxLength={6}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono font-bold uppercase"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Team Lead</label>
                  <select
                    value={teamForm.leadEmployeeId}
                    onChange={(e) => setTeamForm((p) => ({ ...p, leadEmployeeId: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold"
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
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Attach Initial Project (Optional)
                  </label>
                  <select
                    value={teamForm.projectId}
                    onChange={(e) => setTeamForm((p) => ({ ...p, projectId: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold"
                  >
                    <option value="">None yet</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.projectCode} · {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <textarea
                rows={2}
                value={teamForm.description}
                onChange={(e) => setTeamForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Team scope & responsibilities..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowTeamModal(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-orange-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
                >
                  Create Team
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (section === 'loops') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex items-center gap-2">
            <Repeat className="h-4 w-4 text-orange-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Loops & Automations</h3>
              <p className="text-xs text-slate-500">Automate recurring hygiene checks, priority escalation, and weekly wraps.</p>
            </div>
          </div>
          {loopFeedback && (
            <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              {loopFeedback}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {LOOP_TEMPLATES.map((tpl) => (
            <div key={tpl.actionType} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase text-orange-600">{tpl.cadence}</div>
                <h4 className="mt-1 text-sm font-bold text-slate-900">{tpl.name}</h4>
                <p className="mt-1 text-xs text-slate-600">{tpl.description}</p>
              </div>
              {canManageLoops && (
              <button
                type="button"
                onClick={() => activateLoopTemplate(tpl)}
                className="self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-orange-50 hover:border-orange-300"
              >
                + Enable Loop
              </button>
              )}
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h4 className="text-sm font-bold text-slate-900">Active Workspace Loops ({automations.length})</h4>
          {automations.length === 0 ? (
            <p className="text-xs text-slate-500">Enable any loop template above to start automating project hygiene.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {automations.map((rule) => (
                <div key={rule.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{rule.name}</div>
                    <div className="text-slate-500">
                      {rule.triggerType} · {rule.actionType}
                      {rule.lastTriggeredAt && ` · Last run ${new Date(rule.lastTriggeredAt).toLocaleString()}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {canManageLoops ? (
                      <>
                        <button
                          type="button"
                          onClick={() => runLoopNow(rule.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 font-bold text-orange-700 hover:bg-orange-100"
                        >
                          <Play className="h-3 w-3" /> Run Now
                        </button>
                        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rule.isActive}
                            onChange={(e) => toggleLoopActive(rule.id, e.target.checked)}
                            className="rounded border-slate-300 text-orange-600"
                          />
                          Active
                        </label>
                      </>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">
                        {rule.isActive ? 'Active' : 'Paused'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Settings
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Settings className="h-4 w-4 text-orange-600" />
          <h3 className="text-sm font-bold text-slate-900">Workspace & Team Settings</h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            ['cycles', 'Cycles Automation'],
            ['loops', 'Loops & Triggers'],
            ['labels', 'Labels'],
            ['slas', 'SLAs'],
            ['workflows', 'Statuses & Workflows'],
            ['import_export', 'Import & Export'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSettingsTab(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                settingsTab === id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {settingsTab === 'loops' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {LOOP_TEMPLATES.map((tpl) => (
              <div key={tpl.actionType} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase text-orange-600">{tpl.cadence}</div>
                  <h4 className="mt-1 text-sm font-bold text-slate-900">{tpl.name}</h4>
                  <p className="mt-1 text-xs text-slate-600">{tpl.description}</p>
                </div>
                {canManageLoops && (
                <button
                  type="button"
                  onClick={() => activateLoopTemplate(tpl)}
                  className="self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-orange-50 hover:border-orange-300"
                >
                  + Enable Loop
                </button>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Active Workspace Loops ({automations.length})</h4>
              {loopFeedback && (
                <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  {loopFeedback}
                </span>
              )}
            </div>
            {automations.length === 0 ? (
              <p className="text-xs text-slate-500">Enable any loop template above to start automating project hygiene.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {automations.map((rule) => (
                  <div key={rule.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{rule.name}</div>
                      <div className="text-slate-500">
                        {rule.triggerType} · {rule.actionType}
                        {rule.lastTriggeredAt && ` · Last run ${new Date(rule.lastTriggeredAt).toLocaleString()}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {canManageLoops ? (
                        <>
                          <button
                            type="button"
                            onClick={() => runLoopNow(rule.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 font-bold text-orange-700 hover:bg-orange-100"
                          >
                            <Play className="h-3 w-3" /> Run Now
                          </button>
                          <label className="inline-flex items-center gap-1.5 font-semibold text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={rule.isActive}
                              onChange={(e) => toggleLoopActive(rule.id, e.target.checked)}
                              className="rounded border-slate-300 text-orange-600"
                            />
                            Active
                          </label>
                        </>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">
                          {rule.isActive ? 'Active' : 'Paused'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {settingsTab === 'cycles' && (
        <div className="space-y-3">
          {teams.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
              Create a Team in the Teams tab to configure per-team Cycle automation toggles.
            </div>
          ) : (
            teams.map((t) => {
              const auto = (() => {
                try {
                  return JSON.parse(t.cycleAutomationJson || '{}');
                } catch {
                  return {};
                }
              })();
              return (
                <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{t.key} · {t.name} Cycles</h4>
                      <p className="text-xs text-slate-500">Short, time-boxed planning windows with automatic carry-over.</p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManageSettings && !canCreateEditTeam}
                        checked={t.cyclesEnabled}
                        onChange={(e) => toggleTeamCycleSetting(t, 'cyclesEnabled', e.target.checked)}
                        className="rounded border-slate-300 text-orange-600 disabled:opacity-50"
                      />
                      Enable cycles
                    </label>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 text-xs">
                    {[
                      ['autoAddActive', 'Auto-add active & due-date issues to current cycle'],
                      ['autoAddStarted', 'Auto-add started issues to current cycle'],
                      ['autoAddCompleted', 'Auto-add completed issues to current cycle'],
                      ['carryOverUnfinished', 'Carry over unfinished work when cycle closes'],
                    ].map(([field, label]) => (
                      <label key={field} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-700 cursor-pointer">
                        <span>{label}</span>
                        <input
                          type="checkbox"
                          disabled={!canManageSettings && !canCreateEditTeam}
                          checked={Boolean(auto[field])}
                          onChange={(e) => toggleTeamCycleSetting(t, field, e.target.checked)}
                          className="rounded border-slate-300 text-orange-600 disabled:opacity-50"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {settingsTab === 'labels' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          {canManageSettings && (
          <form onSubmit={createLabel} className="flex flex-wrap items-center gap-2">
            <input
              required
              value={labelForm.name}
              onChange={(e) => setLabelForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="New label name (e.g. Backend, Eticket)..."
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs flex-1 min-w-[200px]"
            />
            <input
              type="color"
              value={labelForm.color}
              onChange={(e) => setLabelForm((p) => ({ ...p, color: e.target.value }))}
              className="h-8 w-10 rounded border border-slate-200"
            />
            <select
              value={labelForm.scope}
              onChange={(e) => setLabelForm((p) => ({ ...p, scope: e.target.value }))}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="ISSUE">Issue Label</option>
              <option value="PROJECT">Project Label</option>
            </select>
            <button type="submit" className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white">
              Add Label
            </button>
          </form>
          )}

          <div className="flex flex-wrap gap-2">
            {labels.map((l) => (
              <div key={l.id} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-800">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: l.color }} />
                <span>{l.name}</span>
                <span className="text-[10px] text-slate-400">{l.scope}</span>
                {canManageSettings && (
                <button
                  type="button"
                  onClick={async () => {
                    await fetch(`/api/projects/teams?kind=label&id=${encodeURIComponent(l.id)}`, { method: 'DELETE' });
                    await onRefresh();
                  }}
                  className="text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {settingsTab === 'slas' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          {canManageSettings && (
          <form onSubmit={createSla} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input
              required
              value={slaForm.name}
              onChange={(e) => setSlaForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="SLA Rule Name"
              className="sm:col-span-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
            <select
              value={slaForm.priority}
              onChange={(e) => setSlaForm((p) => ({ ...p, priority: e.target.value }))}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="URGENT">URGENT</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
            </select>
            <input
              type="number"
              value={slaForm.resolutionMinutes}
              onChange={(e) => setSlaForm((p) => ({ ...p, resolutionMinutes: e.target.value }))}
              placeholder="Resolution (mins)"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
            <button type="submit" className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white">
              Add SLA
            </button>
          </form>
          )}

          <div className="divide-y divide-slate-100 text-xs">
            {slaRules.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Shield className="h-3.5 w-3.5 text-orange-600" />
                  <span className="font-bold text-slate-900">{r.name}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold">{r.priority}</span>
                  <span className="text-slate-500">
                    Response {r.responseMinutes}m · Resolution {r.resolutionMinutes}m
                  </span>
                </div>
                {canManageSettings && (
                <button
                  type="button"
                  onClick={async () => {
                    await fetch(`/api/projects/teams?kind=sla&id=${encodeURIComponent(r.id)}`, { method: 'DELETE' });
                    await onRefresh();
                  }}
                  className="text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {settingsTab === 'workflows' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {workflows.map((wf) => (
            <div key={wf.name} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="text-xs font-bold uppercase text-slate-500">{wf.departmentType}</div>
              <h4 className="font-bold text-slate-900">{wf.name}</h4>
              <div className="flex flex-wrap gap-1.5">
                {wf.statuses.map((st: string) => (
                  <span key={st} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                    {st}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {settingsTab === 'import_export' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
          <h4 className="text-sm font-bold text-slate-900">Import & Export Workspace Data</h4>
          <p className="text-xs text-slate-600">
            Export all active work items, teams, and labels as JSON for backup or external BI reporting.
          </p>
          {canExport ? (
            <button
              type="button"
              onClick={exportJson}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Download JSON Snapshot
            </button>
          ) : (
            <p className="text-xs font-semibold text-slate-400">
              Export permission is disabled for your admin profile.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

