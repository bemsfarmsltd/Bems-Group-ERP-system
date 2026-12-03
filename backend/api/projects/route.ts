import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  resolveProjectContext,
  logProjectAudit,
  serializeBigInt,
  PROJECT_TEMPLATES,
  DEFAULT_WORKFLOWS,
} from '@/lib/projectRouteHelper';
import { decryptCredentialSecret, encryptCredentialSecret } from '@/lib/credentialVault';
import { getDistributedCache, setDistributedCache, invalidateDistributedCache } from '@/lib/server-cache';
import {
  canActorDeleteProject,
  enforceCustomAdminProjectPatch,
  enforceCustomAdminProjectPost,
} from '@/lib/projects/project-permissions';

function parseGitHubOwnerRepo(repoUrl?: string | null): { owner: string; repo: string } | null {
  if (!repoUrl) return null;
  const cleaned = String(repoUrl).trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  const m = cleaned.match(/github\.com[:/]([^/]+)\/([^/]+)/i) || cleaned.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/);
  if (!m) return null;
  return { owner: m[1], repo: m[2] };
}

async function resolveProjectGitHubToken(projectId: string): Promise<string | null> {
  const entries = await prisma.projectCredentialEntry.findMany({
    where: {
      projectId,
      OR: [{ category: 'GITHUB' }, { toolName: { contains: 'github', mode: 'insensitive' } }],
    },
    orderBy: { createdAt: 'desc' },
  });
  for (const entry of entries) {
    if (entry.encryptedSecret && entry.iv && entry.authTag) {
      try {
        const plain = decryptCredentialSecret({
          encryptedSecret: entry.encryptedSecret,
          iv: entry.iv,
          authTag: entry.authTag,
        });
        if (plain && plain !== 'no-secret-stored') return plain.trim();
      } catch {}
    }
  }
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || null;
}

async function resolveProjectProviderToken(projectId: string, category: string): Promise<{ token: string | null; entry: any | null }> {
  const entries = await prisma.projectCredentialEntry.findMany({
    where: { projectId, category },
    orderBy: { createdAt: 'desc' },
  });
  for (const entry of entries) {
    if (entry.encryptedSecret && entry.iv && entry.authTag) {
      try {
        const plain = decryptCredentialSecret({
          encryptedSecret: entry.encryptedSecret,
          iv: entry.iv,
          authTag: entry.authTag,
        });
        if (plain && plain !== 'no-secret-stored') return { token: plain.trim(), entry };
      } catch {}
    }
  }
  return { token: null, entry: entries[0] || null };
}

async function upsertEncryptedProviderCredential(params: {
  projectId: string;
  actorId: string;
  category: string;
  toolName: string;
  loginUrl: string;
  username: string;
  token: string;
  notesObj: Record<string, any>;
}) {
  const enc = encryptCredentialSecret(params.token);
  const existing = await prisma.projectCredentialEntry.findFirst({
    where: { projectId: params.projectId, category: params.category },
    orderBy: { createdAt: 'desc' },
  });
  if (existing) {
    return prisma.projectCredentialEntry.update({
      where: { id: existing.id },
      data: {
        toolName: params.toolName,
        loginUrl: params.loginUrl,
        username: params.username,
        encryptedSecret: enc.encryptedSecret,
        iv: enc.iv,
        authTag: enc.authTag,
        notes: JSON.stringify(params.notesObj),
      },
    });
  }
  return prisma.projectCredentialEntry.create({
    data: {
      projectId: params.projectId,
      employeeId: params.actorId,
      toolName: params.toolName,
      category: params.category,
      environment: 'PROD',
      loginUrl: params.loginUrl,
      username: params.username,
      encryptedSecret: enc.encryptedSecret,
      iv: enc.iv,
      authTag: enc.authTag,
      notes: JSON.stringify(params.notesObj),
    },
  });
}

async function ghFetch(path: string, token: string | null, init?: RequestInit) {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'BEMS-ERP-GitHub-Engine',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(init?.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`https://api.github.com${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

const PROJECTS_WS_TTL_MS = 15_000;

export function invalidateProjectsWorkspaceCache() {
  void invalidateDistributedCache('projects:ws:');
}

export async function GET(req: Request) {
  try {
    const ctx = await resolveProjectContext(req, true);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, isExecutive, allowedSubIds, useSubFilter } = ctx;
    const isStaffView = new URL(req.url).searchParams.get('view') === 'staff';
    const effectiveExecutive = isExecutive && !isStaffView;

    const permFingerprint =
      actor.role === 'CUSTOM_ADMIN'
        ? createHash('sha256')
            .update(JSON.stringify(actor.customAdminPermissions || {}))
            .digest('hex')
            .slice(0, 12)
        : 'FULL';

    const cacheKey = `projects:ws:${actor.id}:${effectiveExecutive ? 'EXEC' : 'STAFF'}:${permFingerprint}:${useSubFilter ? allowedSubIds.join(',') : 'ALL'}`;
    const cached = await getDistributedCache<any>(cacheKey);
    if (cached) {
      return NextResponse.json(cached, { headers: { 'X-Bems-Cache': 'HIT' } });
    }

    const orgFilter = useSubFilter ? { organizationId: { in: allowedSubIds } } : {};

    const [
      projects,
      workItems,
      milestones,
      sprints,
      portfolios,
      goals,
      risks,
      approvals,
      timeEntries,
      subsidiaries,
      departments,
      staffOptions,
      teams,
      labels,
      savedViews,
      slaRules,
      releases,
      testCases,
      automations,
      activityLogs,
      statusUpdates,
      subscriptions,
      issueTemplates,
    ] = await Promise.all([
      prisma.project.findMany({
        where: orgFilter,
        orderBy: { updatedAt: 'desc' },
        include: {
          organization: { select: { id: true, legalName: true, code: true, logoUrl: true, brandColor: true } },
          department: { select: { id: true, name: true } },
          team: { select: { id: true, key: true, name: true, color: true } },
          portfolio: { select: { id: true, name: true } },
          goal: { select: { id: true, title: true } },
          manager: { select: { id: true, legalName: true, employeeNumber: true, jobTitle: true } },
          teamLead: { select: { id: true, legalName: true, employeeNumber: true, jobTitle: true } },
          sponsor: { select: { id: true, legalName: true } },
          parentProject: { select: { id: true, projectCode: true, title: true } },
          subProjects: {
            select: {
              id: true,
              projectCode: true,
              title: true,
              status: true,
              healthStatus: true,
              progressPercent: true,
              targetDate: true,
              teamLeadId: true,
              projectType: true,
            },
          },
          members: {
            include: {
              employee: { select: { id: true, legalName: true, employeeNumber: true, jobTitle: true } },
            },
          },
          staffHandovers: {
            include: {
              employee: { select: { id: true, legalName: true, employeeNumber: true, jobTitle: true } },
            },
          },
          credentialEntries: {
            select: {
              id: true,
              projectId: true,
              employeeId: true,
              employee: { select: { id: true, legalName: true } },
              toolName: true,
              category: true,
              environment: true,
              loginUrl: true,
              username: true,
              notes: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          },
          documents: {
            orderBy: { updatedAt: 'desc' },
          },
          decisions: {
            orderBy: { createdAt: 'desc' },
          },
          changeRequests: {
            orderBy: { createdAt: 'desc' },
          },
          risks: {
            orderBy: { createdAt: 'desc' },
            include: { owner: { select: { id: true, legalName: true } } },
          },
          statusUpdates: {
            orderBy: { createdAt: 'desc' },
            take: 30,
            include: { author: { select: { id: true, legalName: true } } },
          },
          expenditureRequests: {
            select: { id: true, requestNumber: true, title: true, amountMinor: true, approvalStatus: true },
          },
          workflow: {
            select: { id: true, name: true, statusesJson: true, transitionsJson: true },
          },
          _count: {
            select: { workItems: true, milestones: true, risks: true, approvals: true },
          },
        },
      }),
      prisma.projectWorkItem.findMany({
        where: orgFilter,
        orderBy: [{ updatedAt: 'desc' }],
        take: 400,
        include: {
          project: { select: { id: true, projectCode: true, title: true, organizationId: true } },
          team: { select: { id: true, key: true, name: true, color: true } },
          parent: { select: { id: true, itemKey: true, title: true } },
          department: { select: { id: true, name: true } },
          milestone: { select: { id: true, title: true } },
          sprint: { select: { id: true, name: true } },
          assignee: { select: { id: true, legalName: true, employeeNumber: true, jobTitle: true } },
          reporter: { select: { id: true, legalName: true } },
          reviewer: { select: { id: true, legalName: true } },
          subtasks: { select: { id: true, itemKey: true, title: true, status: true } },
          blockedByLinks: {
            include: { sourceItem: { select: { id: true, itemKey: true, title: true, status: true } } },
          },
          blocksLinks: {
            include: { targetItem: { select: { id: true, itemKey: true, title: true, status: true } } },
          },
          _count: { select: { comments: true, timeEntries: true } },
        },
      }),
      prisma.projectMilestone.findMany({
        where: { project: orgFilter },
        orderBy: { dueDate: 'asc' },
        include: {
          project: { select: { id: true, projectCode: true, title: true } },
          _count: { select: { workItems: true } },
        },
      }),
      prisma.projectSprint.findMany({
        where: orgFilter,
        orderBy: { startDate: 'desc' },
        include: {
          project: { select: { id: true, projectCode: true, title: true } },
          _count: { select: { workItems: true } },
        },
      }),
      prisma.projectPortfolio.findMany({
        where: orgFilter,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { projects: true } } },
      }),
      prisma.projectGoal.findMany({
        where: orgFilter,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { projects: true } } },
      }),
      prisma.projectRisk.findMany({
        where: { project: orgFilter },
        orderBy: { createdAt: 'desc' },
        include: {
          project: { select: { id: true, projectCode: true, title: true } },
          owner: { select: { id: true, legalName: true } },
        },
      }),
      prisma.projectApproval.findMany({
        where: { project: orgFilter },
        orderBy: { createdAt: 'desc' },
        include: {
          project: { select: { id: true, projectCode: true, title: true } },
        },
      }),
      prisma.projectTimeEntry.findMany({
        where: { project: orgFilter },
        orderBy: { createdAt: 'desc' },
        take: 150,
        include: {
          project: { select: { id: true, projectCode: true, title: true } },
          workItem: { select: { id: true, itemKey: true, title: true } },
          employee: { select: { id: true, legalName: true } },
        },
      }),
      prisma.organization.findMany({
        where: { status: 'ACTIVE', ...(isFullExecutive ? {} : { id: { in: allowedSubIds } }) },
        orderBy: { type: 'asc' },
        select: { id: true, legalName: true, code: true, type: true, logoUrl: true, brandColor: true },
      }),
      prisma.department.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, code: true },
      }),
      prisma.employee.findMany({
        where: {
          status: 'ACTIVE',
          ...(useSubFilter
            ? { assignments: { some: { subsidiaryId: { in: allowedSubIds }, status: 'ACTIVE' } } }
            : {}),
        },
        orderBy: { legalName: 'asc' },
        select: {
          id: true,
          employeeNumber: true,
          legalName: true,
          jobTitle: true,
          role: true,
        },
      }),
      prisma.projectTeam.findMany({
        where: orgFilter,
        orderBy: { name: 'asc' },
        include: {
          members: { include: { employee: { select: { id: true, legalName: true, jobTitle: true } } } },
          projects: { select: { id: true, projectCode: true, title: true, status: true } },
          _count: { select: { projects: true, workItems: true, sprints: true } },
        },
      }),
      prisma.projectLabel.findMany({
        where: orgFilter,
        orderBy: { name: 'asc' },
      }),
      prisma.projectSavedView.findMany({
        where: orgFilter,
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.projectSlaRule.findMany({
        where: orgFilter,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.projectRelease.findMany({
        where: { project: orgFilter },
        orderBy: { createdAt: 'desc' },
        include: { project: { select: { id: true, projectCode: true, title: true } } },
      }),
      prisma.projectTestCase.findMany({
        where: { project: orgFilter },
        orderBy: { updatedAt: 'desc' },
        include: {
          project: { select: { id: true, projectCode: true, title: true } },
          workItem: { select: { id: true, itemKey: true, title: true } },
        },
      }),
      prisma.projectAutomationRule.findMany({
        where: orgFilter,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.projectActivityLog.findMany({
        where: orgFilter,
        orderBy: { createdAt: 'desc' },
        take: 120,
        include: {
          actor: { select: { id: true, legalName: true } },
          workItem: { select: { id: true, itemKey: true, title: true } },
        },
      }),
      prisma.projectStatusUpdate.findMany({
        where: { project: orgFilter },
        orderBy: { createdAt: 'desc' },
        take: 60,
        include: {
          author: { select: { id: true, legalName: true } },
          project: { select: { id: true, projectCode: true, title: true } },
        },
      }),
      prisma.projectWorkItemSubscription.findMany({
        where: { employeeId: actor.id },
        select: { workItemId: true },
      }),
      prisma.projectIssueTemplate.findMany({
        where: orgFilter,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const todayStr = new Date().toISOString().split('T')[0];
    const next7Str = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];

    const enrichedProjects = projects.map((p) => {
      const committedOrActual = p.expenditureRequests.reduce((sum: number, r: any) => {
        if (['REJECTED', 'CANCELLED'].includes(String(r.approvalStatus).toUpperCase())) return sum;
        return sum + Number(r.amountMinor || 0) / 100;
      }, 0);
      const approvedBudget = Number(p.approvedBudgetMinor || 0) / 100;
      const proposedBudget = Number(p.proposedBudgetMinor || 0) / 100;
      return {
        ...p,
        approvedBudgetNgn: approvedBudget,
        proposedBudgetNgn: proposedBudget,
        committedSpendNgn: committedOrActual,
        availableBudgetNgn: Math.max(0, (approvedBudget || proposedBudget) - committedOrActual),
      };
    });

    const visibleProjects = effectiveExecutive
      ? enrichedProjects
      : enrichedProjects
          .filter(
            (p) =>
              p.teamLeadId === actor.id ||
              p.managerId === actor.id ||
              (p.members || []).some((m: any) => m.employeeId === actor.id)
          )
          .map((p) => {
            const isLeadOrManager = p.teamLeadId === actor.id || p.managerId === actor.id;
            return {
              ...p,
              ...(isLeadOrManager
                ? {}
                : {
                    proposedBudgetNgn: 0,
                    approvedBudgetNgn: 0,
                    committedSpendNgn: 0,
                    availableBudgetNgn: 0,
                    budgetNotes: null,
                    proposedBudgetMinor: BigInt(0),
                    approvedBudgetMinor: BigInt(0),
                    actualSpendMinor: BigInt(0),
                  }),
              members: (p.members || []).map((m: any) =>
                m.employeeId === actor.id || p.teamLeadId === actor.id
                  ? m
                  : {
                      ...m,
                      salaryDeductionFlagged: false,
                      proposedDeductionMinor: BigInt(0),
                      performanceImpactNote: null,
                    }
              ),
              credentialEntries: (p.credentialEntries || [])
                .filter((c: any) => c.employeeId === actor.id)
                .map((c: any) => ({
                  ...c,
                  username: '•••••••• (Admin Vault Restricted)',
                  notes: 'Submitted to Admin Vault',
                })),
              staffHandovers: (p.staffHandovers || []).filter((h: any) => h.employeeId === actor.id),
            };
          });

    const visibleProjectIds = new Set(visibleProjects.map((p) => p.id));
    const leadProjectIds = new Set(
      visibleProjects.filter((p) => p.teamLeadId === actor.id).map((p) => p.id)
    );
    const visibleWorkItems = effectiveExecutive
      ? workItems
      : workItems
          .filter(
            (w) =>
              visibleProjectIds.has(w.projectId) ||
              w.assigneeId === actor.id ||
              w.reporterId === actor.id
          )
          .map((w: any) => {
            if (leadProjectIds.has(w.projectId) || w.assigneeId === actor.id) return w;
            return {
              ...w,
              slaPenaltyApplied: false,
              slaPenaltyMinor: BigInt(0),
              deductionAdjustmentId: null,
              excuseNote: null,
              excuseSubmittedAt: null,
              excuseStatus: null,
              excuseReviewedById: null,
              excuseReviewedAt: null,
              excuseReviewNote: null,
            };
          });
    const visibleWorkItemIds = new Set(visibleWorkItems.map((w) => w.id));

    const visibleMilestones = effectiveExecutive
      ? milestones
      : milestones.filter((m: any) => visibleProjectIds.has(m.projectId));
    const visibleSprints = effectiveExecutive
      ? sprints
      : sprints.filter((s: any) => visibleProjectIds.has(s.projectId));
    const visibleRisks = effectiveExecutive
      ? risks
      : risks.filter((r: any) => leadProjectIds.has(r.projectId));
    const visibleTimeEntries = effectiveExecutive
      ? timeEntries
      : timeEntries.filter(
          (t: any) => t.employeeId === actor.id || (t.projectId && leadProjectIds.has(t.projectId))
        );
    const visibleReleases = effectiveExecutive
      ? releases
      : releases.filter((r: any) => visibleProjectIds.has(r.projectId));
    const visibleTestCases = effectiveExecutive
      ? testCases
      : testCases.filter((tc: any) => visibleProjectIds.has(tc.projectId));
    const visibleAutomations = effectiveExecutive
      ? automations
      : automations.filter((a: any) => visibleProjectIds.has(a.projectId));
    const visibleActivityLogs = effectiveExecutive
      ? activityLogs
      : activityLogs.filter(
          (l: any) =>
            (l.projectId && visibleProjectIds.has(l.projectId)) ||
            (l.workItemId && visibleWorkItemIds.has(l.workItemId))
        );
    const visibleStatusUpdates = effectiveExecutive
      ? statusUpdates
      : statusUpdates.filter((u: any) => visibleProjectIds.has(u.projectId));

    const activeProjects = visibleProjects.filter((p) => p.status === 'ACTIVE').length;
    const awaitingApproval = visibleProjects.filter((p) => p.status === 'SUBMITTED_FOR_APPROVAL').length;
    const openTasks = visibleWorkItems.filter((w) => !['DONE', 'ACCEPTED', 'ARCHIVED'].includes(w.status)).length;
    const blockedTasks = visibleWorkItems.filter((w) => w.isBlocked || w.status === 'BLOCKED').length;
    const dueThisWeek = visibleWorkItems.filter(
      (w) => w.dueDate && w.dueDate >= todayStr && w.dueDate <= next7Str && !['DONE', 'ACCEPTED', 'ARCHIVED'].includes(w.status)
    ).length;
    const myTasks = visibleWorkItems.filter(
      (w) => w.assigneeId === actor.id && !['DONE', 'ACCEPTED', 'ARCHIVED'].includes(w.status)
    ).length;

    const primaryAssignment = await prisma.employeeAssignment.findFirst({
      where: { employeeId: actor.id, status: 'ACTIVE' },
      orderBy: [{ isPrimary: 'desc' }, { startsOn: 'asc' }],
      include: {
        subsidiary: { select: { id: true, legalName: true, code: true, type: true, logoUrl: true, brandColor: true } },
      },
    });

    const responsePayload = serializeBigInt({
        success: true,
        actor: {
          id: actor.id,
          legalName: actor.legalName,
          role: actor.role,
          customAdminPermissions: actor.customAdminPermissions || null,
          primarySubsidiary: primaryAssignment?.subsidiary || null,
        },
        projects: visibleProjects,
        workItems: visibleWorkItems,
        milestones: visibleMilestones,
        sprints: visibleSprints,
        portfolios: effectiveExecutive ? portfolios : [],
        goals: effectiveExecutive ? goals : [],
        risks: visibleRisks,
        approvals: effectiveExecutive ? approvals : [],
        timeEntries: visibleTimeEntries,
        subsidiaries,
        departments,
        staffOptions,
        teams,
        labels,
        savedViews,
        slaRules,
        releases: visibleReleases,
        testCases: visibleTestCases,
        automations: visibleAutomations,
        activityLogs: visibleActivityLogs,
        statusUpdates: visibleStatusUpdates,
        subscribedWorkItemIds: subscriptions.map((s) => s.workItemId),
        issueTemplates,
        templates: PROJECT_TEMPLATES,
        workflows: DEFAULT_WORKFLOWS,
        metrics: {
          totalProjects: visibleProjects.length,
          activeProjects,
          awaitingApproval: effectiveExecutive ? awaitingApproval : 0,
          openTasks,
          blockedTasks,
          dueThisWeek,
          myTasks,
          pendingApprovals: effectiveExecutive ? approvals.filter((a) => a.status === 'PENDING').length : 0,
          openRisks: visibleRisks.filter((r) => ['OPEN', 'MITIGATING'].includes(r.status)).length,
        },
      });
    await setDistributedCache(cacheKey, responsePayload, PROJECTS_WS_TTL_MS);
    return NextResponse.json(responsePayload, { headers: { 'X-Bems-Cache': 'MISS' } });
  } catch (error) {
    console.error('GET /api/projects error:', error);
    return NextResponse.json({ error: 'Failed to load project workspace data.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    invalidateProjectsWorkspaceCache();
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, isExecutive, allowedSubIds, defaultOrgId } = ctx;

    const body = await req.json();
    const action = String(body.action || '');

    const postPermBlock = enforceCustomAdminProjectPost(actor, action, body);
    if (postPermBlock) return postPermBlock;

    if (action === 'CREATE_PROJECT') {
      const title = String(body.title || '').trim();
      const organizationId = String(body.organizationId || defaultOrgId);
      if (!title || !organizationId) {
        return NextResponse.json({ error: 'Project title and subsidiary are required.' }, { status: 400 });
      }
      if (!isFullExecutive && !allowedSubIds.includes(organizationId)) {
        return NextResponse.json({ error: 'Forbidden subsidiary.' }, { status: 403 });
      }

      const parentProjectId = body.parentProjectId ? String(body.parentProjectId) : null;
      if (parentProjectId) {
        const subCount = await prisma.project.count({ where: { parentProjectId } });
        if (subCount >= 100) {
          return NextResponse.json(
            { error: 'Maximum limit of 100 sub-projects reached for this parent project.' },
            { status: 400 }
          );
        }
      }

      const template = PROJECT_TEMPLATES.find((t) => t.key === body.templateKey);
      const proposedBudgetMinor = BigInt(Math.round(Math.max(0, Number(body.proposedBudget || 0)) * 100));
      const initialStatus = 'ACTIVE';

      const parentProject = parentProjectId
        ? await prisma.project.findUnique({
            where: { id: parentProjectId },
            select: { id: true, projectCode: true, portfolioId: true, goalId: true },
          })
        : null;

      // Generate hierarchical tree code:
      // Main projects: BEMS-PM-001, BEMS-PM-002...
      // Sub-projects:  BEMS-PM-001.1, BEMS-PM-001.2, BEMS-PM-001.1.1...
      let projectCode = '';
      if (parentProject) {
        let seq = (await prisma.project.count({ where: { parentProjectId: parentProject.id } })) + 1;
        projectCode = `${parentProject.projectCode}.${seq}`;
        while (await prisma.project.findUnique({ where: { projectCode }, select: { id: true } })) {
          seq += 1;
          projectCode = `${parentProject.projectCode}.${seq}`;
        }
      } else {
        let seq = (await prisma.project.count({ where: { parentProjectId: null } })) + 1;
        projectCode = `BEMS-PM-${String(seq).padStart(3, '0')}`;
        while (await prisma.project.findUnique({ where: { projectCode }, select: { id: true } })) {
          seq += 1;
          projectCode = `BEMS-PM-${String(seq).padStart(3, '0')}`;
        }
      }

      const project = await prisma.project.create({
        data: {
          projectCode,
          organizationId,
          departmentId: body.departmentId ? String(body.departmentId) : null,
          portfolioId: body.portfolioId ? String(body.portfolioId) : parentProject?.portfolioId || null,
          goalId: body.goalId ? String(body.goalId) : parentProject?.goalId || null,
          templateKey: template?.key || null,
          title,
          description: body.description ? String(body.description).trim() : template?.description || null,
          objectives: body.objectives ? String(body.objectives).trim() : null,
          deliverablesSummary: body.deliverablesSummary ? String(body.deliverablesSummary).trim() : null,
          projectType: String(body.projectType || template?.projectType || 'OPERATIONS'),
          methodology: String(body.methodology || template?.methodology || 'HYBRID'),
          visibility: String(body.visibility || 'COMPANY'),
          status: initialStatus,
          priority: String(body.priority || 'MEDIUM'),
          healthStatus: 'ON_TRACK',
          sponsorId: body.sponsorId ? String(body.sponsorId) : null,
          managerId: body.managerId ? String(body.managerId) : actor.id,
          teamLeadId: body.teamLeadId ? String(body.teamLeadId) : null,
          parentProjectId: body.parentProjectId ? String(body.parentProjectId) : null,
          githubRepoUrl: body.githubRepoUrl ? String(body.githubRepoUrl).trim() : null,
          githubBranch: body.githubBranch ? String(body.githubBranch).trim() : 'main',
          githubSyncEnabled: Boolean(body.githubRepoUrl),
          startDate: body.startDate ? String(body.startDate) : new Date().toISOString().split('T')[0],
          targetDate: body.targetDate ? String(body.targetDate) : null,
          baselineStartDate: body.startDate ? String(body.startDate) : new Date().toISOString().split('T')[0],
          baselineTargetDate: body.targetDate ? String(body.targetDate) : null,
          proposedBudgetMinor,
          createdById: actor.id,
        },
      });

      const memberIds = new Set<string>([actor.id]);
      if (project.managerId) memberIds.add(project.managerId);
      if (project.teamLeadId) memberIds.add(project.teamLeadId);
      await prisma.projectMember.createMany({
        data: Array.from(memberIds).map((empId) => ({
          projectId: project.id,
          employeeId: empId,
          projectRole:
            empId === project.teamLeadId
              ? 'TEAM_LEAD'
              : empId === project.managerId
              ? 'PROJECT_MANAGER'
              : 'PROJECT_MEMBER',
          raciRole: empId === project.managerId || empId === project.teamLeadId ? 'A' : 'R',
        })),
        skipDuplicates: true,
      });

      if (template) {
        if (template.defaultMilestones.length > 0) {
          await prisma.projectMilestone.createMany({
            data: template.defaultMilestones.map((mTitle, idx) => ({
              projectId: project.id,
              title: mTitle,
              ownerId: project.managerId || actor.id,
              weightPercent: Math.round(100 / template.defaultMilestones.length),
              status: idx === 0 ? 'IN_PROGRESS' : 'PENDING',
            })),
          });
        }
        const existingItemCount = await prisma.projectWorkItem.count();
        for (let i = 0; i < template.defaultTasks.length; i++) {
          const dt = template.defaultTasks[i];
          await prisma.projectWorkItem.create({
            data: {
              itemKey: `BEMS-${existingItemCount + i + 1}`,
              projectId: project.id,
              organizationId,
              itemType: dt.itemType,
              title: dt.title,
              priority: dt.priority,
              status: 'TODO',
              reporterId: actor.id,
              assigneeId: project.managerId || actor.id,
            },
          });
        }
      }

      await logProjectAudit({
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: organizationId,
        subsidiaryId: organizationId,
        targetType: 'PROJECT',
        targetId: project.id,
        action: 'PROJECT_CREATED',
        metadata: { projectCode, templateKey: template?.key || null, status: initialStatus },
      });

      return NextResponse.json(serializeBigInt({ success: true, project }));
    }

    if (action === 'ADVANCE_PROJECT_STATUS') {
      const projectId = String(body.projectId || '');
      const nextStatus = String(body.status || '');
      const project = await prisma.project.findUnique({ where: { id: projectId } });
      if (!project) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });

      const executiveOnly = ['APPROVED_PLANNED', 'REJECTED', 'COMPLETED'].includes(nextStatus);
      if (executiveOnly && !isExecutive) {
        return NextResponse.json({ error: 'Only GMD or Super Admin can approve, reject, or close projects.' }, { status: 403 });
      }

      const updated = await prisma.project.update({
        where: { id: projectId },
        data: {
          status: nextStatus,
          ...(nextStatus === 'APPROVED_PLANNED' ? { approvedBudgetMinor: project.proposedBudgetMinor } : {}),
          ...(nextStatus === 'COMPLETED' ? { actualEndDate: new Date().toISOString().split('T')[0], progressPercent: 100 } : {}),
          version: { increment: 1 },
        },
      });

      if (nextStatus === 'SUBMITTED_FOR_APPROVAL') {
        await prisma.projectApproval.create({
          data: {
            projectId: project.id,
            category: 'PROJECT_AUTH',
            title: `Project Authorization: ${project.projectCode} — ${project.title}`,
            requestedById: actor.id,
            status: 'PENDING',
          },
        });
      }

      await logProjectAudit({
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: project.organizationId,
        subsidiaryId: project.organizationId,
        targetType: 'PROJECT',
        targetId: project.id,
        action: `PROJECT_STATUS_${nextStatus}`,
        metadata: { previousStatus: project.status, nextStatus },
      });

      return NextResponse.json(serializeBigInt({ success: true, project: updated }));
    }

    if (action === 'CREATE_PORTFOLIO') {
      const name = String(body.name || '').trim();
      const organizationId = String(body.organizationId || defaultOrgId);
      const ownerId = body.ownerId ? String(body.ownerId).trim() : actor.id;
      const rawStatus = String(body.status || 'ACTIVE').toUpperCase();
      const status = ['ACTIVE', 'ON_HOLD', 'CLOSED'].includes(rawStatus) ? rawStatus : 'ACTIVE';
      if (!name) return NextResponse.json({ error: 'Portfolio name is required.' }, { status: 400 });
      const portfolio = await prisma.projectPortfolio.create({
        data: {
          organizationId,
          name,
          description: body.description ? String(body.description) : null,
          ownerId,
          status,
        },
      });
      return NextResponse.json({ success: true, portfolio });
    }

    if (action === 'CREATE_GOAL') {
      const title = String(body.title || '').trim();
      const organizationId = String(body.organizationId || defaultOrgId);
      const portfolioId = body.portfolioId ? String(body.portfolioId).trim() : null;
      const ownerId = body.ownerId ? String(body.ownerId).trim() : actor.id;
      const rawStatus = String(body.status || 'ON_TRACK').toUpperCase();
      const status = ['ON_TRACK', 'AT_RISK', 'OFF_TRACK', 'ACHIEVED'].includes(rawStatus) ? rawStatus : 'ON_TRACK';
      if (!title) return NextResponse.json({ error: 'Goal title is required.' }, { status: 400 });
      const goal = await prisma.projectGoal.create({
        data: {
          organizationId,
          portfolioId,
          title,
          description: body.description ? String(body.description) : null,
          measurementPeriod: String(body.measurementPeriod || 'Q4 2026'),
          targetValue: Number(body.targetValue || 100),
          unit: String(body.unit || '%'),
          ownerId,
          status,
        },
      });
      return NextResponse.json({ success: true, goal });
    }

    if (action === 'CREATE_SPRINT') {
      const name = String(body.name || '').trim();
      const startDate = String(body.startDate || '');
      const endDate = String(body.endDate || '');
      if (!name || !startDate || !endDate) {
        return NextResponse.json({ error: 'Sprint name, start date, and end date are required.' }, { status: 400 });
      }
      const sprint = await prisma.projectSprint.create({
        data: {
          organizationId: String(body.organizationId || defaultOrgId),
          projectId: body.projectId ? String(body.projectId) : null,
          name,
          goal: body.goal ? String(body.goal) : null,
          startDate,
          endDate,
          capacityPoints: Math.max(1, Number(body.capacityPoints || 40)),
          status: 'PLANNED',
        },
      });
      return NextResponse.json({ success: true, sprint });
    }

    if (action === 'CREATE_MILESTONE') {
      const projectId = String(body.projectId || '');
      const title = String(body.title || '').trim();
      if (!projectId || !title) {
        return NextResponse.json({ error: 'Project and milestone title are required.' }, { status: 400 });
      }
      const milestone = await prisma.projectMilestone.create({
        data: {
          projectId,
          title,
          description: body.description ? String(body.description) : null,
          dueDate: body.dueDate ? String(body.dueDate) : null,
          ownerId: body.ownerId ? String(body.ownerId) : actor.id,
          deliverablesSummary: body.deliverablesSummary ? String(body.deliverablesSummary) : null,
          weightPercent: Math.min(100, Math.max(1, Number(body.weightPercent || 25))),
        },
      });
      return NextResponse.json({ success: true, milestone });
    }

    if (action === 'UPDATE_SPRINT_STATUS') {
      const sprintId = String(body.sprintId || '');
      const status = String(body.status || '').toUpperCase();
      if (!sprintId || !['PLANNED', 'ACTIVE', 'COMPLETED'].includes(status)) {
        return NextResponse.json({ error: 'Valid sprintId and status (PLANNED, ACTIVE, COMPLETED) are required.' }, { status: 400 });
      }
      const sprint = await prisma.projectSprint.update({
        where: { id: sprintId },
        data: { status },
      });
      return NextResponse.json({ success: true, sprint });
    }

    if (action === 'UPDATE_MILESTONE_STATUS') {
      const milestoneId = String(body.milestoneId || '');
      const status = String(body.status || '').toUpperCase();
      if (!milestoneId || !['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'DELAYED'].includes(status)) {
        return NextResponse.json({ error: 'Valid milestoneId and status are required.' }, { status: 400 });
      }
      const milestone = await prisma.projectMilestone.update({
        where: { id: milestoneId },
        data: {
          status,
          completedAt: status === 'COMPLETED' ? new Date() : null,
        },
      });
      return NextResponse.json({ success: true, milestone });
    }

    if (action === 'UPDATE_SPRINT') {
      const sprintId = String(body.sprintId || '');
      if (!sprintId) return NextResponse.json({ error: 'sprintId is required.' }, { status: 400 });
      const sprint = await prisma.projectSprint.update({
        where: { id: sprintId },
        data: {
          ...(body.name ? { name: String(body.name).trim() } : {}),
          ...(body.goal !== undefined ? { goal: body.goal ? String(body.goal).trim() : null } : {}),
          ...(body.startDate ? { startDate: String(body.startDate) } : {}),
          ...(body.endDate ? { endDate: String(body.endDate) } : {}),
          ...(body.capacityPoints !== undefined ? { capacityPoints: Math.max(1, Number(body.capacityPoints || 40)) } : {}),
        },
      });
      return NextResponse.json({ success: true, sprint });
    }

    if (action === 'COMPLETE_SPRINT_WITH_ROLLOVER') {
      const sprintId = String(body.sprintId || '');
      const targetSprintId = body.targetSprintId ? String(body.targetSprintId) : null;
      if (!sprintId) return NextResponse.json({ error: 'sprintId is required.' }, { status: 400 });
      await prisma.projectSprint.update({ where: { id: sprintId }, data: { status: 'COMPLETED' } });
      const rolled = await prisma.projectWorkItem.updateMany({
        where: { sprintId, status: { notIn: ['DONE', 'ACCEPTED', 'ARCHIVED'] } },
        data: {
          sprintId: targetSprintId,
          ...(targetSprintId ? {} : { status: 'BACKLOG' }),
        },
      });
      return NextResponse.json({ success: true, rolledOverCount: rolled.count });
    }

    if (action === 'SAVE_PROJECT_WORKFLOW') {
      const projectId = String(body.projectId || '');
      const columns = Array.isArray(body.columns) ? body.columns : [];
      if (!projectId || columns.length === 0) {
        return NextResponse.json({ error: 'projectId and at least one workflow column are required.' }, { status: 400 });
      }
      const proj = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, organizationId: true, workflowId: true, title: true } });
      if (!proj) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
      const statusesJson = JSON.stringify(columns);
      let workflow;
      if (proj.workflowId) {
        workflow = await prisma.projectWorkflow.update({
          where: { id: proj.workflowId },
          data: { statusesJson, version: { increment: 1 } },
        });
      } else {
        workflow = await prisma.projectWorkflow.create({
          data: {
            organizationId: proj.organizationId,
            name: `${proj.title} Workflow`,
            statusesJson,
            transitionsJson: '{}',
          },
        });
        await prisma.project.update({ where: { id: proj.id }, data: { workflowId: workflow.id } });
      }
      return NextResponse.json({ success: true, workflow });
    }

    if (action === 'CREATE_RELEASE') {
      const projectId = String(body.projectId || '');
      const versionTag = String(body.versionTag || '').trim();
      const title = String(body.title || versionTag).trim();
      if (!projectId || !versionTag) {
        return NextResponse.json({ error: 'projectId and versionTag are required.' }, { status: 400 });
      }
      const release = await prisma.projectRelease.create({
        data: {
          projectId,
          versionTag,
          title,
          environment: String(body.environment || 'PRODUCTION'),
          plannedDate: body.plannedDate ? String(body.plannedDate) : null,
          releaseNotes: body.releaseNotes ? String(body.releaseNotes) : null,
          status: 'PLANNED',
          ownerId: actor.id,
        },
      });
      return NextResponse.json({ success: true, release });
    }

    if (action === 'UPDATE_RELEASE_STATUS') {
      const releaseId = String(body.releaseId || '');
      const status = String(body.status || '').toUpperCase();
      if (!releaseId || !status) return NextResponse.json({ error: 'releaseId and status are required.' }, { status: 400 });
      const release = await prisma.projectRelease.update({
        where: { id: releaseId },
        data: {
          status,
          deployedAt: status === 'DEPLOYED' ? new Date() : undefined,
        },
      });
      return NextResponse.json({ success: true, release });
    }

    if (action === 'SAVE_VIEW') {
      const name = String(body.name || '').trim();
      const organizationId = String(body.organizationId || defaultOrgId);
      if (!name || !organizationId) return NextResponse.json({ error: 'View name is required.' }, { status: 400 });
      const view = await prisma.projectSavedView.create({
        data: {
          organizationId,
          ownerId: actor.id,
          name,
          description: body.description ? String(body.description) : null,
          visibility: String(body.visibility || 'WORKSPACE'),
          filtersJson: typeof body.filtersJson === 'string' ? body.filtersJson : JSON.stringify(body.filters || {}),
          displayJson: typeof body.displayJson === 'string' ? body.displayJson : JSON.stringify(body.display || {}),
        },
      });
      return NextResponse.json({ success: true, view });
    }

    if (action === 'DELETE_VIEW') {
      const viewId = String(body.viewId || '');
      if (!viewId) return NextResponse.json({ error: 'viewId is required.' }, { status: 400 });
      await prisma.projectSavedView.delete({ where: { id: viewId } });
      return NextResponse.json({ success: true });
    }

    if (action === 'CREATE_AUTOMATION_RULE') {
      const name = String(body.name || '').trim();
      const organizationId = String(body.organizationId || defaultOrgId);
      if (!name || !organizationId) return NextResponse.json({ error: 'Rule name is required.' }, { status: 400 });
      const rule = await prisma.projectAutomationRule.create({
        data: {
          organizationId,
          projectId: body.projectId ? String(body.projectId) : null,
          name,
          triggerType: String(body.triggerType || 'STATUS_CHANGED'),
          conditionsJson: typeof body.conditionsJson === 'string' ? body.conditionsJson : JSON.stringify(body.conditions || {}),
          actionType: String(body.actionType || 'NOTIFY_LEAD'),
          actionConfigJson: typeof body.actionConfigJson === 'string' ? body.actionConfigJson : JSON.stringify(body.actionConfig || {}),
          isActive: true,
        },
      });
      return NextResponse.json({ success: true, rule });
    }

    if (action === 'TOGGLE_AUTOMATION_RULE') {
      const ruleId = String(body.ruleId || '');
      if (!ruleId) return NextResponse.json({ error: 'ruleId is required.' }, { status: 400 });
      const rule = await prisma.projectAutomationRule.update({
        where: { id: ruleId },
        data: { isActive: Boolean(body.isActive) },
      });
      return NextResponse.json({ success: true, rule });
    }

    if (action === 'DELETE_AUTOMATION_RULE') {
      const ruleId = String(body.ruleId || '');
      if (!ruleId) return NextResponse.json({ error: 'ruleId is required.' }, { status: 400 });
      await prisma.projectAutomationRule.delete({ where: { id: ruleId } });
      return NextResponse.json({ success: true });
    }

    if (action === 'BULK_UPDATE_WORK_ITEMS') {
      const ids = Array.isArray(body.ids) ? body.ids.map(String).filter(Boolean) : [];
      const patch = body.patch || {};
      if (ids.length === 0) return NextResponse.json({ error: 'No work items selected.' }, { status: 400 });
      const data: Record<string, any> = {};
      if (patch.status) {
        data.status = String(patch.status);
        data.completedAt = patch.status === 'DONE' ? new Date() : null;
      }
      if (patch.priority) data.priority = String(patch.priority);
      if (patch.assigneeId !== undefined) data.assigneeId = patch.assigneeId ? String(patch.assigneeId) : null;
      if (patch.sprintId !== undefined) data.sprintId = patch.sprintId ? String(patch.sprintId) : null;
      if (patch.milestoneId !== undefined) data.milestoneId = patch.milestoneId ? String(patch.milestoneId) : null;
      const result = await prisma.projectWorkItem.updateMany({ where: { id: { in: ids } }, data });
      return NextResponse.json({ success: true, count: result.count });
    }

    if (action === 'ADD_DEPENDENCY') {
      const sourceItemId = String(body.sourceItemId || '');
      const targetItemId = String(body.targetItemId || '');
      const dependencyType = String(body.dependencyType || 'BLOCKS').toUpperCase();
      if (!sourceItemId || !targetItemId || sourceItemId === targetItemId) {
        return NextResponse.json({ error: 'Two distinct work items are required.' }, { status: 400 });
      }
      const dep = await prisma.projectDependency.upsert({
        where: { sourceItemId_targetItemId_dependencyType: { sourceItemId, targetItemId, dependencyType } },
        create: { sourceItemId, targetItemId, dependencyType },
        update: {},
      });
      return NextResponse.json({ success: true, dependency: dep });
    }

    if (action === 'REMOVE_DEPENDENCY') {
      const dependencyId = String(body.dependencyId || '');
      if (!dependencyId) return NextResponse.json({ error: 'dependencyId is required.' }, { status: 400 });
      await prisma.projectDependency.delete({ where: { id: dependencyId } });
      return NextResponse.json({ success: true });
    }

    if (action === 'CREATE_DOCUMENT') {
      const projectId = String(body.projectId || '');
      const title = String(body.title || '').trim();
      if (!projectId || !title) {
        return NextResponse.json({ error: 'projectId and document title are required.' }, { status: 400 });
      }
      const doc = await prisma.projectDocument.create({
        data: {
          projectId,
          title,
          category: String(body.category || 'PRD'),
          assetKind: String(body.assetKind || 'DOCUMENT'),
          contentMarkdown: body.contentMarkdown ? String(body.contentMarkdown) : '',
          fileUrl: body.fileUrl ? String(body.fileUrl).trim() : null,
          approvalStatus: String(body.approvalStatus || 'DRAFT'),
          authorId: actor.id,
        },
      });
      return NextResponse.json({ success: true, document: doc });
    }

    if (action === 'UPDATE_DOCUMENT') {
      const docId = String(body.docId || '');
      if (!docId) return NextResponse.json({ error: 'docId is required.' }, { status: 400 });
      const doc = await prisma.projectDocument.update({
        where: { id: docId },
        data: {
          ...(body.title ? { title: String(body.title).trim() } : {}),
          ...(body.category ? { category: String(body.category) } : {}),
          ...(body.contentMarkdown !== undefined ? { contentMarkdown: String(body.contentMarkdown) } : {}),
          ...(body.fileUrl !== undefined ? { fileUrl: body.fileUrl ? String(body.fileUrl).trim() : null } : {}),
          ...(body.approvalStatus ? { approvalStatus: String(body.approvalStatus) } : {}),
          ...(body.bumpVersion ? { version: { increment: 1 } } : {}),
        },
      });
      return NextResponse.json({ success: true, document: doc });
    }

    if (action === 'DELETE_DOCUMENT') {
      const docId = String(body.docId || '');
      if (!docId) return NextResponse.json({ error: 'docId is required.' }, { status: 400 });
      await prisma.projectDocument.delete({ where: { id: docId } });
      return NextResponse.json({ success: true });
    }

    if (action === 'GENERATE_BACKLOG_FROM_PRD') {
      const projectId = String(body.projectId || '');
      const lines: string[] = Array.isArray(body.lines)
        ? body.lines.map((l: any) => String(l || '').trim()).filter(Boolean)
        : [];
      const itemType = String(body.itemType || 'STORY').toUpperCase();
      if (!projectId || lines.length === 0) {
        return NextResponse.json({ error: 'projectId and at least one requirement line are required.' }, { status: 400 });
      }
      const proj = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, organizationId: true } });
      if (!proj) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
      let baseSeq = (await prisma.projectWorkItem.count()) + 1;
      const created: any[] = [];
      for (const line of lines.slice(0, 25)) {
        let itemKey = `BEMS-${baseSeq}`;
        while (await prisma.projectWorkItem.findUnique({ where: { itemKey }, select: { id: true } })) {
          baseSeq += 1;
          itemKey = `BEMS-${baseSeq}`;
        }
        const wi = await prisma.projectWorkItem.create({
          data: {
            itemKey,
            projectId: proj.id,
            organizationId: proj.organizationId,
            itemType,
            title: line.replace(/^[-*•\d.)\s]+/, '').trim() || line,
            status: 'BACKLOG',
            priority: 'MEDIUM',
            storyPoints: itemType === 'EPIC' ? 13 : 3,
            reporterId: actor.id,
          },
        });
        created.push(wi);
        baseSeq += 1;
      }
      return NextResponse.json({ success: true, count: created.length });
    }

    if (action === 'CREATE_DECISION') {
      const projectId = String(body.projectId || '');
      const title = String(body.title || '').trim();
      const decision = String(body.decision || '').trim();
      if (!projectId || !title || !decision) {
        return NextResponse.json({ error: 'Project, title, and decision are required.' }, { status: 400 });
      }
      const rec = await prisma.projectDecision.create({
        data: {
          projectId,
          title,
          decision,
          reason: String(body.reason || 'Architectural / product alignment'),
          alternatives: body.alternatives ? String(body.alternatives) : null,
          impactSummary: body.impactSummary ? String(body.impactSummary) : null,
          decisionMakerId: actor.id,
        },
      });
      return NextResponse.json({ success: true, decision: rec });
    }

    if (action === 'CREATE_CHANGE_REQUEST') {
      const projectId = String(body.projectId || '');
      const title = String(body.title || '').trim();
      const proposedChange = String(body.proposedChange || '').trim();
      if (!projectId || !title || !proposedChange) {
        return NextResponse.json({ error: 'Project, title, and proposed change are required.' }, { status: 400 });
      }
      const cnt = (await prisma.projectChangeRequest.count()) + 1;
      const changeCode = `CR-${String(cnt).padStart(3, '0')}`;
      const cr = await prisma.projectChangeRequest.create({
        data: {
          changeCode,
          projectId,
          title,
          existingScope: String(body.existingScope || 'Baseline Scope'),
          proposedChange,
          reason: String(body.reason || 'Operational / product requirement'),
          budgetImpactMinor: BigInt(Math.round(Number(body.budgetImpactNgn || 0) * 100)),
          timelineImpactDays: Number(body.timelineImpactDays || 0),
          riskImpact: body.riskImpact ? String(body.riskImpact) : null,
          status: 'PENDING',
          requestedById: actor.id,
        },
      });
      return NextResponse.json({ success: true, changeRequest: serializeBigInt(cr) });
    }

    if (action === 'UPDATE_CHANGE_REQUEST_STATUS') {
      const id = String(body.id || '');
      const status = String(body.status || '').toUpperCase();
      if (!id || !status) return NextResponse.json({ error: 'id and status are required.' }, { status: 400 });
      const cr = await prisma.projectChangeRequest.update({
        where: { id },
        data: { status, approvedById: status === 'APPROVED' ? actor.id : undefined },
      });
      return NextResponse.json({ success: true, changeRequest: serializeBigInt(cr) });
    }

    if (action === 'CREATE_TEST_CASE') {
      const projectId = String(body.projectId || '');
      const title = String(body.title || '').trim();
      if (!projectId || !title) {
        return NextResponse.json({ error: 'Project and test case title are required.' }, { status: 400 });
      }
      const tc = await prisma.projectTestCase.create({
        data: {
          projectId,
          workItemId: body.workItemId ? String(body.workItemId) : null,
          title,
          suiteName: String(body.suiteName || 'End-to-End Regression'),
          steps: String(body.steps || '1. Execute scenario\n2. Verify output'),
          expectedResult: String(body.expectedResult || 'Pass without errors'),
          lastRunStatus: String(body.lastRunStatus || 'NOT_RUN'),
        },
      });
      return NextResponse.json({ success: true, testCase: tc });
    }

    if (action === 'UPDATE_TEST_CASE_STATUS') {
      const testCaseId = String(body.testCaseId || '');
      const lastRunStatus = String(body.lastRunStatus || '').toUpperCase();
      if (!testCaseId || !['NOT_RUN', 'PASS', 'FAIL', 'BLOCKED'].includes(lastRunStatus)) {
        return NextResponse.json({ error: 'Valid testCaseId and lastRunStatus are required.' }, { status: 400 });
      }
      const tc = await prisma.projectTestCase.update({
        where: { id: testCaseId },
        data: { lastRunStatus, executedById: actor.id },
      });
      return NextResponse.json({ success: true, testCase: tc });
    }

    if (action === 'SAVE_EXTERNAL_CONNECTOR') {
      const projectId = String(body.projectId || '');
      const toolName = String(body.toolName || '').trim();
      if (!projectId || !toolName) {
        return NextResponse.json({ error: 'projectId and tool/system name are required.' }, { status: 400 });
      }
      const entry = await prisma.projectCredentialEntry.create({
        data: {
          projectId,
          employeeId: actor.id,
          toolName,
          category: String(body.category || 'INTEGRATION'),
          environment: String(body.environment || 'PRODUCTION'),
          loginUrl: body.loginUrl ? String(body.loginUrl).trim() : null,
          username: body.username ? String(body.username).trim() : 'system-connector',
          encryptedSecret: '',
          iv: '',
          authTag: '',
          notes: body.notes ? String(body.notes).trim() : null,
        },
      });
      if (body.githubRepoUrl !== undefined) {
        await prisma.project.update({
          where: { id: projectId },
          data: {
            githubRepoUrl: body.githubRepoUrl ? String(body.githubRepoUrl).trim() : null,
            githubBranch: body.githubBranch ? String(body.githubBranch).trim() : 'main',
            githubSyncEnabled: Boolean(body.githubRepoUrl),
          },
        });
      }
      return NextResponse.json({ success: true, connector: entry });
    }

    if (action === 'DELETE_EXTERNAL_CONNECTOR') {
      const id = String(body.id || '');
      if (!id) return NextResponse.json({ error: 'Connector id is required.' }, { status: 400 });
      await prisma.projectCredentialEntry.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }

    if (action === 'UPDATE_PROJECT_CHARTER') {
      const projectId = String(body.projectId || '');
      if (!projectId) return NextResponse.json({ error: 'projectId is required.' }, { status: 400 });
      const updated = await prisma.project.update({
        where: { id: projectId },
        data: {
          ...(body.description !== undefined ? { description: body.description ? String(body.description) : null } : {}),
          ...(body.objectives !== undefined ? { objectives: body.objectives ? String(body.objectives) : null } : {}),
          ...(body.deliverablesSummary !== undefined
            ? { deliverablesSummary: body.deliverablesSummary ? String(body.deliverablesSummary) : null }
            : {}),
          ...(body.sponsorId !== undefined ? { sponsorId: body.sponsorId ? String(body.sponsorId) : null } : {}),
          ...(body.managerId !== undefined ? { managerId: body.managerId ? String(body.managerId) : null } : {}),
          ...(body.teamLeadId !== undefined ? { teamLeadId: body.teamLeadId ? String(body.teamLeadId) : null } : {}),
          ...(body.baselineStartDate !== undefined
            ? { baselineStartDate: body.baselineStartDate ? String(body.baselineStartDate) : null }
            : {}),
          ...(body.baselineTargetDate !== undefined
            ? { baselineTargetDate: body.baselineTargetDate ? String(body.baselineTargetDate) : null }
            : {}),
          ...(body.approvedBudgetNgn !== undefined
            ? { approvedBudgetMinor: BigInt(Math.round(Number(body.approvedBudgetNgn || 0) * 100)) }
            : {}),
        },
      });
      return NextResponse.json(serializeBigInt({ success: true, project: updated }));
    }

    if (action === 'UPSERT_PROJECT_MEMBER_RACI') {
      const projectId = String(body.projectId || '');
      const employeeId = String(body.employeeId || '');
      if (!projectId || !employeeId) {
        return NextResponse.json({ error: 'projectId and employeeId are required.' }, { status: 400 });
      }
      const member = await prisma.projectMember.upsert({
        where: { projectId_employeeId: { projectId, employeeId } },
        create: {
          projectId,
          employeeId,
          projectRole: String(body.projectRole || 'PROJECT_MEMBER'),
          raciRole: String(body.raciRole || 'R').toUpperCase(),
          allocationPercent: Math.min(100, Math.max(5, Number(body.allocationPercent || 100))),
          assignedStartDate: body.assignedStartDate ? String(body.assignedStartDate) : null,
          targetCompletionDate: body.targetCompletionDate ? String(body.targetCompletionDate) : null,
          slaStatus: String(body.slaStatus || 'ON_TRACK'),
        },
        update: {
          ...(body.projectRole ? { projectRole: String(body.projectRole) } : {}),
          ...(body.raciRole ? { raciRole: String(body.raciRole).toUpperCase() } : {}),
          ...(body.allocationPercent !== undefined
            ? { allocationPercent: Math.min(100, Math.max(5, Number(body.allocationPercent))) }
            : {}),
          ...(body.targetCompletionDate !== undefined
            ? { targetCompletionDate: body.targetCompletionDate ? String(body.targetCompletionDate) : null }
            : {}),
          ...(body.slaStatus ? { slaStatus: String(body.slaStatus) } : {}),
        },
      });
      return NextResponse.json(serializeBigInt({ success: true, member }));
    }

    if (action === 'REMOVE_PROJECT_MEMBER') {
      const memberId = String(body.memberId || '');
      if (!memberId) return NextResponse.json({ error: 'memberId is required.' }, { status: 400 });
      await prisma.projectMember.delete({ where: { id: memberId } });
      return NextResponse.json({ success: true });
    }

    if (action === 'CREATE_RISK') {
      const projectId = String(body.projectId || '');
      const title = String(body.title || '').trim();
      if (!projectId || !title) {
        return NextResponse.json({ error: 'projectId and risk title are required.' }, { status: 400 });
      }
      const cnt = (await prisma.projectRisk.count()) + 1;
      const riskCode = `RAID-${String(cnt).padStart(3, '0')}-${Math.floor(10 + Math.random() * 89)}`;
      const risk = await prisma.projectRisk.create({
        data: {
          riskCode,
          projectId,
          recordType: String(body.recordType || 'RISK').toUpperCase(),
          title,
          description: String(body.description || title),
          category: String(body.category || 'OPERATIONAL').toUpperCase(),
          probability: String(body.probability || 'MEDIUM').toUpperCase(),
          impact: String(body.impact || 'HIGH').toUpperCase(),
          severity: String(body.severity || 'HIGH').toUpperCase(),
          status: 'OPEN',
          ownerId: body.ownerId ? String(body.ownerId) : actor.id,
          mitigationPlan: body.mitigationPlan ? String(body.mitigationPlan) : null,
          contingencyPlan: body.contingencyPlan ? String(body.contingencyPlan) : null,
          reviewDate: body.reviewDate ? String(body.reviewDate) : null,
        },
      });
      return NextResponse.json({ success: true, risk });
    }

    if (action === 'UPDATE_RISK_STATUS') {
      const riskId = String(body.riskId || '');
      const status = String(body.status || '').toUpperCase();
      if (!riskId || !status) return NextResponse.json({ error: 'riskId and status are required.' }, { status: 400 });
      const risk = await prisma.projectRisk.update({
        where: { id: riskId },
        data: {
          status,
          ...(body.mitigationPlan !== undefined ? { mitigationPlan: body.mitigationPlan ? String(body.mitigationPlan) : null } : {}),
        },
      });
      return NextResponse.json({ success: true, risk });
    }

    if (action === 'LOG_TIME_ENTRY') {
      const projectId = String(body.projectId || '');
      const hours = Number(body.hours || 0);
      const description = String(body.description || '').trim();
      if (!projectId || hours <= 0 || !description) {
        return NextResponse.json({ error: 'projectId, positive hours, and work description are required.' }, { status: 400 });
      }
      const entry = await prisma.projectTimeEntry.create({
        data: {
          projectId,
          workItemId: body.workItemId ? String(body.workItemId) : null,
          employeeId: body.employeeId ? String(body.employeeId) : actor.id,
          workDate: String(body.workDate || new Date().toISOString().split('T')[0]),
          hours,
          description,
          isBillable: body.isBillable !== undefined ? Boolean(body.isBillable) : true,
          approvalStatus: 'PENDING',
        },
      });
      return NextResponse.json({ success: true, timeEntry: entry });
    }

    if (action === 'UPDATE_TIME_ENTRY_STATUS') {
      const entryId = String(body.entryId || '');
      const approvalStatus = String(body.approvalStatus || '').toUpperCase();
      if (!entryId || !['PENDING', 'APPROVED', 'REJECTED'].includes(approvalStatus)) {
        return NextResponse.json({ error: 'Valid entryId and approvalStatus are required.' }, { status: 400 });
      }
      const entry = await prisma.projectTimeEntry.update({
        where: { id: entryId },
        data: { approvalStatus },
      });
      return NextResponse.json({ success: true, timeEntry: entry });
    }

    if (action === 'CREATE_STATUS_UPDATE') {
      const projectId = String(body.projectId || '');
      const summary = String(body.summary || '').trim();
      const healthStatus = String(body.healthStatus || 'ON_TRACK').toUpperCase();
      if (!projectId || !summary) {
        return NextResponse.json({ error: 'projectId and status report summary are required.' }, { status: 400 });
      }
      const update = await prisma.projectStatusUpdate.create({
        data: {
          projectId,
          authorId: actor.id,
          healthStatus,
          summary,
        },
      });
      await prisma.project.update({
        where: { id: projectId },
        data: { healthStatus, healthUpdateAt: new Date() },
      });
      return NextResponse.json({ success: true, statusUpdate: update });
    }

    if (action === 'UPSERT_STAFF_HANDOVER') {
      const projectId = String(body.projectId || '');
      const employeeId = String(body.employeeId || actor.id);
      if (!projectId) return NextResponse.json({ error: 'projectId is required.' }, { status: 400 });
      const handover = await prisma.projectStaffHandover.upsert({
        where: { projectId_employeeId: { projectId, employeeId } },
        create: {
          projectId,
          employeeId,
          docTitle: body.docTitle ? String(body.docTitle).trim() : 'Technical & Operational Handover Dossier',
          docUrl: body.docUrl ? String(body.docUrl).trim() : null,
          docSummary: body.docSummary ? String(body.docSummary).trim() : null,
          technologiesUsedJson: body.technologiesUsedJson ? String(body.technologiesUsedJson) : '[]',
          submissionStatus: String(body.submissionStatus || 'SUBMITTED'),
          submittedAt: new Date(),
        },
        update: {
          ...(body.docTitle !== undefined ? { docTitle: String(body.docTitle).trim() } : {}),
          ...(body.docUrl !== undefined ? { docUrl: body.docUrl ? String(body.docUrl).trim() : null } : {}),
          ...(body.docSummary !== undefined ? { docSummary: String(body.docSummary).trim() } : {}),
          ...(body.technologiesUsedJson !== undefined ? { technologiesUsedJson: String(body.technologiesUsedJson) } : {}),
          ...(body.submissionStatus ? { submissionStatus: String(body.submissionStatus) } : {}),
          ...(body.submissionStatus === 'VERIFIED' ? { verifiedById: actor.id, verifiedAt: new Date() } : {}),
        },
      });
      return NextResponse.json({ success: true, handover });
    }

    if (action === 'RAISE_BUG_FROM_TEST_CASE') {
      const projectId = String(body.projectId || '');
      const testCaseId = String(body.testCaseId || '');
      if (!projectId || !testCaseId) {
        return NextResponse.json({ error: 'projectId and testCaseId are required.' }, { status: 400 });
      }
      const proj = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, organizationId: true } });
      const tc = await prisma.projectTestCase.findUnique({ where: { id: testCaseId } });
      if (!proj || !tc) return NextResponse.json({ error: 'Project or test case not found.' }, { status: 404 });

      let seq = (await prisma.projectWorkItem.count()) + 1;
      let itemKey = `BEMS-${seq}`;
      while (await prisma.projectWorkItem.findUnique({ where: { itemKey }, select: { id: true } })) {
        seq += 1;
        itemKey = `BEMS-${seq}`;
      }
      const bug = await prisma.projectWorkItem.create({
        data: {
          itemKey,
          projectId: proj.id,
          organizationId: proj.organizationId,
          itemType: 'BUG',
          title: `[QA Defect] ${tc.title}`,
          description: `Failed Test Suite: ${tc.suiteName}\n\nSteps to Reproduce:\n${tc.steps}\n\nExpected Result:\n${tc.expectedResult}`,
          status: 'TODO',
          priority: 'HIGH',
          severity: 'MAJOR',
          reporterId: actor.id,
        },
      });
      await prisma.projectTestCase.update({
        where: { id: tc.id },
        data: { lastRunStatus: 'FAIL', workItemId: bug.id, executedById: actor.id },
      });
      return NextResponse.json({ success: true, bug });
    }

    if (action === 'SAVE_PROJECT_INTEGRATION_CONNECTOR') {
      const projectId = String(body.projectId || '');
      const category = String(body.category || 'INTEGRATION').toUpperCase();
      const toolName = String(body.toolName || category).trim();
      const environment = String(body.environment || 'PROD').toUpperCase();
      const loginUrl = body.loginUrl ? String(body.loginUrl).trim() : null;
      const username = String(body.username || 'system-connector').trim();
      const notes = body.notes ? String(body.notes) : '';
      if (!projectId) return NextResponse.json({ error: 'projectId is required.' }, { status: 400 });

      const existing = await prisma.projectCredentialEntry.findFirst({
        where: { projectId, category, toolName },
      });
      const entry = existing
        ? await prisma.projectCredentialEntry.update({
            where: { id: existing.id },
            data: { environment, loginUrl, username, notes },
          })
        : await prisma.projectCredentialEntry.create({
            data: {
              projectId,
              employeeId: actor.id,
              category,
              toolName,
              environment,
              loginUrl,
              username,
              encryptedSecret: '',
              iv: '',
              authTag: '',
              notes,
            },
          });
      invalidateProjectsWorkspaceCache();
      return NextResponse.json({ success: true, connector: entry });
    }

    if (action === 'PING_LIVE_ENVIRONMENT') {
      const targetUrl = String(body.targetUrl || '').trim();
      if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
        return NextResponse.json({ error: 'Valid https:// or http:// URL is required for uptime ping.' }, { status: 400 });
      }
      const started = Date.now();
      try {
        const res = await fetch(targetUrl, {
          method: 'GET',
          headers: { 'User-Agent': 'BEMS-ERP-Production-Health-Monitor/2.0' },
          signal: AbortSignal.timeout(7000),
        });
        const latencyMs = Date.now() - started;
        return NextResponse.json({
          success: true,
          online: res.ok,
          statusCode: res.status,
          statusText: res.statusText || (res.ok ? 'OK' : 'HTTP Error'),
          latencyMs,
          server: res.headers.get('server') || res.headers.get('x-vercel-id') || 'Cloud Edge',
          checkedAt: new Date().toISOString(),
        });
      } catch (err: any) {
        return NextResponse.json({
          success: true,
          online: false,
          statusCode: 0,
          statusText: err?.message || 'Unreachable / Timeout',
          latencyMs: Date.now() - started,
          server: 'Unreachable',
          checkedAt: new Date().toISOString(),
        });
      }
    }

    if (action === 'TRIGGER_DEPLOY_WEBHOOK') {
      const deployHookUrl = String(body.deployHookUrl || '').trim();
      const environment = String(body.environment || 'PRODUCTION');
      if (!deployHookUrl || !/^https?:\/\//i.test(deployHookUrl)) {
        return NextResponse.json({ error: 'Valid deploy webhook URL (Vercel / Render / Cloud Hook) is required.' }, { status: 400 });
      }
      try {
        const res = await fetch(deployHookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            triggeredBy: actor.legalName,
            environment,
            timestamp: new Date().toISOString(),
          }),
          signal: AbortSignal.timeout(8000),
        });
        return NextResponse.json({
          success: true,
          statusCode: res.status,
          note: `Triggered ${environment} deployment webhook (HTTP ${res.status})!`,
        });
      } catch (err: any) {
        return NextResponse.json(
          { error: err?.message || 'Failed to reach remote deployment webhook.' },
          { status: 400 }
        );
      }
    }

    if (action === 'SEND_CHANNEL_ALERT') {
      const projectId = String(body.projectId || '');
      const webhookUrl = String(body.webhookUrl || '').trim();
      const channelType = String(body.channelType || 'SLACK_WHATSAPP');
      const message = String(body.message || 'BEMS Project Alert').trim();
      const proj = projectId ? await prisma.project.findUnique({ where: { id: projectId } }) : null;

      let deliveredHttp = false;
      if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
        try {
          const res = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: `*[${proj?.projectCode || 'BEMS'} · ${proj?.title || 'Project'}]* ${message} _(by ${actor.legalName})_`,
              content: `**[${proj?.projectCode || 'BEMS'}]** ${message}`,
            }),
            signal: AbortSignal.timeout(6000),
          });
          deliveredHttp = res.ok;
        } catch {
          deliveredHttp = false;
        }
      }
      return NextResponse.json({
        success: true,
        deliveredHttp,
        note: deliveredHttp
          ? `Dispatched live notification to ${channelType} webhook!`
          : `Queued ${channelType} project broadcast for [${proj?.projectCode || 'BEMS'}]: "${message}"`,
      });
    }

    if (action === 'SENTRY_INCIDENT_WEBHOOK') {
      const projectCode = String(body.projectCode || '').trim();
      const projectId = String(body.projectId || '').trim();
      const proj = projectId
        ? await prisma.project.findUnique({ where: { id: projectId } })
        : await prisma.project.findFirst({ where: { projectCode } });
      if (!proj) return NextResponse.json({ error: 'Target project not found.' }, { status: 404 });

      const errorTitle = String(body.title || body.exception || 'Production Runtime Exception').trim();
      const culprit = String(body.culprit || body.environment || 'production').trim();
      const stacktrace = String(body.stacktrace || body.message || 'Captured via Inbound Error / Sentry Webhook.').trim();

      let seq = (await prisma.projectWorkItem.count()) + 1;
      let itemKey = `BEMS-${seq}`;
      while (await prisma.projectWorkItem.findUnique({ where: { itemKey }, select: { id: true } })) {
        seq += 1;
        itemKey = `BEMS-${seq}`;
      }
      const bug = await prisma.projectWorkItem.create({
        data: {
          itemKey,
          projectId: proj.id,
          organizationId: proj.organizationId,
          itemType: 'BUG',
          title: `[PROD INCIDENT] ${errorTitle}`,
          description: `**Environment / Culprit:** ${culprit}\n\n**Telemetry / Stack Trace:**\n${stacktrace}`,
          status: 'TODO',
          priority: 'URGENT',
          severity: 'CRITICAL',
          reporterId: actor.id,
        },
      });
      invalidateProjectsWorkspaceCache();
      return NextResponse.json({
        success: true,
        bug,
        note: `Created CRITICAL Production Bug ${bug.itemKey} on ${proj.projectCode} board!`,
      });
    }

    // =========================================================================
    // 2. GITLAB 1-CLICK AUTH, AUTO-PROJECT DISCOVERY, WEBHOOK & 2-WAY EXECUTION
    // =========================================================================
    if (action === 'GITLAB_ONE_CLICK_CONNECT' || action === 'GITLAB_LIST_PROJECTS') {
      const projectId = String(body.projectId || '');
      const baseHost = String(body.gitlabHost || 'https://gitlab.com').trim().replace(/\/+$/, '');
      let token = body.token ? String(body.token).trim() : null;
      if (!token && projectId) {
        const saved = await resolveProjectProviderToken(projectId, 'GITLAB_BITBUCKET');
        token = saved.token;
      }
      if (!token) {
        return NextResponse.json({ connected: false, projects: [] });
      }
      const userRes = await fetch(`${baseHost}/api/v4/user`, {
        headers: { 'PRIVATE-TOKEN': token, Authorization: `Bearer ${token}` },
      });
      const userData = await userRes.json().catch(() => ({}));
      if (!userRes.ok || !userData?.username) {
        return NextResponse.json(
          { error: userData?.message || 'GitLab rejected this token. Ensure your Personal Access Token has api & read_repository scopes.' },
          { status: 400 }
        );
      }
      if (action === 'GITLAB_ONE_CLICK_CONNECT' && projectId) {
        await upsertEncryptedProviderCredential({
          projectId,
          actorId: actor.id,
          category: 'GITLAB_BITBUCKET',
          toolName: `GitLab (@${userData.username})`,
          loginUrl: userData.web_url || baseHost,
          username: userData.username,
          token,
          notesObj: {
            text: `Authenticated GitLab account @${userData.username} (${userData.name || ''})`,
            host: baseHost,
            authType: 'GITLAB_PAT',
          },
        });
        invalidateProjectsWorkspaceCache();
      }
      const projRes = await fetch(`${baseHost}/api/v4/projects?membership=true&simple=true&per_page=50&order_by=updated_at`, {
        headers: { 'PRIVATE-TOKEN': token, Authorization: `Bearer ${token}` },
      });
      const projList = await projRes.json().catch(() => []);
      const projects = Array.isArray(projList)
        ? projList.map((p: any) => ({
            id: String(p.id),
            pathWithNamespace: p.path_with_namespace,
            webUrl: p.web_url,
            defaultBranch: p.default_branch || 'main',
          }))
        : [];
      return NextResponse.json({
        success: true,
        connected: true,
        username: userData.username,
        host: baseHost,
        projects,
      });
    }

    if (action === 'GITLAB_BIND_AND_SYNC') {
      const projectId = String(body.projectId || '');
      const gitlabProjectId = String(body.gitlabProjectId || '').trim();
      const baseHost = String(body.gitlabHost || 'https://gitlab.com').trim().replace(/\/+$/, '');
      const saved = await resolveProjectProviderToken(projectId, 'GITLAB_BITBUCKET');
      if (!saved.token || !gitlabProjectId) {
        return NextResponse.json({ error: 'Authenticate GitLab first and select a GitLab repository.' }, { status: 400 });
      }
      const headers = { 'PRIVATE-TOKEN': saved.token, Authorization: `Bearer ${saved.token}` };
      const encodedId = encodeURIComponent(gitlabProjectId);
      const [projRes, commitsRes, mrsRes, branchesRes] = await Promise.all([
        fetch(`${baseHost}/api/v4/projects/${encodedId}`, { headers }),
        fetch(`${baseHost}/api/v4/projects/${encodedId}/repository/commits?per_page=10`, { headers }),
        fetch(`${baseHost}/api/v4/projects/${encodedId}/merge_requests?per_page=10`, { headers }),
        fetch(`${baseHost}/api/v4/projects/${encodedId}/repository/branches?per_page=15`, { headers }),
      ]);
      const projData = await projRes.json().catch(() => ({}));
      if (!projRes.ok) {
        return NextResponse.json({ error: projData?.message || 'Unable to load GitLab repository.' }, { status: 400 });
      }
      // Auto-install webhook on GitLab project if public callback available
      const webhookUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:4000'}/api/projects`;
      if (!/localhost|127\.0\.0\.1/i.test(webhookUrl)) {
        await fetch(`${baseHost}/api/v4/projects/${encodedId}/hooks`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: webhookUrl,
            push_events: true,
            merge_requests_events: true,
          }),
        }).catch(() => null);
      }
      const commitsRaw = await commitsRes.json().catch(() => []);
      const mrsRaw = await mrsRes.json().catch(() => []);
      const branchesRaw = await branchesRes.json().catch(() => []);

      if (saved.entry) {
        await prisma.projectCredentialEntry.update({
          where: { id: saved.entry.id },
          data: {
            loginUrl: projData.web_url || saved.entry.loginUrl,
            notes: JSON.stringify({
              text: `Bound to GitLab repo ${projData.path_with_namespace}`,
              gitlabProjectId: String(projData.id),
              pathWithNamespace: projData.path_with_namespace,
              defaultBranch: projData.default_branch || 'main',
              host: baseHost,
            }),
          },
        });
        invalidateProjectsWorkspaceCache();
      }
      return NextResponse.json({
        success: true,
        repo: {
          id: String(projData.id),
          fullName: projData.path_with_namespace,
          webUrl: projData.web_url,
          defaultBranch: projData.default_branch || 'main',
        },
        commits: Array.isArray(commitsRaw)
          ? commitsRaw.map((c: any) => ({
              sha: c.short_id,
              message: c.title || c.message,
              author: c.author_name,
              date: c.created_at,
              url: c.web_url,
              linkedKeys: (String(c.message || '').match(/BEMS-\d+/gi) || []).map((k: string) => k.toUpperCase()),
            }))
          : [],
        mergeRequests: Array.isArray(mrsRaw)
          ? mrsRaw.map((mr: any) => ({
              iid: mr.iid,
              title: mr.title,
              state: String(mr.state || '').toUpperCase(),
              author: mr.author?.username,
              sourceBranch: mr.source_branch,
              targetBranch: mr.target_branch,
              url: mr.web_url,
            }))
          : [],
        branches: Array.isArray(branchesRaw) ? branchesRaw.map((b: any) => b.name) : [],
      });
    }

    if (action === 'GITLAB_CREATE_BRANCH') {
      const projectId = String(body.projectId || '');
      const gitlabProjectId = String(body.gitlabProjectId || '').trim();
      const branchName = String(body.branchName || '').trim();
      const ref = String(body.baseBranch || 'main').trim();
      const baseHost = String(body.gitlabHost || 'https://gitlab.com').trim().replace(/\/+$/, '');
      const saved = await resolveProjectProviderToken(projectId, 'GITLAB_BITBUCKET');
      if (!saved.token || !gitlabProjectId || !branchName) {
        return NextResponse.json({ error: 'Connected GitLab project and branchName are required.' }, { status: 400 });
      }
      const res = await fetch(
        `${baseHost}/api/v4/projects/${encodeURIComponent(gitlabProjectId)}/repository/branches?branch=${encodeURIComponent(branchName)}&ref=${encodeURIComponent(ref)}`,
        {
          method: 'POST',
          headers: { 'PRIVATE-TOKEN': saved.token, Authorization: `Bearer ${saved.token}` },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return NextResponse.json({ error: data?.message || 'Failed to create branch on GitLab.' }, { status: 400 });
      }
      if (body.workItemId) {
        await prisma.projectWorkItem.update({
          where: { id: String(body.workItemId) },
          data: { status: 'IN_PROGRESS' },
        });
        invalidateProjectsWorkspaceCache();
      }
      return NextResponse.json({ success: true, branchName: data.name || branchName });
    }

    if (action === 'GITLAB_CREATE_MR') {
      const projectId = String(body.projectId || '');
      const gitlabProjectId = String(body.gitlabProjectId || '').trim();
      const title = String(body.title || '').trim();
      const sourceBranch = String(body.sourceBranch || '').trim();
      const targetBranch = String(body.targetBranch || 'main').trim();
      const baseHost = String(body.gitlabHost || 'https://gitlab.com').trim().replace(/\/+$/, '');
      const saved = await resolveProjectProviderToken(projectId, 'GITLAB_BITBUCKET');
      if (!saved.token || !gitlabProjectId || !title || !sourceBranch) {
        return NextResponse.json({ error: 'Connected GitLab project, MR title, and source branch are required.' }, { status: 400 });
      }
      const res = await fetch(`${baseHost}/api/v4/projects/${encodeURIComponent(gitlabProjectId)}/merge_requests`, {
        method: 'POST',
        headers: {
          'PRIVATE-TOKEN': saved.token,
          Authorization: `Bearer ${saved.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source_branch: sourceBranch,
          target_branch: targetBranch,
          title,
          description: body.description || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return NextResponse.json({ error: data?.message || 'Failed to create Merge Request on GitLab.' }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        mr: { iid: data.iid, title: data.title, url: data.web_url },
      });
    }

    // =========================================================================
    // 3. VERCEL CLOUD 1-CLICK AUTH, AUTO-PROJECT PICKER, DEPLOYMENTS & REDEPLOY
    // =========================================================================
    if (action === 'VERCEL_ONE_CLICK_CONNECT' || action === 'VERCEL_LIST_PROJECTS') {
      const projectId = String(body.projectId || '');
      let token = body.token ? String(body.token).trim() : null;
      if (!token && projectId) {
        const saved = await resolveProjectProviderToken(projectId, 'CLOUD_UPTIME');
        token = saved.token;
      }
      if (!token) {
        return NextResponse.json({ connected: false, projects: [] });
      }
      const [userRes, projRes] = await Promise.all([
        fetch('https://api.vercel.com/v2/user', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('https://api.vercel.com/v9/projects?limit=50', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const userData = await userRes.json().catch(() => ({}));
      const projData = await projRes.json().catch(() => ({}));
      if (!userRes.ok || !userData?.user) {
        return NextResponse.json(
          { error: userData?.error?.message || 'Vercel rejected this token. Generate a valid token from vercel.com/account/tokens.' },
          { status: 400 }
        );
      }
      const username = userData.user.username || userData.user.email || 'vercel-user';
      if (action === 'VERCEL_ONE_CLICK_CONNECT' && projectId) {
        await upsertEncryptedProviderCredential({
          projectId,
          actorId: actor.id,
          category: 'CLOUD_UPTIME',
          toolName: `Vercel Cloud (@${username})`,
          loginUrl: 'https://vercel.com/dashboard',
          username,
          token,
          notesObj: {
            text: `Authenticated Vercel account @${username}`,
            authType: 'VERCEL_API_TOKEN',
          },
        });
        invalidateProjectsWorkspaceCache();
      }
      const projects = Array.isArray(projData?.projects)
        ? projData.projects.map((p: any) => {
            const alias = p.targets?.production?.alias?.[0] || `${p.name}.vercel.app`;
            return {
              id: p.id,
              name: p.name,
              framework: p.framework || 'nextjs',
              productionUrl: `https://${alias}`,
              updatedAt: p.updatedAt,
            };
          })
        : [];
      return NextResponse.json({
        success: true,
        connected: true,
        username,
        projects,
      });
    }

    if (action === 'VERCEL_BIND_AND_SYNC') {
      const projectId = String(body.projectId || '');
      const vercelProjectId = String(body.vercelProjectId || '').trim();
      const saved = await resolveProjectProviderToken(projectId, 'CLOUD_UPTIME');
      if (!saved.token || !vercelProjectId) {
        return NextResponse.json({ error: 'Authenticate Vercel first and select a Vercel project.' }, { status: 400 });
      }
      const headers = { Authorization: `Bearer ${saved.token}` };
      const [projRes, depRes] = await Promise.all([
        fetch(`https://api.vercel.com/v9/projects/${encodeURIComponent(vercelProjectId)}`, { headers }),
        fetch(`https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(vercelProjectId)}&limit=8`, { headers }),
      ]);
      const pData = await projRes.json().catch(() => ({}));
      const dData = await depRes.json().catch(() => ({}));
      if (!projRes.ok) {
        return NextResponse.json({ error: pData?.error?.message || 'Unable to load Vercel project.' }, { status: 400 });
      }
      const alias = pData.targets?.production?.alias?.[0] || `${pData.name}.vercel.app`;
      const prodUrl = `https://${alias}`;
      if (saved.entry) {
        await prisma.projectCredentialEntry.update({
          where: { id: saved.entry.id },
          data: {
            toolName: `Vercel · ${pData.name}`,
            loginUrl: prodUrl,
            notes: JSON.stringify({
              text: `Bound to Vercel project ${pData.name} (${prodUrl})`,
              vercelProjectId: pData.id,
              vercelProjectName: pData.name,
              productionUrl: prodUrl,
            }),
          },
        });
        invalidateProjectsWorkspaceCache();
      }
      const deployments = Array.isArray(dData?.deployments)
        ? dData.deployments.map((d: any) => ({
            uid: d.uid,
            name: d.name,
            url: d.url ? `https://${d.url}` : prodUrl,
            state: d.state || d.readyState || 'READY',
            target: d.target || 'preview',
            commitMessage: d.meta?.githubCommitMessage || d.meta?.gitlabCommitMessage || 'Deployment build',
            commitSha: String(d.meta?.githubCommitSha || d.meta?.gitlabCommitSha || '').slice(0, 7),
            createdAt: d.createdAt,
          }))
        : [];
      return NextResponse.json({
        success: true,
        project: { id: pData.id, name: pData.name, framework: pData.framework, productionUrl: prodUrl },
        deployments,
      });
    }

    if (action === 'VERCEL_TRIGGER_REDEPLOY') {
      const projectId = String(body.projectId || '');
      const vercelProjectName = String(body.vercelProjectName || '').trim();
      const deploymentId = String(body.deploymentId || '').trim();
      const saved = await resolveProjectProviderToken(projectId, 'CLOUD_UPTIME');
      if (!saved.token || (!vercelProjectName && !deploymentId)) {
        return NextResponse.json({ error: 'Connected Vercel project and deployment target are required.' }, { status: 400 });
      }
      const res = await fetch('https://api.vercel.com/v13/deployments', {
        method: 'POST',
        headers: { Authorization: `Bearer ${saved.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: vercelProjectName || 'bems-app',
          deploymentId: deploymentId || undefined,
          target: 'production',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return NextResponse.json({ error: data?.error?.message || 'Failed to trigger Vercel production redeploy.' }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        deployment: { id: data.id, url: data.url ? `https://${data.url}` : '', status: data.readyState || 'BUILDING' },
        note: `Triggered live Vercel production deployment (${data.id})!`,
      });
    }

    // =========================================================================
    // 4. FIGMA 1-CLICK AUTH, ACCOUNT VERIFICATION & LIVE FILE / FRAME INSPECTOR
    // =========================================================================
    if (action === 'FIGMA_ONE_CLICK_CONNECT' || action === 'FIGMA_STATUS') {
      const projectId = String(body.projectId || '');
      let token = body.token ? String(body.token).trim() : null;
      if (!token && projectId) {
        const saved = await resolveProjectProviderToken(projectId, 'FIGMA_DESIGN');
        token = saved.token;
      }
      if (!token) {
        return NextResponse.json({ connected: false });
      }
      const meRes = await fetch('https://api.figma.com/v1/me', {
        headers: { 'X-Figma-Token': token },
      });
      const meData = await meRes.json().catch(() => ({}));
      if (!meRes.ok || !meData?.handle) {
        return NextResponse.json(
          { error: meData?.err || 'Figma rejected this token. Generate a Personal Access Token in Figma Settings.' },
          { status: 400 }
        );
      }
      if (action === 'FIGMA_ONE_CLICK_CONNECT' && projectId) {
        await upsertEncryptedProviderCredential({
          projectId,
          actorId: actor.id,
          category: 'FIGMA_DESIGN',
          toolName: `Figma (@${meData.handle})`,
          loginUrl: 'https://www.figma.com',
          username: meData.handle,
          token,
          notesObj: {
            text: `Authenticated Figma user @${meData.handle} (${meData.email || ''})`,
            authType: 'FIGMA_PAT',
          },
        });
        invalidateProjectsWorkspaceCache();
      }
      return NextResponse.json({
        success: true,
        connected: true,
        handle: meData.handle,
        email: meData.email,
        imgUrl: meData.img_url,
      });
    }

    if (action === 'FIGMA_INSPECT_FILE') {
      const projectId = String(body.projectId || '');
      const figmaUrl = String(body.figmaUrl || '').trim();
      const saved = await resolveProjectProviderToken(projectId, 'FIGMA_DESIGN');
      if (!saved.token) {
        return NextResponse.json({ error: 'Authenticate your Figma account in 1 click first.' }, { status: 400 });
      }
      const keyMatch =
        figmaUrl.match(/figma\.com\/(?:file|design|proto|board)\/([a-zA-Z0-9]+)/i) ||
        figmaUrl.match(/^([a-zA-Z0-9]{15,35})$/);
      if (!keyMatch) {
        return NextResponse.json({ error: 'Enter a valid Figma file/design URL or File Key.' }, { status: 400 });
      }
      const fileKey = keyMatch[1];
      const fileRes = await fetch(`https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}?depth=2`, {
        headers: { 'X-Figma-Token': saved.token },
      });
      const fileData = await fileRes.json().catch(() => ({}));
      if (!fileRes.ok || !fileData?.name) {
        return NextResponse.json({ error: fileData?.err || 'Could not load Figma file via Figma API.' }, { status: 400 });
      }
      const pages = Array.isArray(fileData.document?.children)
        ? fileData.document.children.map((page: any) => ({
            id: page.id,
            name: page.name,
            framesCount: Array.isArray(page.children) ? page.children.length : 0,
            frameNames: Array.isArray(page.children) ? page.children.slice(0, 8).map((f: any) => f.name) : [],
          }))
        : [];
      const canonicalUrl = figmaUrl.startsWith('http') ? figmaUrl : `https://www.figma.com/design/${fileKey}`;
      if (saved.entry) {
        await prisma.projectCredentialEntry.update({
          where: { id: saved.entry.id },
          data: {
            toolName: `Figma · ${fileData.name}`,
            loginUrl: canonicalUrl,
            notes: JSON.stringify({
              text: `Synced Figma file "${fileData.name}" (${pages.length} pages · v${fileData.version})`,
              fileKey,
              fileName: fileData.name,
              lastModified: fileData.lastModified,
              thumbnailUrl: fileData.thumbnailUrl,
              pages,
            }),
          },
        });
        invalidateProjectsWorkspaceCache();
      }
      return NextResponse.json({
        success: true,
        file: {
          key: fileKey,
          name: fileData.name,
          lastModified: fileData.lastModified,
          version: fileData.version,
          thumbnailUrl: fileData.thumbnailUrl,
          url: canonicalUrl,
          pages,
        },
      });
    }

    // =========================================================================
    // 5. SLACK WORKSPACE API & SENTRY API 1-CLICK AUTH & LIVE EXECUTION
    // =========================================================================
    if (action === 'SLACK_ONE_CLICK_CONNECT' || action === 'SLACK_LIST_CHANNELS') {
      const projectId = String(body.projectId || '');
      let token = body.token ? String(body.token).trim() : null;
      if (!token && projectId) {
        const saved = await resolveProjectProviderToken(projectId, 'SLACK_WHATSAPP');
        token = saved.token;
      }
      if (!token) {
        return NextResponse.json({ connected: false, channels: [] });
      }
      const authRes = await fetch('https://slack.com/api/auth.test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      const authData = await authRes.json().catch(() => ({}));
      if (!authData?.ok) {
        return NextResponse.json(
          { error: `Slack API error: ${authData?.error || 'invalid_auth'}. Paste a valid Slack Bot/User OAuth Token (xoxb-... or xoxp-...).` },
          { status: 400 }
        );
      }
      if (action === 'SLACK_ONE_CLICK_CONNECT' && projectId) {
        await upsertEncryptedProviderCredential({
          projectId,
          actorId: actor.id,
          category: 'SLACK_WHATSAPP',
          toolName: `Slack (${authData.team} · @${authData.user})`,
          loginUrl: authData.url || 'https://slack.com',
          username: authData.user || 'slack-bot',
          token,
          notesObj: {
            text: `Connected to Slack Workspace "${authData.team}" as @${authData.user}`,
            team: authData.team,
            teamId: authData.team_id,
          },
        });
        invalidateProjectsWorkspaceCache();
      }
      const chRes = await fetch('https://slack.com/api/conversations.list?types=public_channel,private_channel&limit=100&exclude_archived=true', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const chData = await chRes.json().catch(() => ({}));
      const channels = Array.isArray(chData?.channels)
        ? chData.channels.map((c: any) => ({
            id: c.id,
            name: `#${c.name}`,
            isPrivate: Boolean(c.is_private),
            numMembers: c.num_members || 0,
          }))
        : [];
      return NextResponse.json({
        success: true,
        connected: true,
        team: authData.team,
        user: authData.user,
        channels,
      });
    }

    if (action === 'SLACK_POST_LIVE_MESSAGE') {
      const projectId = String(body.projectId || '');
      const channelId = String(body.channelId || '').trim();
      const message = String(body.message || '').trim();
      const saved = await resolveProjectProviderToken(projectId, 'SLACK_WHATSAPP');
      if (!saved.token || !channelId || !message) {
        return NextResponse.json({ error: 'Connected Slack workspace, channelId, and message are required.' }, { status: 400 });
      }
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      const res = await fetch('https://slack.com/api/chat.postMessage', {
        method: 'POST',
        headers: { Authorization: `Bearer ${saved.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: channelId,
          text: `*[${proj?.projectCode || 'BEMS'} · ${proj?.title || 'Project'}]* ${message} _(sent by ${actor.legalName})_`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!data?.ok) {
        return NextResponse.json({ error: `Slack API error: ${data?.error || 'failed_to_post'}` }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        ts: data.ts,
        channel: data.channel,
        note: `Posted live message to Slack channel (${data.channel})!`,
      });
    }

    if (action === 'SENTRY_ONE_CLICK_CONNECT' || action === 'SENTRY_LIST_PROJECTS') {
      const projectId = String(body.projectId || '');
      let token = body.token ? String(body.token).trim() : null;
      if (!token && projectId) {
        const saved = await resolveProjectProviderToken(projectId, 'SENTRY_MONITOR');
        token = saved.token;
      }
      if (!token) {
        return NextResponse.json({ connected: false, projects: [] });
      }
      const projRes = await fetch('https://sentry.io/api/0/projects/', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const projList = await projRes.json().catch(() => []);
      if (!projRes.ok || !Array.isArray(projList)) {
        return NextResponse.json(
          { error: 'Sentry rejected this Auth Token. Generate a token with project:read & event:read at sentry.io/settings/account/api/auth-tokens/.' },
          { status: 400 }
        );
      }
      if (action === 'SENTRY_ONE_CLICK_CONNECT' && projectId) {
        const orgSlug = projList[0]?.organization?.slug || 'sentry-org';
        await upsertEncryptedProviderCredential({
          projectId,
          actorId: actor.id,
          category: 'SENTRY_MONITOR',
          toolName: `Sentry (${orgSlug})`,
          loginUrl: `https://${orgSlug}.sentry.io`,
          username: orgSlug,
          token,
          notesObj: {
            text: `Connected to Sentry organization "${orgSlug}" (${projList.length} projects)`,
            orgSlug,
          },
        });
        invalidateProjectsWorkspaceCache();
      }
      return NextResponse.json({
        success: true,
        connected: true,
        projects: projList.map((p: any) => ({
          id: String(p.id),
          slug: p.slug,
          name: p.name,
          orgSlug: p.organization?.slug || '',
          platform: p.platform || 'javascript',
        })),
      });
    }

    if (action === 'SENTRY_SYNC_ISSUES_TO_BUGS') {
      const projectId = String(body.projectId || '');
      const orgSlug = String(body.orgSlug || '').trim();
      const projectSlug = String(body.projectSlug || '').trim();
      const saved = await resolveProjectProviderToken(projectId, 'SENTRY_MONITOR');
      if (!saved.token || !orgSlug || !projectSlug) {
        return NextResponse.json({ error: 'Connected Sentry account and selected Sentry project are required.' }, { status: 400 });
      }
      const issuesRes = await fetch(
        `https://sentry.io/api/0/projects/${encodeURIComponent(orgSlug)}/${encodeURIComponent(projectSlug)}/issues/?query=is:unresolved&limit=10`,
        { headers: { Authorization: `Bearer ${saved.token}` } }
      );
      const issuesList = await issuesRes.json().catch(() => []);
      if (!issuesRes.ok || !Array.isArray(issuesList)) {
        return NextResponse.json({ error: 'Unable to fetch unresolved issues from Sentry API.' }, { status: 400 });
      }
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      const createdBugs: string[] = [];
      if (body.importAsBugs && proj) {
        for (const iss of issuesList.slice(0, 5)) {
          const title = `[SENTRY ${iss.shortId || ''}] ${iss.title}`;
          const exists = await prisma.projectWorkItem.findFirst({
            where: { projectId: proj.id, title },
          });
          if (!exists) {
            let seq = (await prisma.projectWorkItem.count()) + 1;
            let itemKey = `BEMS-${seq}`;
            while (await prisma.projectWorkItem.findUnique({ where: { itemKey }, select: { id: true } })) {
              seq += 1;
              itemKey = `BEMS-${seq}`;
            }
            await prisma.projectWorkItem.create({
              data: {
                itemKey,
                projectId: proj.id,
                organizationId: proj.organizationId,
                itemType: 'BUG',
                title,
                description: `**Sentry Issue:** ${iss.permalink || ''}\n**Culprit:** ${iss.culprit || ''}\n**Events:** ${iss.count || 1} occurrences`,
                status: 'TODO',
                priority: 'URGENT',
                severity: 'CRITICAL',
                reporterId: actor.id,
              },
            });
            createdBugs.push(itemKey);
          }
        }
        if (createdBugs.length > 0) invalidateProjectsWorkspaceCache();
      }
      return NextResponse.json({
        success: true,
        issues: issuesList.map((i: any) => ({
          id: i.id,
          shortId: i.shortId,
          title: i.title,
          culprit: i.culprit,
          count: i.count,
          level: i.level,
          permalink: i.permalink,
          lastSeen: i.lastSeen,
        })),
        createdBugs,
      });
    }

    if (action === 'GITHUB_SYNC_TELEMETRY') {
      const projectId = String(body.projectId || '');
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      if (!proj) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
      const parsed = parseGitHubOwnerRepo(body.githubRepoUrl || proj.githubRepoUrl);
      if (!parsed) {
        return NextResponse.json(
          { error: 'Valid GitHub repository URL (e.g. https://github.com/owner/repo) is required.' },
          { status: 400 }
        );
      }
      const token = await resolveProjectGitHubToken(projectId);
      const { owner, repo } = parsed;
      const [repoInfo, branchesRes, commitsRes, pullsRes, actionsRes] = await Promise.all([
        ghFetch(`/repos/${owner}/${repo}`, token),
        ghFetch(`/repos/${owner}/${repo}/branches?per_page=15`, token),
        ghFetch(`/repos/${owner}/${repo}/commits?per_page=12`, token),
        ghFetch(`/repos/${owner}/${repo}/pulls?state=all&per_page=10`, token),
        ghFetch(`/repos/${owner}/${repo}/actions/runs?per_page=8`, token),
      ]);

      if (!repoInfo.ok) {
        return NextResponse.json(
          {
            error:
              repoInfo.data?.message ||
              `Unable to reach GitHub repo ${owner}/${repo}. If this is a private repo, store a GitHub Personal Access Token (PAT) in the Admin Vault under category GITHUB.`,
            authenticated: Boolean(token),
          },
          { status: 400 }
        );
      }

      const commits = Array.isArray(commitsRes.data)
        ? commitsRes.data.map((c: any) => ({
            sha: String(c.sha || '').slice(0, 7),
            fullSha: c.sha,
            message: c.commit?.message || '',
            author: c.commit?.author?.name || c.author?.login || 'Developer',
            date: c.commit?.author?.date,
            url: c.html_url,
            linkedKeys: (String(c.commit?.message || '').match(/BEMS-\d+/gi) || []).map((k: string) =>
              k.toUpperCase()
            ),
          }))
        : [];

      // Auto-link any commit mentioning BEMS-XXX to activity log if requested
      if (body.autoAdvanceIssues && commits.length > 0) {
        for (const c of commits) {
          for (const key of c.linkedKeys) {
            const wi = await prisma.projectWorkItem.findUnique({ where: { itemKey: key } });
            if (wi && wi.projectId === projectId) {
              const isDoneMsg = /\b(fix|fixes|fixed|close|closes|closed|resolve|resolves|resolved)\b/i.test(c.message);
              const nextSt = isDoneMsg ? 'DONE' : wi.status === 'TODO' || wi.status === 'BACKLOG' ? 'IN_PROGRESS' : wi.status;
              if (nextSt !== wi.status) {
                await prisma.projectWorkItem.update({
                  where: { id: wi.id },
                  data: { status: nextSt, completedAt: nextSt === 'DONE' ? new Date() : wi.completedAt },
                });
              }
            }
          }
        }
      }

      return NextResponse.json({
        success: true,
        authenticated: Boolean(token),
        repo: {
          fullName: repoInfo.data.full_name,
          defaultBranch: repoInfo.data.default_branch,
          private: repoInfo.data.private,
          stars: repoInfo.data.stargazers_count,
          openIssues: repoInfo.data.open_issues_count,
          htmlUrl: repoInfo.data.html_url,
          pushedAt: repoInfo.data.pushed_at,
        },
        branches: Array.isArray(branchesRes.data)
          ? branchesRes.data.map((b: any) => ({
              name: b.name,
              sha: String(b.commit?.sha || '').slice(0, 7),
              protected: Boolean(b.protected),
            }))
          : [],
        commits,
        pulls: Array.isArray(pullsRes.data)
          ? pullsRes.data.map((pr: any) => ({
              number: pr.number,
              title: pr.title,
              state: pr.merged_at ? 'MERGED' : String(pr.state || '').toUpperCase(),
              user: pr.user?.login || 'Author',
              head: pr.head?.ref,
              base: pr.base?.ref,
              url: pr.html_url,
              createdAt: pr.created_at,
              linkedKeys: (String(`${pr.title} ${pr.head?.ref || ''}`).match(/BEMS-\d+/gi) || []).map((k: string) =>
                k.toUpperCase()
              ),
            }))
          : [],
        workflowRuns: Array.isArray(actionsRes.data?.workflow_runs)
          ? actionsRes.data.workflow_runs.map((r: any) => ({
              id: r.id,
              name: r.name,
              status: r.status,
              conclusion: r.conclusion,
              branch: r.head_branch,
              sha: String(r.head_sha || '').slice(0, 7),
              url: r.html_url,
              createdAt: r.created_at,
            }))
          : [],
      });
    }

    if (action === 'GITHUB_CREATE_BRANCH') {
      const projectId = String(body.projectId || '');
      const branchName = String(body.branchName || '').trim().replace(/\s+/g, '-');
      const baseBranch = String(body.baseBranch || 'main').trim();
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      const parsed = parseGitHubOwnerRepo(proj?.githubRepoUrl);
      if (!proj || !parsed || !branchName) {
        return NextResponse.json({ error: 'Connected GitHub repo and branchName are required.' }, { status: 400 });
      }
      const token = await resolveProjectGitHubToken(projectId);
      if (!token) {
        return NextResponse.json(
          { error: 'Store a GitHub Personal Access Token (with repo write scope) in the Admin Vault under category GITHUB to create branches on GitHub.' },
          { status: 400 }
        );
      }
      const refRes = await ghFetch(`/repos/${parsed.owner}/${parsed.repo}/git/ref/heads/${baseBranch}`, token);
      if (!refRes.ok || !refRes.data?.object?.sha) {
        return NextResponse.json({ error: `Could not resolve base branch "${baseBranch}" on GitHub.` }, { status: 400 });
      }
      const createRes = await ghFetch(`/repos/${parsed.owner}/${parsed.repo}/git/refs`, token, {
        method: 'POST',
        body: JSON.stringify({
          ref: `refs/heads/${branchName}`,
          sha: refRes.data.object.sha,
        }),
      });
      if (!createRes.ok) {
        return NextResponse.json({ error: createRes.data?.message || 'Failed to create branch on GitHub.' }, { status: 400 });
      }
      if (body.workItemId) {
        await prisma.projectWorkItem.update({
          where: { id: String(body.workItemId) },
          data: { status: 'IN_PROGRESS' },
        });
      }
      return NextResponse.json({ success: true, branchName, sha: refRes.data.object.sha });
    }

    if (action === 'GITHUB_CREATE_PR') {
      const projectId = String(body.projectId || '');
      const title = String(body.title || '').trim();
      const head = String(body.head || '').trim();
      const base = String(body.base || 'main').trim();
      const prBody = String(body.body || '');
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      const parsed = parseGitHubOwnerRepo(proj?.githubRepoUrl);
      if (!proj || !parsed || !title || !head) {
        return NextResponse.json({ error: 'Connected GitHub repo, PR title, and head branch are required.' }, { status: 400 });
      }
      const token = await resolveProjectGitHubToken(projectId);
      if (!token) {
        return NextResponse.json(
          { error: 'Store a GitHub Personal Access Token in the Admin Vault under category GITHUB to open Pull Requests.' },
          { status: 400 }
        );
      }
      const prRes = await ghFetch(`/repos/${parsed.owner}/${parsed.repo}/pulls`, token, {
        method: 'POST',
        body: JSON.stringify({ title, head, base, body: prBody }),
      });
      if (!prRes.ok) {
        return NextResponse.json({ error: prRes.data?.message || 'Failed to open Pull Request on GitHub.' }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        pr: {
          number: prRes.data.number,
          title: prRes.data.title,
          url: prRes.data.html_url,
        },
      });
    }

    if (action === 'GITHUB_MERGE_PR') {
      const projectId = String(body.projectId || '');
      const pullNumber = Number(body.pullNumber || 0);
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      const parsed = parseGitHubOwnerRepo(proj?.githubRepoUrl);
      if (!proj || !parsed || !pullNumber) {
        return NextResponse.json({ error: 'Connected GitHub repo and pullNumber are required.' }, { status: 400 });
      }
      const token = await resolveProjectGitHubToken(projectId);
      if (!token) {
        return NextResponse.json({ error: 'GitHub PAT in Admin Vault is required to merge Pull Requests.' }, { status: 400 });
      }
      const mergeRes = await ghFetch(`/repos/${parsed.owner}/${parsed.repo}/pulls/${pullNumber}/merge`, token, {
        method: 'PUT',
        body: JSON.stringify({ merge_method: body.mergeMethod || 'squash' }),
      });
      if (!mergeRes.ok) {
        return NextResponse.json({ error: mergeRes.data?.message || 'Failed to merge Pull Request.' }, { status: 400 });
      }
      return NextResponse.json({ success: true, merged: true, sha: mergeRes.data.sha });
    }

    if (action === 'GITHUB_CREATE_RELEASE_TAG') {
      const projectId = String(body.projectId || '');
      const tagName = String(body.tagName || '').trim();
      const name = String(body.name || tagName).trim();
      const releaseNotes = String(body.releaseNotes || '');
      const targetCommitish = String(body.targetCommitish || 'main');
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      const parsed = parseGitHubOwnerRepo(proj?.githubRepoUrl);
      if (!proj || !parsed || !tagName) {
        return NextResponse.json({ error: 'Connected GitHub repo and tagName are required.' }, { status: 400 });
      }
      const token = await resolveProjectGitHubToken(projectId);
      if (!token) {
        return NextResponse.json({ error: 'GitHub PAT in Admin Vault is required to publish GitHub Releases.' }, { status: 400 });
      }
      const relRes = await ghFetch(`/repos/${parsed.owner}/${parsed.repo}/releases`, token, {
        method: 'POST',
        body: JSON.stringify({
          tag_name: tagName,
          target_commitish: targetCommitish,
          name,
          body: releaseNotes,
          draft: false,
          prerelease: false,
        }),
      });
      if (!relRes.ok) {
        return NextResponse.json({ error: relRes.data?.message || 'Failed to publish release on GitHub.' }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        githubReleaseUrl: relRes.data.html_url,
      });
    }

    if (action === 'GITHUB_TRIGGER_WORKFLOW') {
      const projectId = String(body.projectId || '');
      const workflowFile = String(body.workflowFile || 'deploy.yml').trim();
      const ref = String(body.ref || 'main').trim();
      const proj = await prisma.project.findUnique({ where: { id: projectId } });
      const parsed = parseGitHubOwnerRepo(proj?.githubRepoUrl);
      if (!proj || !parsed || !workflowFile) {
        return NextResponse.json({ error: 'Connected GitHub repo and workflowFile are required.' }, { status: 400 });
      }
      const token = await resolveProjectGitHubToken(projectId);
      if (!token) {
        return NextResponse.json({ error: 'GitHub PAT in Admin Vault is required to trigger GitHub Actions workflows.' }, { status: 400 });
      }
      const wfRes = await ghFetch(
        `/repos/${parsed.owner}/${parsed.repo}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({ ref, inputs: body.inputs || {} }),
        }
      );
      if (!wfRes.ok && wfRes.status !== 204) {
        return NextResponse.json(
          { error: wfRes.data?.message || `Failed to dispatch workflow ${workflowFile}.` },
          { status: 400 }
        );
      }
      return NextResponse.json({ success: true, dispatched: true, workflowFile, ref });
    }

    if (action === 'GITHUB_WEBHOOK_EVENT') {
      const projectCode = String(body.projectCode || '').trim();
      const message = String(body.message || body.commitMessage || '');
      const prState = String(body.prState || '').toUpperCase();
      const keys = (message.match(/BEMS-\d+/gi) || []).map((k) => k.toUpperCase());
      const updatedKeys: string[] = [];
      for (const itemKey of keys) {
        const wi = await prisma.projectWorkItem.findUnique({ where: { itemKey } });
        if (!wi) continue;
        const nextStatus =
          prState === 'MERGED' || /\b(fix|fixes|close|closes|resolve|resolves)\b/i.test(message)
            ? 'DONE'
            : prState === 'OPEN'
            ? 'IN_REVIEW'
            : 'IN_PROGRESS';
        await prisma.projectWorkItem.update({
          where: { id: wi.id },
          data: { status: nextStatus, completedAt: nextStatus === 'DONE' ? new Date() : wi.completedAt },
        });
        updatedKeys.push(`${itemKey} → ${nextStatus}`);
      }
      return NextResponse.json({ success: true, projectCode, updatedKeys });
    }

    if (action === 'GITHUB_START_DEVICE_FLOW') {
      const clientId = String(body.clientId || process.env.GITHUB_CLIENT_ID || 'Ov23liBemsErpGitHubApp').trim();
      const res = await fetch('https://github.com/login/device/code', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: clientId, scope: 'repo workflow read:org' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.device_code) {
        return NextResponse.json({
          success: false,
          fallbackPopupUrl:
            'https://github.com/settings/tokens/new?description=BEMS%20ERP%20Project%20Integration&scopes=repo,workflow,read:org,admin:repo_hook',
          error:
            data.error_description ||
            'Opening GitHub 1-Click Scoped Authorization window (pre-filled with repo, workflow & webhook permissions).',
        });
      }
      return NextResponse.json({
        success: true,
        clientId,
        deviceCode: data.device_code,
        userCode: data.user_code,
        verificationUri: data.verification_uri || 'https://github.com/login/device',
        interval: data.interval || 5,
      });
    }

    if (action === 'GITHUB_POLL_DEVICE_FLOW') {
      const projectId = String(body.projectId || '');
      const clientId = String(body.clientId || process.env.GITHUB_CLIENT_ID || '').trim();
      const deviceCode = String(body.deviceCode || '').trim();
      if (!projectId || !clientId || !deviceCode) {
        return NextResponse.json({ error: 'projectId, clientId and deviceCode are required.' }, { status: 400 });
      }
      const res = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          device_code: deviceCode,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.access_token) {
        const userRes = await ghFetch('/user', data.access_token);
        const ghLogin = userRes.data?.login || 'github-oauth-user';
        const enc = encryptCredentialSecret(String(data.access_token));
        await prisma.projectCredentialEntry.create({
          data: {
            projectId,
            employeeId: actor.id,
            toolName: `GitHub Account (@${ghLogin})`,
            category: 'GITHUB',
            environment: 'PROD',
            loginUrl: userRes.data?.html_url || 'https://github.com',
            username: ghLogin,
            encryptedSecret: enc.encryptedSecret,
            iv: enc.iv,
            authTag: enc.authTag,
            notes: JSON.stringify({
              text: 'Connected via 1-Click GitHub OAuth Device Flow',
              authType: 'OAUTH_DEVICE_FLOW',
            }),
          },
        });
        return NextResponse.json({ success: true, connected: true, username: ghLogin });
      }
      return NextResponse.json({
        success: true,
        connected: false,
        pending: data.error === 'authorization_pending' || data.error === 'slow_down',
        error: data.error_description || data.error,
      });
    }

    if (action === 'GITHUB_ONE_CLICK_CONNECT') {
      const projectId = String(body.projectId || '');
      const token = String(body.token || '').trim();
      if (!projectId || !token) {
        return NextResponse.json({ error: 'projectId and GitHub token are required.' }, { status: 400 });
      }
      const userRes = await ghFetch('/user', token);
      if (!userRes.ok || !userRes.data?.login) {
        return NextResponse.json(
          { error: 'GitHub rejected this token. Please ensure it is a valid GitHub token.' },
          { status: 400 }
        );
      }
      const ghLogin = String(userRes.data.login);
      const enc = encryptCredentialSecret(token);
      await prisma.projectCredentialEntry.create({
        data: {
          projectId,
          employeeId: actor.id,
          toolName: `GitHub Account (@${ghLogin})`,
          category: 'GITHUB',
          environment: 'PROD',
          loginUrl: userRes.data.html_url || 'https://github.com',
          username: ghLogin,
          encryptedSecret: enc.encryptedSecret,
          iv: enc.iv,
          authTag: enc.authTag,
          notes: JSON.stringify({
            text: `Authenticated as @${ghLogin} (${userRes.data.name || ghLogin})`,
            authType: 'GITHUB_OAUTH_TOKEN',
          }),
        },
      });
      const reposRes = await ghFetch('/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator,organization_member', token);
      const repos = Array.isArray(reposRes.data)
        ? reposRes.data.map((r: any) => ({
            id: r.id,
            fullName: r.full_name,
            htmlUrl: r.html_url,
            defaultBranch: r.default_branch || 'main',
            private: Boolean(r.private),
            updatedAt: r.updated_at,
          }))
        : [];
      return NextResponse.json({
        success: true,
        username: ghLogin,
        avatarUrl: userRes.data.avatar_url,
        repos,
      });
    }

    if (action === 'GITHUB_LIST_ACCOUNT_REPOS') {
      const projectId = String(body.projectId || '');
      const token = await resolveProjectGitHubToken(projectId);
      const orgName = String(body.orgName || 'bemsfarmsltd').trim();
      if (token) {
        const [userRes, reposRes] = await Promise.all([
          ghFetch('/user', token),
          ghFetch('/user/repos?sort=updated&per_page=60&affiliation=owner,collaborator,organization_member', token),
        ]);
        const repos = Array.isArray(reposRes.data)
          ? reposRes.data.map((r: any) => ({
              id: r.id,
              fullName: r.full_name,
              htmlUrl: r.html_url,
              defaultBranch: r.default_branch || 'main',
              private: Boolean(r.private),
              updatedAt: r.updated_at,
            }))
          : [];
        return NextResponse.json({
          success: true,
          authenticated: true,
          username: userRes.data?.login || null,
          repos,
        });
      }
      // Fallback: list public repos for the org/user so dropdown works out-of-the-box even before token auth
      const pubRes = await ghFetch(`/users/${encodeURIComponent(orgName)}/repos?sort=updated&per_page=40`, null);
      const repos = Array.isArray(pubRes.data)
        ? pubRes.data.map((r: any) => ({
            id: r.id,
            fullName: r.full_name,
            htmlUrl: r.html_url,
            defaultBranch: r.default_branch || 'main',
            private: Boolean(r.private),
            updatedAt: r.updated_at,
          }))
        : [];
      return NextResponse.json({
        success: true,
        authenticated: false,
        orgName,
        repos,
      });
    }

    if (action === 'GITHUB_BIND_REPO_AND_WEBHOOK') {
      const projectId = String(body.projectId || '');
      const repoUrl = String(body.githubRepoUrl || '').trim();
      const defaultBranch = String(body.githubBranch || 'main').trim();
      if (!projectId || !repoUrl) {
        return NextResponse.json({ error: 'projectId and githubRepoUrl are required.' }, { status: 400 });
      }
      const updated = await prisma.project.update({
        where: { id: projectId },
        data: {
          githubRepoUrl: repoUrl,
          githubBranch: defaultBranch,
          githubSyncEnabled: true,
        },
      });
      let webhookInstalled = false;
      let webhookNote = 'Repository bound to project.';
      const parsed = parseGitHubOwnerRepo(repoUrl);
      const token = await resolveProjectGitHubToken(projectId);
      if (parsed && token && body.installWebhook !== false) {
        const hookUrl = String(body.webhookTargetUrl || 'https://bemserp.work/api/projects');
        const hookRes = await ghFetch(`/repos/${parsed.owner}/${parsed.repo}/hooks`, token, {
          method: 'POST',
          body: JSON.stringify({
            name: 'web',
            active: true,
            events: ['push', 'pull_request', 'release'],
            config: {
              url: hookUrl,
              content_type: 'json',
              insecure_ssl: '0',
            },
          }),
        });
        webhookInstalled = hookRes.ok;
        webhookNote = hookRes.ok
          ? 'Repository bound & GitHub Webhook automatically installed on repository!'
          : `Repository bound! (${hookRes.data?.message || 'Webhook already exists or requires admin:repo_hook scope'})`;
      }
      return NextResponse.json(serializeBigInt({
        success: true,
        project: updated,
        webhookInstalled,
        webhookNote,
      }));
    }

    if (action === 'SAVE_PROJECT_AS_TEMPLATE') {
      const projectId = String(body.projectId || '');
      const templateName = String(body.templateName || '').trim();
      if (!projectId) return NextResponse.json({ error: 'projectId is required.' }, { status: 400 });

      const src = await prisma.project.findUnique({
        where: { id: projectId },
        include: {
          workflow: true,
          subProjects: { select: { title: true, projectType: true, methodology: true, description: true } },
          milestones: { select: { title: true, description: true, deliverablesSummary: true, weightPercent: true } },
          sprints: { select: { name: true, goal: true, capacityPoints: true } },
          workItems: {
            where: { parentId: null },
            orderBy: { createdAt: 'asc' },
            take: 60,
            include: { subtasks: { select: { title: true, itemType: true, priority: true } } },
          },
          documents: { select: { title: true, category: true, contentMarkdown: true } },
          testCases: { select: { title: true, suiteName: true, steps: true, expectedResult: true } },
          members: { select: { projectRole: true, raciRole: true, allocationPercent: true } },
        },
      });
      if (!src) return NextResponse.json({ error: 'Source project not found.' }, { status: 404 });

      const blueprintPayload = {
        kind: 'FULL_PROJECT_SYSTEM_TEMPLATE',
        sourceProjectCode: src.projectCode,
        sourceProjectTitle: src.title,
        methodology: src.methodology,
        projectType: src.projectType,
        priority: src.priority,
        description: body.description ? String(body.description).trim() : src.description,
        objectives: src.objectives,
        deliverablesSummary: src.deliverablesSummary,
        workflowStatusesJson: src.workflow?.statusesJson || null,
        subProjects: src.subProjects.map((sp) => ({
          title: sp.title,
          projectType: sp.projectType,
          methodology: sp.methodology,
          description: sp.description,
        })),
        milestones: src.milestones.map((m) => ({
          title: m.title,
          description: m.description,
          deliverablesSummary: m.deliverablesSummary,
          weightPercent: m.weightPercent,
        })),
        sprints: src.sprints.map((s) => ({
          name: s.name,
          goal: s.goal,
          capacityPoints: s.capacityPoints,
        })),
        workItems: src.workItems.map((w) => ({
          title: w.title,
          itemType: w.itemType,
          priority: w.priority,
          status: w.status === 'DONE' ? 'TODO' : w.status,
          storyPoints: w.storyPoints,
          estimatedHours: w.estimatedHours,
          description: w.description,
          acceptanceCriteria: w.acceptanceCriteria,
          customFieldsJson: w.customFieldsJson,
          subtasks: (w.subtasks || []).map((st) => st.title),
        })),
        documents: src.documents.map((d) => ({
          title: d.title,
          category: d.category,
          contentMarkdown: d.contentMarkdown,
        })),
        testCases: src.testCases.map((tc) => ({
          title: tc.title,
          suiteName: tc.suiteName,
          steps: tc.steps,
          expectedResult: tc.expectedResult,
        })),
        raciRoles: src.members.map((m) => ({
          projectRole: m.projectRole,
          raciRole: m.raciRole,
          allocationPercent: m.allocationPercent,
        })),
      };

      const saved = await prisma.projectIssueTemplate.create({
        data: {
          organizationId: src.organizationId,
          name: templateName || `${src.title} (${src.methodology} System Blueprint)`,
          projectType: `FULL_PROJECT::${src.projectType}::${src.methodology}`,
          defaultPriority: src.priority || 'HIGH',
          defaultLabelsJson: JSON.stringify({
            methodology: src.methodology,
            projectType: src.projectType,
            subProjectsCount: blueprintPayload.subProjects.length,
            milestonesCount: blueprintPayload.milestones.length,
            sprintsCount: blueprintPayload.sprints.length,
            workItemsCount: blueprintPayload.workItems.length,
            documentsCount: blueprintPayload.documents.length,
            testCasesCount: blueprintPayload.testCases.length,
          }),
          subtasksJson: JSON.stringify(blueprintPayload),
          createdById: actor.id,
        },
      });
      return NextResponse.json({ success: true, template: saved });
    }

    if (action === 'CLONE_PROJECT_FROM_TEMPLATE') {
      const templateId = String(body.templateId || '');
      const title = String(body.title || '').trim();
      const organizationId = String(body.organizationId || defaultOrgId);
      if (!templateId || !title) {
        return NextResponse.json({ error: 'Template and new project title are required.' }, { status: 400 });
      }
      const tplRow = await prisma.projectIssueTemplate.findUnique({ where: { id: templateId } });
      if (!tplRow) return NextResponse.json({ error: 'Saved project template not found.' }, { status: 404 });

      let bp: any = {};
      try {
        bp = JSON.parse(tplRow.subtasksJson || '{}');
      } catch {}

      let seq = (await prisma.project.count({ where: { parentProjectId: null } })) + 1;
      let projectCode = `BEMS-PM-${String(seq).padStart(3, '0')}`;
      while (await prisma.project.findUnique({ where: { projectCode }, select: { id: true } })) {
        seq += 1;
        projectCode = `BEMS-PM-${String(seq).padStart(3, '0')}`;
      }

      let workflowId: string | null = null;
      if (bp.workflowStatusesJson) {
        const wf = await prisma.projectWorkflow.create({
          data: {
            organizationId,
            name: `${title} Workflow`,
            statusesJson: String(bp.workflowStatusesJson),
            transitionsJson: '{}',
          },
        });
        workflowId = wf.id;
      }

      const proposedBudgetMinor = BigInt(Math.round(Math.max(0, Number(body.proposedBudget || 0)) * 100));
      const todayIso = new Date().toISOString().split('T')[0];
      const next30Iso = new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];

      const newProj = await prisma.project.create({
        data: {
          projectCode,
          organizationId,
          portfolioId: body.portfolioId ? String(body.portfolioId) : null,
          workflowId,
          title,
          description: body.description ? String(body.description).trim() : bp.description || null,
          objectives: bp.objectives || null,
          deliverablesSummary: bp.deliverablesSummary || null,
          projectType: String(bp.projectType || 'SOFTWARE'),
          methodology: String(bp.methodology || 'SCRUM'),
          status: 'ACTIVE',
          priority: String(body.priority || bp.priority || 'HIGH'),
          healthStatus: 'ON_TRACK',
          managerId: actor.id,
          teamLeadId: body.teamLeadId ? String(body.teamLeadId) : actor.id,
          startDate: body.startDate ? String(body.startDate) : todayIso,
          targetDate: body.targetDate ? String(body.targetDate) : next30Iso,
          baselineStartDate: body.startDate ? String(body.startDate) : todayIso,
          baselineTargetDate: body.targetDate ? String(body.targetDate) : next30Iso,
          proposedBudgetMinor,
          approvedBudgetMinor: proposedBudgetMinor,
          createdById: actor.id,
        },
      });

      await prisma.projectMember.create({
        data: {
          projectId: newProj.id,
          employeeId: body.teamLeadId ? String(body.teamLeadId) : actor.id,
          projectRole: 'TEAM_LEAD',
          raciRole: 'A',
          allocationPercent: 100,
        },
      });

      // 1. Clone Sub-Projects structure with dotted hierarchical codes
      if (Array.isArray(bp.subProjects)) {
        let subIdx = 1;
        for (const sp of bp.subProjects) {
          const subCode = `${projectCode}.${subIdx}`;
          subIdx += 1;
          await prisma.project.create({
            data: {
              projectCode: subCode,
              organizationId,
              portfolioId: newProj.portfolioId,
              parentProjectId: newProj.id,
              title: `${title} — ${sp.title}`,
              description: sp.description || null,
              projectType: sp.projectType || newProj.projectType,
              methodology: sp.methodology || newProj.methodology,
              status: 'ACTIVE',
              priority: newProj.priority,
              managerId: actor.id,
              teamLeadId: newProj.teamLeadId,
              startDate: newProj.startDate,
              targetDate: newProj.targetDate,
              createdById: actor.id,
            },
          });
        }
      }

      // 2. Clone Milestones / Stage Gates
      if (Array.isArray(bp.milestones)) {
        for (const m of bp.milestones) {
          await prisma.projectMilestone.create({
            data: {
              projectId: newProj.id,
              title: m.title,
              description: m.description || null,
              deliverablesSummary: m.deliverablesSummary || null,
              weightPercent: Number(m.weightPercent || 25),
              dueDate: newProj.targetDate,
              ownerId: actor.id,
            },
          });
        }
      }

      // 3. Clone Sprints / Cycles
      let firstSprintId: string | null = null;
      if (Array.isArray(bp.sprints)) {
        for (let i = 0; i < bp.sprints.length; i++) {
          const sp = bp.sprints[i];
          const createdSp = await prisma.projectSprint.create({
            data: {
              organizationId,
              projectId: newProj.id,
              cycleNumber: i + 1,
              name: sp.name || `Sprint ${i + 1}`,
              goal: sp.goal || null,
              startDate: todayIso,
              endDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
              capacityPoints: Number(sp.capacityPoints || 40),
              status: i === 0 ? 'ACTIVE' : 'PLANNED',
            },
          });
          if (i === 0) firstSprintId = createdSp.id;
        }
      }

      // 4. Clone Work Items, User Stories & Subtasks
      if (Array.isArray(bp.workItems)) {
        let wiSeq = (await prisma.projectWorkItem.count()) + 101;
        for (const w of bp.workItems) {
          let itemKey = `BEMS-${wiSeq}`;
          while (await prisma.projectWorkItem.findUnique({ where: { itemKey }, select: { id: true } })) {
            wiSeq += 1;
            itemKey = `BEMS-${wiSeq}`;
          }
          wiSeq += 1;
          const parentItem = await prisma.projectWorkItem.create({
            data: {
              itemKey,
              projectId: newProj.id,
              organizationId,
              sprintId: firstSprintId,
              itemType: w.itemType || 'STORY',
              title: w.title,
              description: w.description || null,
              acceptanceCriteria: w.acceptanceCriteria || null,
              customFieldsJson: w.customFieldsJson || null,
              status: 'TODO',
              priority: w.priority || 'MEDIUM',
              storyPoints: w.storyPoints ?? 3,
              estimatedHours: w.estimatedHours ?? null,
              reporterId: actor.id,
            },
          });
          if (Array.isArray(w.subtasks)) {
            for (const subTitle of w.subtasks) {
              let subKey = `BEMS-${wiSeq}`;
              while (await prisma.projectWorkItem.findUnique({ where: { itemKey: subKey }, select: { id: true } })) {
                wiSeq += 1;
                subKey = `BEMS-${wiSeq}`;
              }
              wiSeq += 1;
              await prisma.projectWorkItem.create({
                data: {
                  itemKey: subKey,
                  projectId: newProj.id,
                  organizationId,
                  parentId: parentItem.id,
                  itemType: 'SUBTASK',
                  title: String(subTitle),
                  status: 'TODO',
                  priority: w.priority || 'MEDIUM',
                  reporterId: actor.id,
                },
              });
            }
          }
        }
      }

      // 5. Clone Document / PRD / Runbook Templates
      if (Array.isArray(bp.documents)) {
        for (const d of bp.documents) {
          await prisma.projectDocument.create({
            data: {
              projectId: newProj.id,
              title: String(d.title || 'Project Spec').replace(bp.sourceProjectTitle || '', title),
              category: d.category || 'PRD_14',
              contentMarkdown: d.contentMarkdown || '',
              approvalStatus: 'DRAFT',
              authorId: actor.id,
            },
          });
        }
      }

      // 6. Clone QA Test Suite
      if (Array.isArray(bp.testCases)) {
        for (const tc of bp.testCases) {
          await prisma.projectTestCase.create({
            data: {
              projectId: newProj.id,
              title: tc.title,
              suiteName: tc.suiteName || 'Regression',
              steps: tc.steps || '1. Run verification',
              expectedResult: tc.expectedResult || 'Pass',
              lastRunStatus: 'NOT_RUN',
            },
          });
        }
      }

      return NextResponse.json(serializeBigInt({ success: true, project: newProj }));
    }

    return NextResponse.json({ error: 'Unsupported project action.' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/projects error:', error);
    return NextResponse.json({ error: 'Failed to process project action.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    invalidateProjectsWorkspaceCache();
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, allowedSubIds } = ctx;

    const body = await req.json();
    const id = String(body.id || '');
    if (!id) return NextResponse.json({ error: 'Project id is required.' }, { status: 400 });

    const patchPermBlock = enforceCustomAdminProjectPatch(actor, body);
    if (patchPermBlock) return patchPermBlock;

    const existing = await prisma.project.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
    if (!isFullExecutive && !allowedSubIds.includes(existing.organizationId)) {
      return NextResponse.json({ error: 'Forbidden: project is outside your authorized subsidiary scope.' }, { status: 403 });
    }

    const updated = await prisma.project.update({
      where: { id },
      data: {
        title: body.title !== undefined ? String(body.title).trim() : existing.title,
        methodology: body.methodology !== undefined ? String(body.methodology).toUpperCase() : existing.methodology,
        status: body.status !== undefined ? String(body.status) : existing.status,
        healthStatus: body.healthStatus !== undefined ? String(body.healthStatus) : existing.healthStatus,
        healthUpdateAt: body.healthStatus !== undefined ? new Date() : existing.healthUpdateAt,
        priority: body.priority !== undefined ? String(body.priority) : existing.priority,
        startDate: body.startDate !== undefined ? (body.startDate ? String(body.startDate) : null) : existing.startDate,
        targetDate: body.targetDate !== undefined ? (body.targetDate ? String(body.targetDate) : null) : existing.targetDate,
        managerId: body.managerId !== undefined ? (body.managerId ? String(body.managerId) : null) : existing.managerId,
        teamLeadId: body.teamLeadId !== undefined ? (body.teamLeadId ? String(body.teamLeadId) : null) : existing.teamLeadId,
        parentProjectId:
          body.parentProjectId !== undefined
            ? body.parentProjectId && body.parentProjectId !== id
              ? String(body.parentProjectId)
              : null
            : existing.parentProjectId,
        githubRepoUrl:
          body.githubRepoUrl !== undefined
            ? body.githubRepoUrl
              ? String(body.githubRepoUrl).trim()
              : null
            : existing.githubRepoUrl,
        githubBranch:
          body.githubBranch !== undefined
            ? body.githubBranch
              ? String(body.githubBranch).trim()
              : 'main'
            : existing.githubBranch,
        githubSyncEnabled:
          body.githubSyncEnabled !== undefined
            ? Boolean(body.githubSyncEnabled)
            : existing.githubSyncEnabled,
        teamId: body.teamId !== undefined ? (body.teamId ? String(body.teamId) : null) : existing.teamId,
        progressPercent:
          body.progressPercent !== undefined
            ? Math.min(100, Math.max(0, Number(body.progressPercent)))
            : existing.progressPercent,
        version: { increment: 1 },
      },
    });

    if (body.healthSummary) {
      await prisma.projectStatusUpdate.create({
        data: {
          projectId: id,
          authorId: actor.id,
          healthStatus: updated.healthStatus,
          summary: String(body.healthSummary).trim(),
        },
      });
    }

    await logProjectAudit({
      actorId: actor.id,
      actorName: actor.legalName,
      actorRole: actor.role,
      groupId: existing.organizationId,
      subsidiaryId: existing.organizationId,
      targetType: 'PROJECT',
      targetId: id,
      action: 'PROJECT_UPDATED',
      metadata: { projectCode: existing.projectCode, status: updated.status, healthStatus: updated.healthStatus },
    });

    return NextResponse.json(serializeBigInt({ success: true, project: updated }));
  } catch (error) {
    console.error('PATCH /api/projects error:', error);
    return NextResponse.json({ error: 'Failed to update project.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, allowedSubIds } = ctx;

    if (!canActorDeleteProject(actor)) {
      return NextResponse.json(
        { error: 'Permission denied: you do not have the "Delete Projects & Sub-Projects" permission.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '');
    if (!id) return NextResponse.json({ error: 'Project id is required.' }, { status: 400 });

    const existing = await prisma.project.findFirst({
      where: { id, organizationId: { in: allowedSubIds } },
    });
    if (!existing) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });

    invalidateProjectsWorkspaceCache();
    await prisma.project.delete({ where: { id } });

    await logProjectAudit({
      actorId: actor.id,
      actorName: actor.legalName,
      actorRole: actor.role,
      groupId: existing.organizationId,
      subsidiaryId: existing.organizationId,
      targetType: 'PROJECT',
      targetId: id,
      action: 'PROJECT_DELETED',
      metadata: { projectCode: existing.projectCode },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/projects error:', error);
    return NextResponse.json({ error: 'Failed to delete project.' }, { status: 500 });
  }
}
