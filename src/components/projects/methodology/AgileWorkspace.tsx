'use client';

import React, { useMemo, useState } from 'react';
import { Sparkles, Rocket, Plus, ChevronDown, ChevronRight, X } from 'lucide-react';
import { DeepMethodologyProps, ISSUE_TYPE_STYLE, fmtDate } from './types';
import JiraBoardEngine, { BulkWorkTable } from './JiraBoardEngine';
import MethodologyReports from './MethodologyReports';
import { IssueStatusIcon, PriorityBars } from '../pmUiPrimitives';

export default function AgileWorkspace(props: DeepMethodologyProps) {
  const { project, workItems, releases, columns, swimlane, milestones, cardPrefs, staffOptions, sprints, subView, projFinance, onSelectWorkItem, onPatchWorkItem, onQuickCreateInline, onBulkUpdate, onRefresh } = props;

  const projReleases = useMemo(
    () => releases.filter((r) => !r.projectId || r.projectId === project.id),
    [releases, project.id]
  );
  const epics = useMemo(
    () => workItems.filter((w) => ['EPIC', 'FEATURE'].includes(String(w.itemType || '').toUpperCase())),
    [workItems]
  );
  const standaloneItems = useMemo(
    () => workItems.filter((w) => !w.parentId && !['EPIC', 'FEATURE'].includes(String(w.itemType || '').toUpperCase())),
    [workItems]
  );

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [showReleaseModal, setShowReleaseModal] = useState(false);
  const [releaseForm, setReleaseForm] = useState({
    versionTag: `v1.${projReleases.length}.0`,
    title: '',
    environment: 'PRODUCTION',
    plannedDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    releaseNotes: '',
  });
  const [saving, setSaving] = useState(false);

  const createRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CREATE_RELEASE', projectId: project.id, ...releaseForm }),
      });
      setShowReleaseModal(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const updateReleaseStatus = async (releaseId: string, status: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_RELEASE_STATUS', releaseId, status }),
    });
    await onRefresh();
  };

  return (
    <div className="space-y-4">
      {/* Releases & Iterative Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
              <Sparkles className="h-3 w-3" /> AGILE ITERATIVE &amp; RELEASES
            </span>
            <h3 className="text-base font-black text-slate-900 mt-1">Epics, Features &amp; Release Versions</h3>
          </div>
          <button
            type="button"
            onClick={() => setShowReleaseModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" /> New Release Version
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {projReleases.length === 0 ? (
            <div className="md:col-span-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-400">
              No Release Versions created yet (e.g. v1.0.0 Pilot, v1.1.0 Biometric Sync). Click &ldquo;+ New Release Version&rdquo; above.
            </div>
          ) : (
            projReleases.map((rel) => (
              <div key={rel.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-slate-900">
                    <Rocket className="h-3.5 w-3.5 text-orange-600" /> {rel.versionTag}
                  </span>
                  <select
                    value={rel.status}
                    onChange={(e) => void updateReleaseStatus(rel.id, e.target.value)}
                    className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700"
                  >
                    {['PLANNED', 'DEV_COMPLETE', 'QA_VERIFIED', 'RELEASE_CANDIDATE', 'APPROVED', 'DEPLOYED', 'CLOSED'].map((st) => (
                      <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                </div>
                <div className="text-xs font-semibold text-slate-800">{rel.title}</div>
                <div className="text-[11px] text-slate-500">
                  {rel.environment} · Planned: {fmtDate(rel.plannedDate)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {subView === 'primary' && (
        <div className="space-y-4">
          {/* Expandable Epic -> Story Hierarchy Tree */}
          {epics.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-black text-slate-800">
                Epic &amp; Feature Hierarchy ({epics.length})
              </div>
              <div className="divide-y divide-slate-100">
                {epics.map((ep) => {
                  const children = workItems.filter((w) => w.parentId === ep.id);
                  const done = children.filter((w) => w.status === 'DONE').length;
                  const open = expanded[ep.id] !== false;
                  return (
                    <div key={ep.id}>
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50 text-xs">
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => setExpanded((p) => ({ ...p, [ep.id]: !open }))}>
                            {open ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                          </button>
                          <span className={`rounded border px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${ISSUE_TYPE_STYLE[ep.itemType] || ISSUE_TYPE_STYLE.EPIC}`}>
                            {ep.itemType}
                          </span>
                          <span onClick={() => onSelectWorkItem(ep)} className="font-mono font-bold text-orange-700 cursor-pointer">{ep.itemKey}</span>
                          <span onClick={() => onSelectWorkItem(ep)} className="font-black text-slate-900 cursor-pointer">{ep.title}</span>
                        </div>
                        <span className="text-[11px] font-bold text-slate-500">{done}/{children.length} completed</span>
                      </div>
                      {open && children.length > 0 && (
                        <div className="bg-slate-50/50 pl-10 pr-4 divide-y divide-slate-100">
                          {children.map((ch) => (
                            <div key={ch.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                              <div onClick={() => onSelectWorkItem(ch)} className="flex items-center gap-2 cursor-pointer">
                                <IssueStatusIcon status={ch.status} size={13} />
                                <span className="font-mono font-bold text-orange-700">{ch.itemKey}</span>
                                <span className="font-semibold text-slate-800">{ch.title}</span>
                              </div>
                              <PriorityBars priority={ch.priority} />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Iterative Board */}
          <JiraBoardEngine
            items={standaloneItems.length > 0 ? workItems : workItems}
            columns={columns}
            swimlane={swimlane}
            milestones={milestones}
            cardPrefs={cardPrefs}
            onSelectWorkItem={onSelectWorkItem}
            onPatchWorkItem={onPatchWorkItem}
            onQuickCreateInline={onQuickCreateInline}
          />
        </div>
      )}

      {subView === 'secondary' && (
        <BulkWorkTable
          items={workItems}
          columns={columns}
          staffOptions={staffOptions}
          sprints={sprints}
          milestones={milestones}
          onSelectWorkItem={onSelectWorkItem}
          onPatchWorkItem={onPatchWorkItem}
          onBulkUpdate={onBulkUpdate}
        />
      )}

      {subView === 'tertiary' && (
        <MethodologyReports
          methodology="AGILE"
          project={project}
          workItems={workItems}
          sprints={sprints}
          milestones={milestones}
          columns={columns}
          projFinance={projFinance}
        />
      )}

      {showReleaseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <form onSubmit={createRelease} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-slate-900">Create Release Version</h4>
              <button type="button" onClick={() => setShowReleaseModal(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input required value={releaseForm.versionTag} onChange={(e) => setReleaseForm((p) => ({ ...p, versionTag: e.target.value }))} placeholder="v1.0.0" className="rounded-lg border border-slate-200 px-3 py-2 font-mono font-bold" />
              <select value={releaseForm.environment} onChange={(e) => setReleaseForm((p) => ({ ...p, environment: e.target.value }))} className="rounded-lg border border-slate-200 px-2 py-2 font-semibold">
                <option value="PRODUCTION">Production</option>
                <option value="STAGING">Staging</option>
                <option value="FIELD_DEPLOYMENT">Field Deployment</option>
              </select>
            </div>
            <input required value={releaseForm.title} onChange={(e) => setReleaseForm((p) => ({ ...p, title: e.target.value }))} placeholder="Release Title (e.g. Q4 Biometric Launch)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            <input type="date" value={releaseForm.plannedDate} onChange={(e) => setReleaseForm((p) => ({ ...p, plannedDate: e.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            <textarea rows={2} value={releaseForm.releaseNotes} onChange={(e) => setReleaseForm((p) => ({ ...p, releaseNotes: e.target.value }))} placeholder="Release notes & scope..." className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowReleaseModal(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold">Cancel</button>
              <button type="submit" disabled={saving} className="rounded-lg bg-orange-600 px-4 py-1.5 font-bold text-white">{saving ? 'Creating...' : 'Create Release'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
