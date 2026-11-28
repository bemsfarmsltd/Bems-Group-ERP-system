'use client';

import React, { useMemo, useState } from 'react';
import { Flag, ShieldCheck, Flame, Kanban, Layers } from 'lucide-react';
import { DeepMethodologyProps, MILESTONE_STATUS_STYLE, fmtDate } from './types';
import ScrumWorkspace from './ScrumWorkspace';
import KanbanWorkspace from './KanbanWorkspace';
import WaterfallWorkspace from './WaterfallWorkspace';
import MethodologyReports from './MethodologyReports';

export default function HybridWorkspace(props: DeepMethodologyProps) {
  const [execTrack, setExecTrack] = useState<'GATE_MATRIX' | 'SCRUM' | 'KANBAN' | 'WBS'>('GATE_MATRIX');
  const [selectedGateFilter, setSelectedGateFilter] = useState<string>('');

  const projMilestones = useMemo(
    () => props.milestones.filter((m) => m.projectId === props.project.id),
    [props.milestones, props.project.id]
  );

  const gateFilteredItems = useMemo(() => {
    if (!selectedGateFilter) return props.workItems;
    return props.workItems.filter((w) => w.milestoneId === selectedGateFilter);
  }, [props.workItems, selectedGateFilter]);

  if (props.subView === 'tertiary') {
    return (
      <MethodologyReports
        methodology="HYBRID"
        project={props.project}
        workItems={props.workItems}
        sprints={props.sprints}
        milestones={props.milestones}
        columns={props.columns}
        projFinance={props.projFinance}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Macro Executive Stage-Gate Track + Micro Agile Execution Switcher */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 border border-purple-200 px-2.5 py-0.5 text-[10px] font-extrabold text-purple-700">
              <Flag className="h-3 w-3" /> HYBRID MACRO-GATE × MICRO-AGILE OS
            </span>
            <span className="text-xs text-slate-600">
              Click any Executive Gate below to filter Agile execution cards feeding that Gate
            </span>
            {selectedGateFilter && (
              <button
                type="button"
                onClick={() => setSelectedGateFilter('')}
                className="rounded-md bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-700"
              >
                Clear Gate Filter
              </button>
            )}
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
            {(
              [
                ['GATE_MATRIX', 'Gate × Agile Matrix'],
                ['SCRUM', 'Scrum Sprints'],
                ['KANBAN', 'Lean Kanban'],
                ['WBS', 'Master Gantt & WBS'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setExecTrack(k)}
                className={`rounded-md px-2.5 py-1 transition ${
                  execTrack === k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Macro Phase-Gate Cards */}
        {projMilestones.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {projMilestones.map((m, idx) => {
              const linked = props.workItems.filter((w) => w.milestoneId === m.id);
              const done = linked.filter((w) => w.status === 'DONE').length;
              const pct = linked.length > 0 ? Math.round((done / linked.length) * 100) : m.status === 'COMPLETED' ? 100 : 0;
              const active = selectedGateFilter === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedGateFilter(active ? '' : m.id)}
                  className={`text-left rounded-xl border p-3 transition space-y-1.5 ${
                    active ? 'border-purple-400 bg-purple-50/50' : 'border-slate-200 bg-slate-50/70 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-black text-purple-700">
                      ◆ GATE {idx + 1} · {m.weightPercent}%
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${MILESTONE_STATUS_STYLE[m.status] || MILESTONE_STATUS_STYLE.NOT_STARTED}`}>
                      {m.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-xs font-black text-slate-900 truncate">{m.title}</div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>Due {fmtDate(m.dueDate)}</span>
                    <span className="font-bold text-slate-800">{done}/{linked.length} tickets ({pct}%)</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div className="h-full bg-purple-600" style={{ width: `${pct}%` }} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Default Hybrid View: Dual-Track Gate × Sprint/Agile Traceability Matrix */}
      {execTrack === 'GATE_MATRIX' && (
        <div className="space-y-3">
          {[...projMilestones, { id: '__UNLINKED__', title: 'Unlinked Agile Backlog (Not yet bound to an Executive Gate)', weightPercent: 0 }].map((gate, gIdx) => {
            const gItems = gateFilteredItems.filter((w) =>
              gate.id === '__UNLINKED__' ? !w.milestoneId : w.milestoneId === gate.id
            );
            if (gItems.length === 0 && gate.id === '__UNLINKED__') return null;
            return (
              <div key={gate.id} className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-purple-600" />
                    <span className="font-black text-slate-900">
                      {gate.id === '__UNLINKED__' ? gate.title : `Executive Gate ${gIdx + 1}: ${gate.title}`}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-500">{gItems.length} Agile work items</span>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {gItems.length === 0 ? (
                    <div className="px-4 py-5 text-center text-slate-400">
                      No Agile stories linked to this Gate yet. Assign a Phase/Milestone on any card.
                    </div>
                  ) : (
                    gItems.map((item) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50">
                        <div onClick={() => props.onSelectWorkItem(item)} className="flex items-center gap-2 min-w-0 cursor-pointer">
                          <span className="font-mono font-bold text-orange-700">{item.itemKey}</span>
                          <span className="font-semibold text-slate-900 truncate">{item.title}</span>
                          {item.sprint?.name && (
                            <span className="rounded bg-orange-50 border border-orange-200 px-1.5 py-0.2 text-[10px] font-bold text-orange-700">
                              <Flame className="h-2.5 w-2.5 inline mr-0.5" />
                              {item.sprint.name}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={item.milestoneId || ''}
                            onChange={(e) => void props.onPatchWorkItem(item.id, { milestoneId: e.target.value || null })}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                          >
                            <option value="">No Gate</option>
                            {projMilestones.map((m, idx) => (
                              <option key={m.id} value={m.id}>Gate {idx + 1}: {m.title}</option>
                            ))}
                          </select>
                          <select
                            value={item.status}
                            onChange={(e) => void props.onPatchWorkItem(item.id, { status: e.target.value })}
                            className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-800"
                          >
                            {props.columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                          </select>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {execTrack === 'SCRUM' && <ScrumWorkspace {...props} workItems={gateFilteredItems} />}
      {execTrack === 'KANBAN' && <KanbanWorkspace {...props} workItems={gateFilteredItems} />}
      {execTrack === 'WBS' && <WaterfallWorkspace {...props} workItems={gateFilteredItems} />}
    </div>
  );
}
