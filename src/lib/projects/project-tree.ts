export interface MinimalProjectNode {
  id: string;
  projectCode?: string | null;
  title?: string | null;
  parentProjectId?: string | null;
  status?: string | null;
  methodology?: string | null;
  progressPercent?: number | null;
  [key: string]: any;
}

export interface MinimalWorkItemNode {
  id: string;
  projectId?: string | null;
  status?: string | null;
  [key: string]: any;
}

export interface OrderedSubtreeEntry<P extends MinimalProjectNode = MinimalProjectNode> {
  project: P;
  depth: number;
}

export interface ProjectTaskTreeNode<
  P extends MinimalProjectNode = MinimalProjectNode,
  W extends MinimalWorkItemNode = MinimalWorkItemNode,
> {
  project: P;
  depth: number;
  directTasks: W[];
  directDoneCount: number;
  totalTaskCount: number;
  totalDoneCount: number;
  progressPct: number;
  descendantProjectCount: number;
  children: ProjectTaskTreeNode<P, W>[];
}

export interface ProjectRollupStats {
  directTaskCount: number;
  directDoneCount: number;
  subTaskCount: number;
  totalTaskCount: number;
  totalDoneCount: number;
  progressPct: number;
  directSubCount: number;
  totalDescendantCount: number;
}

export function isCompletedWorkItemStatus(status: string | null | undefined): boolean {
  const s = String(status || '').toUpperCase();
  return s === 'DONE' || s === 'ACCEPTED' || s === 'COMPLETED';
}

function buildChildrenIndex<P extends MinimalProjectNode>(allProjects: P[]): Map<string, P[]> {
  const map = new Map<string, P[]>();
  for (const p of allProjects) {
    if (!p?.id) continue;
    const key = p.parentProjectId || '__ROOT__';
    const list = map.get(key);
    if (list) list.push(p);
    else map.set(key, [p]);
  }
  for (const list of map.values()) {
    list.sort((a, b) => {
      const codeA = String(a.projectCode || '');
      const codeB = String(b.projectCode || '');
      if (codeA && codeB && codeA !== codeB) {
        return codeA.localeCompare(codeB, undefined, { numeric: true });
      }
      return String(a.title || '').localeCompare(String(b.title || ''));
    });
  }
  return map;
}

/**
 * Returns the opened project followed by all nested descendant sub-projects in
 * deterministic depth-first tree order (cycle-safe, max 100 levels).
 */
export function collectProjectSubtree<P extends MinimalProjectNode>(
  rootProjectId: string,
  allProjects: P[]
): OrderedSubtreeEntry<P>[] {
  const byId = new Map<string, P>();
  for (const p of allProjects) {
    if (p?.id) byId.set(p.id, p);
  }
  const root = byId.get(rootProjectId);
  if (!root) return [];

  const childrenMap = buildChildrenIndex(allProjects);
  const visited = new Set<string>();
  const ordered: OrderedSubtreeEntry<P>[] = [];

  const visit = (node: P, depth: number) => {
    if (depth > 100 || visited.has(node.id)) return;
    visited.add(node.id);
    ordered.push({ project: node, depth });
    const kids = childrenMap.get(node.id) || [];
    for (const kid of kids) {
      visit(kid, depth + 1);
    }
  };

  visit(root, 0);
  return ordered;
}

export function collectProjectSubtreeIds<P extends MinimalProjectNode>(
  rootProjectId: string,
  allProjects: P[]
): string[] {
  const entries = collectProjectSubtree(rootProjectId, allProjects);
  if (entries.length === 0) return rootProjectId ? [rootProjectId] : [];
  return entries.map((e) => e.project.id);
}

/**
 * Builds a recursive Project -> Sub-Project -> Tasks tree rooted at `rootProjectId`,
 * with rolled-up task counts and completion percentages at every level.
 */
export function buildProjectTaskTree<
  P extends MinimalProjectNode,
  W extends MinimalWorkItemNode,
>(
  rootProjectId: string,
  allProjects: P[],
  allWorkItems: W[]
): ProjectTaskTreeNode<P, W> | null {
  const byId = new Map<string, P>();
  for (const p of allProjects) {
    if (p?.id) byId.set(p.id, p);
  }
  const root = byId.get(rootProjectId);
  if (!root) return null;

  const childrenMap = buildChildrenIndex(allProjects);
  const tasksByProject = new Map<string, W[]>();
  for (const w of allWorkItems) {
    if (!w?.projectId) continue;
    const list = tasksByProject.get(w.projectId);
    if (list) list.push(w);
    else tasksByProject.set(w.projectId, [w]);
  }

  const visited = new Set<string>();

  const build = (node: P, depth: number): ProjectTaskTreeNode<P, W> => {
    visited.add(node.id);
    const directTasks = tasksByProject.get(node.id) || [];
    const directDoneCount = directTasks.filter((t) => isCompletedWorkItemStatus(t.status)).length;

    const childNodes: ProjectTaskTreeNode<P, W>[] = [];
    if (depth < 100) {
      const kids = childrenMap.get(node.id) || [];
      for (const kid of kids) {
        if (!visited.has(kid.id)) {
          childNodes.push(build(kid, depth + 1));
        }
      }
    }

    const totalTaskCount =
      directTasks.length + childNodes.reduce((sum, c) => sum + c.totalTaskCount, 0);
    const totalDoneCount =
      directDoneCount + childNodes.reduce((sum, c) => sum + c.totalDoneCount, 0);
    const descendantProjectCount =
      childNodes.length + childNodes.reduce((sum, c) => sum + c.descendantProjectCount, 0);
    const progressPct =
      totalTaskCount > 0
        ? Math.round((totalDoneCount / totalTaskCount) * 100)
        : Number(node.progressPercent || 0);

    return {
      project: node,
      depth,
      directTasks,
      directDoneCount,
      totalTaskCount,
      totalDoneCount,
      progressPct,
      descendantProjectCount,
      children: childNodes,
    };
  };

  return build(root, 0);
}

export function getProjectRollupStats<
  P extends MinimalProjectNode,
  W extends MinimalWorkItemNode,
>(rootProjectId: string, allProjects: P[], allWorkItems: W[]): ProjectRollupStats {
  const tree = buildProjectTaskTree(rootProjectId, allProjects, allWorkItems);
  if (!tree) {
    const direct = allWorkItems.filter((w) => w.projectId === rootProjectId);
    const done = direct.filter((w) => isCompletedWorkItemStatus(w.status)).length;
    return {
      directTaskCount: direct.length,
      directDoneCount: done,
      subTaskCount: 0,
      totalTaskCount: direct.length,
      totalDoneCount: done,
      progressPct: direct.length > 0 ? Math.round((done / direct.length) * 100) : 0,
      directSubCount: 0,
      totalDescendantCount: 0,
    };
  }
  return {
    directTaskCount: tree.directTasks.length,
    directDoneCount: tree.directDoneCount,
    subTaskCount: tree.totalTaskCount - tree.directTasks.length,
    totalTaskCount: tree.totalTaskCount,
    totalDoneCount: tree.totalDoneCount,
    progressPct: tree.progressPct,
    directSubCount: tree.children.length,
    totalDescendantCount: tree.descendantProjectCount,
  };
}

export function formatTreeLaneLabel(entry: OrderedSubtreeEntry): string {
  const code = entry.project.projectCode ? `${entry.project.projectCode} · ` : '';
  const title = entry.project.title || 'Project';
  if (entry.depth === 0) {
    return `${code}${title} (Main / Direct)`;
  }
  const indent = '↳ '.repeat(Math.min(entry.depth, 4));
  return `${indent}${code}${title}`;
}
