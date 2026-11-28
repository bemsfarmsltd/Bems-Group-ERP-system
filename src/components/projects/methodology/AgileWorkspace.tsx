'use client';

import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Rocket,
  Plus,
  Compass,
  Map,
  Layers,
  ArrowRight,
  X,
} from 'lucide-react';
import { DeepMethodologyProps, ISSUE_TYPE_STYLE, fmtDate } from './types';
import { BulkWorkTable } from './JiraBoardEngine';
import MethodologyReports from './MethodologyReports';
import { IssueStatusIcon, PriorityBars, AssigneeAvatarChip } from '../pmUiPrimitives';

export default function AgileWorkspace(props: DeepMethodologyProps) {
  const {
    project,
    workItems,
    releases,
    columns,
    milestones,
    staffOptions,
    sprints,
    subView,
    projFinance,
    onSelectWorkItem,
    onPatchWorkItem,
    onQuickCreateInline,
    onBulkUpdate,
    onRefresh,
  } = props;

  const [agileMode, setAgileMode] = useState<'story_map' | 'now_next_later'>('story_map');
  const [newEpicTitle, setNewEpicTitle] = useState('');
  const [storyDrafts, setStoryDrafts] = useState<Record<string, string>>({});
  const [showReleaseModal, setShowReleaseModal] = useState(false);
  const [releaseForm, setReleaseForm] = useState({
    versionTag: `v1.${releases.filter((r) => !r.projectId || r.projectId === project.id).length}.0`,
    title: '',
    environment: 'PRODUCTION',
    plannedDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    releaseNotes: '',
  });
  const [saving, setSaving] = useState(false);

  const projReleases = useMemo(
    () => releases.filter((r) => !r.projectId || r.projectId === project.id),
    [releases, project.id]
  );

  // Backbone Epics / User Journeys across top of Story Map
  const epics = useMemo(
    () => workItems.filter((w) => ['EPIC', 'FEATURE'].includes(String(w.itemType || '').toUpperCase())),
    [workItems]
  );
  const nonEpics = useMemo(
    () => workItems.filter((w) => !['EPIC', 'FEATURE'].includes(String(w.itemType || '').toUpperCase())),
    [workItems]
  );

  // Release / Horizon slices for User Story Mapping
  const releaseSlices = useMemo(() => {
    return [
      {
        key: 'NOW',
        label: projReleases[0] ? `${projReleases[0].versionTag} · ${projReleases[0].title} (NOW / MVP)` : 'Release 1.0 · MVP / Now (Active Execution)',
        badge: 'NOW · MVP',
        accent: 'border-orange-300 bg-orange-50/40 text-orange-800',
        match: (w: any) => ['IN_PROGRESS', 'IN_REVIEW', 'QA_TESTING', 'DONE'].includes(w.status) || w.priority === 'URGENT',
        targetStatus: 'IN_PROGRESS',
      },
      {
        key: 'NEXT',
        label: projReleases[1] ? `${projReleases[1].versionTag} · ${projReleases[1].title} (NEXT)` : 'Release 1.1 · Next Iteration (Validated Scope)',
        badge: 'NEXT',
        accent: 'border-indigo-200 bg-indigo-50/40 text-indigo-800',
        match: (w: any) => w.status === 'TODO' && w.priority !== 'URGENT',
        targetStatus: 'TODO',
      },
      {
        key: 'LATER',
        label: 'Discovery & Future Horizon (LATER / Icebox)',
        badge: 'LATER',
        accent: 'border-slate-200 bg-slate-50 text-slate-700',
        match: (w: any) => w.status === 'BACKLOG' && w.priority !== 'URGENT',
        targetStatus: 'BACKLOG',
      },
    ];
  }, [projReleases]);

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

  return (
    <div className="space-y-4">
      {/* Agile Product Discovery & Story Mapping Command Bar */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-indigo-700">
            <Sparkles className="h-3 w-3" /> AGILE PRODUCT DISCOVERY &amp; STORY MAP
          </span>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setAgileMode('story_map')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                agileMode === 'story_map' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Map className="h-3 w-3" /> User Story Map (Epics × Releases)
            </button>
            <button
              type="button"
              onClick={() => setAgileMode('now_next_later')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                agileMode === 'now_next_later' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Compass className="h-3 w-3" /> Now / Next / Later Roadmap
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newEpicTitle.trim()) return;
              await onQuickCreateInline({ title: newEpicTitle.trim(), itemType: 'EPIC', status: 'IN_PROGRESS' });
              setNewEpicTitle('');
            }}
            className="flex items-center gap-1"
          >
            <input
              value={newEpicTitle}
              onChange={(e) => setNewEpicTitle(e.target.value)}
              placeholder="+ Add User Journey / Epic..."
              className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs focus:bg-white outline-none"
            />
            {newEpicTitle.trim() && (
              <button type="submit" className="h-7 rounded-lg bg-indigo-600 px-2.5 text-[11px] font-bold text-white">
                Add Epic
              </button>
            )}
          </form>
          <button
            type="button"
            onClick={() => setShowReleaseModal(true)}
            className="inline-flex items-center gap-1 h-7 rounded-lg bg-slate-900 px-2.5 text-[11px] font-bold text-white hover:bg-slate-800"
          >
            <Rocket className="h-3 w-3" /> + Release
          </button>
        </div>
      </div>

      {/* Sub-View 1: User Story Map OR Now/Next/Later Product Roadmap */}
      {subView === 'primary' &&
        (agileMode === 'story_map' ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
            {/* Backbone Row: Epics / User Journeys */}
            <div className="min-w-[860px]">
              <div className="grid grid-cols-12 border-b-2 border-indigo-200 bg-indigo-50/40">
                <div className="col-span-2 p-3 border-r border-indigo-100 flex flex-col justify-center">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">
                    Backbone
                  </span>
                  <span className="text-xs font-black text-slate-900">User Journeys &amp; Epics</span>
                </div>
                <div
                  className="col-span-10 grid gap-3 p-3"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, epics.length + 1)}, minmax(210px, 1fr))`,
                  }}
                >
                  {epics.map((ep) => {
                    const children = nonEpics.filter((w) => w.parentId === ep.id);
                    const done = children.filter((w) => w.status === 'DONE').length;
                    return (
                      <div
                        key={ep.id}
                        onClick={() => onSelectWorkItem(ep)}
                        className="cursor-pointer rounded-xl border border-purple-200 bg-white p-3 shadow-2xs hover:border-purple-400"
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span className="font-mono text-purple-700">{ep.itemKey}</span>
                          <span className="rounded bg-purple-50 px-1.5 py-0.5 text-purple-700">
                            {done}/{children.length} done
                          </span>
                        </div>
                        <div className="text-xs font-black text-slate-900 mt-1 line-clamp-1">{ep.title}</div>
                      </div>
                    );
                  })}
                  {/* Unmapped / General Journey Column */}
                  <div className="rounded-xl border border-slate-200 bg-white/80 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Core Stream</div>
                    <div className="text-xs font-black text-slate-800 mt-1">General Product Stories</div>
                  </div>
                </div>
              </div>

              {/* Horizontal Release Slices */}
              <div className="divide-y divide-slate-200">
                {releaseSlices.map((slice) => (
                  <div key={slice.key} className="grid grid-cols-12">
                    {/* Left Release Slice Header */}
                    <div className="col-span-2 p-3.5 border-r border-slate-200 bg-slate-50/70 flex flex-col justify-between">
                      <div>
                        <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${slice.accent}`}>
                          {slice.badge}
                        </span>
                        <div className="text-xs font-black text-slate-900 mt-1.5 leading-snug">{slice.label}</div>
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 mt-3">
                        {nonEpics.filter(slice.match).length} stories in slice
                      </div>
                    </div>

                    {/* Story Cards under each Epic in this Release Slice */}
                    <div
                      className="col-span-10 grid gap-3 p-3 bg-white"
                      style={{
                        gridTemplateColumns: `repeat(${Math.max(1, epics.length + 1)}, minmax(210px, 1fr))`,
                      }}
                    >
                      {[...epics, { id: '__UNMAPPED__', title: 'General' }].map((ep) => {
                        const cellStories = nonEpics.filter(
                          (w) =>
                            slice.match(w) &&
                            (ep.id === '__UNMAPPED__'
                              ? !w.parentId || !epics.some((e) => e.id === w.parentId)
                              : w.parentId === ep.id)
                        );
                        const draftKey = `${slice.key}::${ep.id}`;
                        return (
                          <div
                            key={ep.id}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                              e.preventDefault();
                              const itemId = e.dataTransfer.getData('text/plain');
                              if (itemId) {
                                void onPatchWorkItem(itemId, {
                                  status: slice.targetStatus,
                                  parentId: ep.id === '__UNMAPPED__' ? null : ep.id,
                                });
                              }
                            }}
                            className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-2.5 flex flex-col justify-between gap-2 min-h-[150px]"
                          >
                            <div className="space-y-2">
                              {cellStories.map((st) => (
                                <div
                                  key={st.id}
                                  draggable
                                  onDragStart={(e) => e.dataTransfer.setData('text/plain', st.id)}
                                  onClick={() => onSelectWorkItem(st)}
                                  className="cursor-pointer rounded-lg border border-slate-200 bg-white p-2.5 shadow-2xs hover:border-orange-300 transition space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-mono text-[10px] font-bold text-orange-700">{st.itemKey}</span>
                                    <span className={`rounded border px-1 py-0.2 text-[8.5px] font-bold uppercase ${ISSUE_TYPE_STYLE[st.itemType] || ISSUE_TYPE_STYLE.STORY}`}>
                                      {st.itemType}
                                    </span>
                                  </div>
                                  <div className="text-xs font-semibold text-slate-900 line-clamp-2">{st.title}</div>
                                  <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[10px]">
                                    <div className="flex items-center gap-1">
                                      <IssueStatusIcon status={st.status} size={12} />
                                      <span className="font-semibold text-slate-600">{st.status.replace(/_/g, ' ')}</span>
                                    </div>
                                    <span className="font-bold text-slate-700">{st.storyPoints || 3}p</span>
                                  </div>
                                </div>
                              ))}
                            </div>

                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                const t = (storyDrafts[draftKey] || '').trim();
                                if (!t) return;
                                await onQuickCreateInline({
                                  title: t,
                                  itemType: 'STORY',
                                  status: slice.targetStatus,
                                  ...(ep.id !== '__UNMAPPED__' ? { parentId: ep.id } : {}),
                                });
                                setStoryDrafts((p) => ({ ...p, [draftKey]: '' }));
                              }}
                            >
                              <input
                                value={storyDrafts[draftKey] || ''}
                                onChange={(e) => setStoryDrafts((p) => ({ ...p, [draftKey]: e.target.value }))}
                                placeholder="+ Story..."
                                className="w-full rounded-md border border-transparent hover:border-slate-200 focus:border-orange-300 bg-white/80 px-2 py-1 text-[11px] outline-none"
                              />
                            </form>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Now / Next / Later Product Horizon Roadmap */
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {releaseSlices.map((horizon) => {
              const hItems = workItems.filter(horizon.match);
              const totalPts = hItems.reduce((s, w) => s + Number(w.storyPoints || 3), 0);
              return (
                <div
                  key={horizon.key}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData('text/plain');
                    if (id) void onPatchWorkItem(id, { status: horizon.targetStatus });
                  }}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between space-y-3"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className={`rounded-md border px-2.5 py-0.5 text-[10px] font-extrabold ${horizon.accent}`}>
                        {horizon.badge}
                      </span>
                      <span className="text-xs font-bold text-slate-500">
                        {hItems.length} items · {totalPts} pts
                      </span>
                    </div>
                    <h4 className="text-sm font-black text-slate-900 mt-2">{horizon.label}</h4>

                    <div className="mt-3 space-y-2.5">
                      {hItems.map((item) => (
                        <div
                          key={item.id}
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData('text/plain', item.id)}
                          onClick={() => onSelectWorkItem(item)}
                          className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-orange-300 p-3 transition space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] font-bold text-orange-700">{item.itemKey}</span>
                            <PriorityBars priority={item.priority} />
                          </div>
                          <div className="text-xs font-bold text-slate-900">{item.title}</div>
                          <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-200/60">
                            <span>{item.assignee?.legalName || 'Unassigned'}</span>
                            <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 font-bold text-slate-700">
                              {item.storyPoints || 3} pts · {item.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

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
              <h4 className="text-sm font-black text-slate-900">Create Release Horizon</h4>
              <button type="button" onClick={() => setShowReleaseModal(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input required value={releaseForm.versionTag} onChange={(e) => setReleaseForm((p) => ({ ...p, versionTag: e.target.value }))} placeholder="v1.0.0" className="rounded-lg border border-slate-200 px-3 py-2 font-mono font-bold" />
              <select value={releaseForm.environment} onChange={(e) => setReleaseForm((p) => ({ ...p, environment: e.target.value }))} className="rounded-lg border border-slate-200 px-2 py-2 font-semibold">
                <option value="PRODUCTION">Production</option>
                <option value="STAGING">Staging</option>
              </select>
            </div>
            <input required value={releaseForm.title} onChange={(e) => setReleaseForm((p) => ({ ...p, title: e.target.value }))} placeholder="Release Title (e.g. MVP Pilot)" className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            <input type="date" value={releaseForm.plannedDate} onChange={(e) => setReleaseForm((p) => ({ ...p, plannedDate: e.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2" />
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
