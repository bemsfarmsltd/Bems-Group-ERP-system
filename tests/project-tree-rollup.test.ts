import { describe, expect, it } from 'vitest';
import {
  buildProjectTaskTree,
  collectProjectSubtree,
  collectProjectSubtreeIds,
  formatTreeLaneLabel,
  getProjectRollupStats,
  isCompletedWorkItemStatus,
} from '@/lib/projects/project-tree';
import { groupItemsBySwimlane } from '@/components/projects/methodology/types';

// Mirrors the real 4-level BEMS Farms System hierarchy in production
const sampleProjects = [
  { id: 'p-formal', projectCode: 'BEMS-PM-001', title: 'Formal Sector', parentProjectId: null, methodology: 'SCRUM' },
  { id: 'p-farms', projectCode: 'BEMS-PM-002', title: 'Bems Farms System', parentProjectId: null, methodology: 'SCRUM' },
  { id: 'p-cust', projectCode: 'BEMS-PM-002.1', title: 'Bems Farms Customer app', parentProjectId: 'p-farms', methodology: 'AGILE' },
  { id: 'p-driver', projectCode: 'BEMS-PM-002.2', title: 'Driver App', parentProjectId: 'p-farms', methodology: 'AGILE' },
  { id: 'p-driver-mob', projectCode: 'BEMS-PM-002.2.1', title: 'Driver App (Mobile)', parentProjectId: 'p-driver', methodology: 'AGILE' },
  { id: 'p-driver-be', projectCode: 'BEMS-PM-002.2.2', title: 'Driver App (Backend)', parentProjectId: 'p-driver', methodology: 'SCRUM' },
  { id: 'p-driver-auth', projectCode: 'BEMS-PM-002.2.2.1', title: 'Driver Backend Authentication', parentProjectId: 'p-driver-be', methodology: 'AGILE' },
];

const makeTasks = (projectId: string, count: number, doneCount = 0) =>
  Array.from({ length: count }, (_, idx) => ({
    id: `${projectId}-t${idx + 1}`,
    projectId,
    itemKey: `${projectId.toUpperCase()}-${idx + 1}`,
    title: `Task ${idx + 1} for ${projectId}`,
    status: idx < doneCount ? 'DONE' : 'TODO',
  }));

const sampleWorkItems = [
  ...makeTasks('p-formal', 3, 1),
  ...makeTasks('p-farms', 3, 1),
  ...makeTasks('p-cust', 3, 2),
  ...makeTasks('p-driver', 3, 0),
  ...makeTasks('p-driver-mob', 3, 3),
  ...makeTasks('p-driver-be', 3, 1),
  ...makeTasks('p-driver-auth', 3, 2),
];

describe('Project Tree & Recursive Subtree Rollup', () => {
  it('collects main project + all nested sub-projects in deterministic DFS tree order', () => {
    const entries = collectProjectSubtree('p-farms', sampleProjects);
    expect(entries.map((e) => [e.project.projectCode, e.depth])).toEqual([
      ['BEMS-PM-002', 0],
      ['BEMS-PM-002.1', 1],
      ['BEMS-PM-002.2', 1],
      ['BEMS-PM-002.2.1', 2],
      ['BEMS-PM-002.2.2', 2],
      ['BEMS-PM-002.2.2.1', 3],
    ]);
  });

  it('collects only the sub-project and its own nested descendants when opening a sub-project', () => {
    const driverIds = collectProjectSubtreeIds('p-driver', sampleProjects);
    expect(driverIds).toEqual(['p-driver', 'p-driver-mob', 'p-driver-be', 'p-driver-auth']);

    const backendIds = collectProjectSubtreeIds('p-driver-be', sampleProjects);
    expect(backendIds).toEqual(['p-driver-be', 'p-driver-auth']);

    const leafIds = collectProjectSubtreeIds('p-driver-auth', sampleProjects);
    expect(leafIds).toEqual(['p-driver-auth']);
  });

  it('computes rolled-up task counts and completion percentages across all depths', () => {
    const farmsStats = getProjectRollupStats('p-farms', sampleProjects, sampleWorkItems);
    expect(farmsStats).toEqual({
      directTaskCount: 3,
      directDoneCount: 1,
      subTaskCount: 15,
      totalTaskCount: 18,
      totalDoneCount: 9,
      progressPct: 50,
      directSubCount: 2,
      totalDescendantCount: 5,
    });

    const driverStats = getProjectRollupStats('p-driver', sampleProjects, sampleWorkItems);
    expect(driverStats).toEqual({
      directTaskCount: 3,
      directDoneCount: 0,
      subTaskCount: 9,
      totalTaskCount: 12,
      totalDoneCount: 6,
      progressPct: 50,
      directSubCount: 2,
      totalDescendantCount: 3,
    });

    const backendStats = getProjectRollupStats('p-driver-be', sampleProjects, sampleWorkItems);
    expect(backendStats).toEqual({
      directTaskCount: 3,
      directDoneCount: 1,
      subTaskCount: 3,
      totalTaskCount: 6,
      totalDoneCount: 3,
      progressPct: 50,
      directSubCount: 1,
      totalDescendantCount: 1,
    });
  });

  it('builds a recursive task tree keeping direct tasks strictly separated per project', () => {
    const tree = buildProjectTaskTree('p-driver', sampleProjects, sampleWorkItems);
    expect(tree).not.toBeNull();
    expect(tree!.directTasks.every((t) => t.projectId === 'p-driver')).toBe(true);
    expect(tree!.children.map((c) => c.project.id)).toEqual(['p-driver-mob', 'p-driver-be']);
    expect(tree!.children[1].children.map((c) => c.project.id)).toEqual(['p-driver-auth']);
    expect(tree!.totalTaskCount).toBe(12);
    expect(tree!.children[1].totalTaskCount).toBe(6);
  });

  it('groups board items into ordered Sub-Project swimlanes without mixing tasks across projects', () => {
    const farmsSubtree = collectProjectSubtree('p-farms', sampleProjects);
    const farmsIds = new Set(farmsSubtree.map((e) => e.project.id));
    const farmsItems = sampleWorkItems.filter((w) => farmsIds.has(w.projectId));

    const lanes = groupItemsBySwimlane(farmsItems, 'PROJECT', [], farmsSubtree);
    expect(lanes.length).toBe(6);
    expect(lanes.map((l) => l.projectId)).toEqual([
      'p-farms',
      'p-cust',
      'p-driver',
      'p-driver-mob',
      'p-driver-be',
      'p-driver-auth',
    ]);
    expect(lanes[0].badge).toBe('MAIN');
    expect(lanes[0].label).toBe(formatTreeLaneLabel(farmsSubtree[0]));
    expect(lanes[5].badge).toBe('L4');
    // Every lane contains ONLY tasks belonging to that exact project/sub-project
    for (const lane of lanes) {
      expect(lane.items.length).toBe(3);
      expect(lane.items.every((item) => item.projectId === lane.projectId)).toBe(true);
    }
  });

  it('protects against circular parentProjectId references without infinite recursion', () => {
    const cyclic = [
      { id: 'a', projectCode: 'A', title: 'Alpha', parentProjectId: 'b' },
      { id: 'b', projectCode: 'B', title: 'Beta', parentProjectId: 'a' },
    ];
    const entries = collectProjectSubtree('a', cyclic);
    expect(entries.map((e) => e.project.id)).toEqual(['a', 'b']);

    const tree = buildProjectTaskTree('a', cyclic, makeTasks('a', 2, 1));
    expect(tree?.totalTaskCount).toBe(2);
  });

  it('recognizes completed work item statuses consistently', () => {
    expect(isCompletedWorkItemStatus('DONE')).toBe(true);
    expect(isCompletedWorkItemStatus('ACCEPTED')).toBe(true);
    expect(isCompletedWorkItemStatus('COMPLETED')).toBe(true);
    expect(isCompletedWorkItemStatus('IN_PROGRESS')).toBe(false);
    expect(isCompletedWorkItemStatus(null)).toBe(false);
  });
});
