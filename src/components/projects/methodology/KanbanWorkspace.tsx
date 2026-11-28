'use client';

import React from 'react';
import { Kanban } from 'lucide-react';
import { DeepMethodologyProps } from './types';
import JiraBoardEngine, { BulkWorkTable } from './JiraBoardEngine';
import MethodologyReports from './MethodologyReports';

export default function KanbanWorkspace(props: DeepMethodologyProps) {
  const { project, workItems, columns, swimlane, milestones, cardPrefs, staffOptions, sprints, subView, projFinance, onSelectWorkItem, onPatchWorkItem, onQuickCreateInline, onBulkUpdate } = props;

  const activeWip = workItems.filter((w) => !['BACKLOG', 'DONE'].includes(w.status)).length;
  const blocked = workItems.filter((w) => w.status === 'BLOCKED' || w.isBlocked).length;
  const done = workItems.filter((w) => w.status === 'DONE').length;
  const totalMaxWip = columns.reduce((s, c) => s + Number(c.maxWip || 0), 0);
  const wipUtil = totalMaxWip > 0 ? Math.min(100, Math.round((activeWip / totalMaxWip) * 100)) : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
            <Kanban className="h-3 w-3" /> KANBAN CONTINUOUS FLOW
          </span>
          <span className="text-xs text-slate-600">
            Active WIP: <strong className="text-slate-900">{activeWip}</strong> · WIP Load:{' '}
            <strong className={wipUtil >= 90 ? 'text-red-600' : 'text-blue-700'}>{wipUtil}%</strong> · Blocked:{' '}
            <strong className={blocked > 0 ? 'text-red-600' : 'text-slate-900'}>{blocked}</strong> · Done:{' '}
            <strong className="text-emerald-700">{done}</strong>
          </span>
        </div>
        <span className="text-[11px] text-slate-400">Tip: Use Columns in toolbar to customize stages &amp; Min/Max WIP limits</span>
      </div>

      {subView === 'primary' && (
        <JiraBoardEngine
          items={workItems}
          columns={columns}
          swimlane={swimlane}
          milestones={milestones}
          cardPrefs={cardPrefs}
          onSelectWorkItem={onSelectWorkItem}
          onPatchWorkItem={onPatchWorkItem}
          onQuickCreateInline={onQuickCreateInline}
        />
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
          methodology="KANBAN"
          project={project}
          workItems={workItems}
          sprints={sprints}
          milestones={milestones}
          columns={columns}
          projFinance={projFinance}
        />
      )}
    </div>
  );
}
