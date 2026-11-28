'use client';

import React, { useMemo, useState } from 'react';
import { Flag } from 'lucide-react';
import { DeepMethodologyProps, MILESTONE_STATUS_STYLE } from './types';
import ScrumWorkspace from './ScrumWorkspace';
import KanbanWorkspace from './KanbanWorkspace';
import WaterfallWorkspace from './WaterfallWorkspace';
import MethodologyReports from './MethodologyReports';

export default function HybridWorkspace(props: DeepMethodologyProps) {
  const [execTrack, setExecTrack] = useState<'KANBAN' | 'SCRUM' | 'WBS'>('KANBAN');
  const projMilestones = useMemo(
    () => props.milestones.filter((m) => m.projectId === props.project.id),
    [props.milestones, props.project.id]
  );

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
      {/* Executive Stage-Gate Summary + Switchable Execution Track */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 border border-purple-200 px-2.5 py-0.5 text-[11px] font-bold text-purple-700">
              <Flag className="h-3 w-3" /> HYBRID DUAL-TRACK PMO
            </span>
            <span className="text-xs text-slate-600">
              Executive Waterfall Gates ({projMilestones.length}) synchronized with Agile delivery
            </span>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
            {(
              [
                ['KANBAN', 'Kanban Flow'],
                ['SCRUM', 'Scrum Sprints'],
                ['WBS', 'Gantt & WBS'],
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

        {projMilestones.length > 0 && execTrack !== 'WBS' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {projMilestones.map((m, idx) => (
              <div key={m.id} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-slate-400">GATE {idx + 1} · {m.weightPercent}%</div>
                  <div className="font-bold text-slate-900 truncate">{m.title}</div>
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${MILESTONE_STATUS_STYLE[m.status] || MILESTONE_STATUS_STYLE.NOT_STARTED}`}>
                  {m.status.replace(/_/g, ' ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {execTrack === 'KANBAN' && <KanbanWorkspace {...props} />}
      {execTrack === 'SCRUM' && <ScrumWorkspace {...props} />}
      {execTrack === 'WBS' && <WaterfallWorkspace {...props} />}
    </div>
  );
}
