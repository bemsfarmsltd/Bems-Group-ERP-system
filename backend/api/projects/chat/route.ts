import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolveProjectContext } from '@/lib/projectRouteHelper';
import { enforceCustomAdminProjectAction } from '@/lib/projects/project-permissions';
import { invalidateProjectsWorkspaceCache } from '../route';

function parseMeta(raw?: string | null): Record<string, any> {
  if (!raw) return {};
  try {
    const p = JSON.parse(raw);
    return typeof p === 'object' && p !== null ? p : { text: String(raw) };
  } catch {
    return { text: String(raw) };
  }
}

async function verifyProjectAccess(
  projectId: string,
  actorId: string,
  isExecutive: boolean,
  isFullExecutive = true,
  allowedSubIds: string[] = []
) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      teamLead: { select: { id: true, legalName: true, jobTitle: true, role: true } },
      members: {
        include: {
          employee: { select: { id: true, legalName: true, jobTitle: true, role: true } },
        },
      },
    },
  });
  if (!project) return { error: NextResponse.json({ error: 'Project not found.' }, { status: 404 }) };
  if (!isFullExecutive && !allowedSubIds.includes(project.organizationId)) {
    return {
      error: NextResponse.json({ error: 'Forbidden: project belongs to a subsidiary outside your scope.' }, { status: 403 }),
    };
  }
  const isMember =
    isExecutive ||
    project.teamLeadId === actorId ||
    project.managerId === actorId ||
    project.members.some((m) => m.employeeId === actorId);
  if (!isMember) {
    return { error: NextResponse.json({ error: 'Forbidden: you are not assigned to this project.' }, { status: 403 }) };
  }
  return { project };
}

export async function GET(req: Request) {
  try {
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, isExecutive, allowedSubIds } = ctx;
    const readBlock = enforceCustomAdminProjectAction(actor, 'project_chat', 'view_chat', 'Read Project, Sub-Project & DM Chats');
    if (readBlock) return readBlock;

    const { searchParams } = new URL(req.url);
    const projectId = String(searchParams.get('projectId') || '');
    const requestedChannelId = String(searchParams.get('channelId') || '');
    if (!projectId) return NextResponse.json({ error: 'projectId is required.' }, { status: 400 });

    const access = await verifyProjectAccess(projectId, actor.id, isExecutive, isFullExecutive, allowedSubIds);
    if ('error' in access) return access.error;
    const { project } = access;

    // Fetch child sub-projects & all work items under this project (and its direct sub-projects)
    const subProjects = await prisma.project.findMany({
      where: { parentProjectId: projectId },
      orderBy: { createdAt: 'asc' },
      include: {
        teamLead: { select: { id: true, legalName: true, jobTitle: true } },
        members: { include: { employee: { select: { id: true, legalName: true, jobTitle: true } } } },
      },
    });

    const scopeProjectIds = [projectId, ...subProjects.map((sp) => sp.id)];
    const workItems = await prisma.projectWorkItem.findMany({
      where: { projectId: { in: scopeProjectIds } },
      orderBy: { createdAt: 'desc' },
      take: 80,
      include: {
        assignee: { select: { id: true, legalName: true, jobTitle: true } },
        reporter: { select: { id: true, legalName: true, jobTitle: true } },
        reviewer: { select: { id: true, legalName: true, jobTitle: true } },
      },
    });

    // 1. Ensure Core Project Channels exist
    const existingChannels = await prisma.projectChatChannel.findMany({
      where: { projectId },
      select: { slug: true },
    });
    const existingSlugs = new Set(existingChannels.map((c) => c.slug));

    const toCreate: Array<{
      projectId: string;
      slug: string;
      name: string;
      channelType: string;
      description: string;
      createdById: string;
    }> = [];

    const coreDefaults = [
      {
        slug: 'general',
        name: 'general',
        channelType: 'GENERAL',
        description: JSON.stringify({
          topic: `Project-wide updates, daily sync & decisions for ${project.projectCode} · ${project.title}`,
          scopeType: 'PROJECT',
          scopeId: project.id,
          canvasMarkdown: `# ${project.projectCode} · ${project.title} Channel Canvas\n\n- **Objective:** ${project.description || 'Core project execution & delivery'}\n- **Project Lead:** ${project.teamLead?.legalName || 'Assigned Lead'}\n- **Quick Runbook Checklist:**\n  - [x] Kickoff & Charter aligned\n  - [ ] Sprint & Milestone deliverables verified\n  - [ ] QA & Production Go-Live readiness signed off`,
        }),
      },
      {
        slug: 'announcements',
        name: 'announcements',
        channelType: 'ANNOUNCEMENTS',
        description: JSON.stringify({
          topic: 'Executive & Team Lead broadcasts, stage-gate sign-offs & release notices',
          scopeType: 'PROJECT',
          scopeId: project.id,
        }),
      },
      {
        slug: 'blockers-escalations',
        name: 'blockers-escalations',
        channelType: 'BLOCKERS',
        description: JSON.stringify({
          topic: 'Urgent blockers, SLA risks, incident war-room & leadership escalations',
          scopeType: 'PROJECT',
          scopeId: project.id,
        }),
      },
      {
        slug: 'handover-qa',
        name: 'handover-qa',
        channelType: 'HANDOVER',
        description: JSON.stringify({
          topic: 'Technical documentation, QA test runs & production release verification',
          scopeType: 'PROJECT',
          scopeId: project.id,
        }),
      },
      {
        slug: 'deployments-ci',
        name: 'deployments-ci',
        channelType: 'DEVOPS',
        description: JSON.stringify({
          topic: 'GitHub / GitLab commits, Pull Requests, Vercel builds & Sentry crash alerts',
          scopeType: 'PROJECT',
          scopeId: project.id,
        }),
      },
    ];

    for (const cd of coreDefaults) {
      if (!existingSlugs.has(cd.slug)) {
        toCreate.push({ projectId, ...cd, createdById: actor.id });
        existingSlugs.add(cd.slug);
      }
    }

    // 2. Auto-provision a dedicated Chat Loop Channel for every Sub-Project
    for (const sp of subProjects) {
      const spSlug = `subproject-${sp.projectCode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      if (!existingSlugs.has(spSlug)) {
        toCreate.push({
          projectId,
          slug: spSlug,
          name: `${sp.projectCode} · ${sp.title}`,
          channelType: 'SUBPROJECT_LOOP',
          description: JSON.stringify({
            topic: `Dedicated Sub-Project Loop for ${sp.projectCode} · ${sp.title} (${sp.methodology})`,
            scopeType: 'SUBPROJECT',
            subProjectId: sp.id,
            subProjectCode: sp.projectCode,
            subProjectTitle: sp.title,
            canvasMarkdown: `# Sub-Project Canvas: ${sp.projectCode} · ${sp.title}\n- **Methodology:** ${sp.methodology}\n- **Lead:** ${sp.teamLead?.legalName || 'Unassigned'}`,
          }),
          createdById: actor.id,
        });
        existingSlugs.add(spSlug);
      }
    }

    // 3. Auto-provision a dedicated Chat Loop Channel for every Issue / Task / Story / Bug
    for (const wi of workItems) {
      const wiSlug = `issue-${wi.itemKey.toLowerCase()}`;
      if (!existingSlugs.has(wiSlug)) {
        toCreate.push({
          projectId,
          slug: wiSlug,
          name: `${wi.itemKey} · ${wi.title.slice(0, 55)}`,
          channelType: 'ISSUE_LOOP',
          description: JSON.stringify({
            topic: `[${wi.itemType} · ${wi.priority}] ${wi.itemKey}: ${wi.title}`,
            scopeType: 'ISSUE',
            workItemId: wi.id,
            itemKey: wi.itemKey,
            itemType: wi.itemType,
            canvasMarkdown: `# Issue Loop Runbook: ${wi.itemKey}\n**${wi.title}**\n\n${wi.description || 'Track implementation notes, blockers, and QA verification for this issue here.'}`,
          }),
          createdById: actor.id,
        });
        existingSlugs.add(wiSlug);
      }
    }

    if (toCreate.length > 0) {
      await prisma.projectChatChannel.createMany({
        data: toCreate,
        skipDuplicates: true,
      });
    }

    const channels = await prisma.projectChatChannel.findMany({
      where: { projectId },
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { messages: true } } },
    });

    const activeChannel =
      (requestedChannelId && channels.find((c) => c.id === requestedChannelId)) ||
      channels.find((c) => c.slug === 'general') ||
      channels[0] ||
      null;

    const activeChannelId = activeChannel?.id || '';

    const messages = activeChannelId
      ? await prisma.projectChatMessage.findMany({
          where: { channelId: activeChannelId },
          orderBy: { createdAt: 'asc' },
          take: 300,
          include: {
            author: { select: { id: true, legalName: true, jobTitle: true, role: true } },
          },
        })
      : [];

    // Also fetch all message counts / mentions across project for Slack views (Threads, Mentions, Bookmarks, Files)
    const allProjectMessages = await prisma.projectChatMessage.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      take: 250,
      include: {
        author: { select: { id: true, legalName: true, jobTitle: true, role: true } },
        channel: { select: { id: true, name: true, slug: true, channelType: true } },
      },
    });

    // Build the Roster of "People Involved" for the active channel so user can send to "All Involved" or "Specific Person(s)"
    const participantMap = new Map<string, { id: string; legalName: string; jobTitle: string; badge: string }>();
    const addPerson = (emp: any, badge: string) => {
      if (!emp?.id) return;
      if (!participantMap.has(emp.id)) {
        participantMap.set(emp.id, {
          id: emp.id,
          legalName: emp.legalName || 'Teammate',
          jobTitle: emp.jobTitle || emp.role || 'Staff',
          badge,
        });
      }
    };

    const chanMeta = parseMeta(activeChannel?.description);

    if (activeChannel?.channelType === 'ISSUE_LOOP' && chanMeta.workItemId) {
      const wi = workItems.find((w) => w.id === chanMeta.workItemId);
      if (wi) {
        addPerson(wi.assignee, 'Assignee');
        addPerson(wi.reporter, 'Reporter');
        addPerson(wi.reviewer, 'Reviewer');
        // Include subtask assignees
        workItems
          .filter((sub) => sub.parentId === wi.id)
          .forEach((sub) => addPerson(sub.assignee, `Subtask (${sub.itemKey})`));
      }
      addPerson(project.teamLead, 'Project Lead');
      project.members.forEach((m) => addPerson(m.employee, m.projectRole || 'Project Member'));
    } else if (activeChannel?.channelType === 'SUBPROJECT_LOOP' && chanMeta.subProjectId) {
      const sp = subProjects.find((s) => s.id === chanMeta.subProjectId);
      if (sp) {
        addPerson(sp.teamLead, 'Sub-Project Lead');
        sp.members.forEach((m) => addPerson(m.employee, m.projectRole || 'Sub-Project Member'));
      }
      addPerson(project.teamLead, 'Parent Project Lead');
    } else if (activeChannel?.channelType === 'DIRECT_MESSAGE') {
      const participantIds: string[] = Array.isArray(chanMeta.participantIds) ? chanMeta.participantIds : [];
      for (const pid of participantIds) {
        const member = project.members.find((m) => m.employeeId === pid)?.employee;
        if (member) addPerson(member, 'Direct Message');
      }
    } else {
      addPerson(project.teamLead, 'Project Lead');
      project.members.forEach((m) => addPerson(m.employee, m.projectRole || 'Project Member'));
      subProjects.forEach((sp) => {
        addPerson(sp.teamLead, `${sp.projectCode} Lead`);
        sp.members.forEach((m) => addPerson(m.employee, `${sp.projectCode} Member`));
      });
    }

    // Ensure all company staff can also be messaged via 1-on-1 DM or added
    const allStaff = await prisma.employee.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, legalName: true, jobTitle: true, role: true },
      orderBy: { legalName: 'asc' },
      take: 100,
    });

    return NextResponse.json({
      success: true,
      channels,
      activeChannelId,
      messages,
      allProjectMessages,
      subProjects: subProjects.map((sp) => ({
        id: sp.id,
        projectCode: sp.projectCode,
        title: sp.title,
        methodology: sp.methodology,
        status: sp.status,
        teamLeadName: sp.teamLead?.legalName || null,
        membersCount: sp.members.length,
      })),
      workItems: workItems.map((wi) => ({
        id: wi.id,
        itemKey: wi.itemKey,
        title: wi.title,
        itemType: wi.itemType,
        status: wi.status,
        priority: wi.priority,
        projectId: wi.projectId,
        assigneeId: wi.assigneeId,
        assigneeName: wi.assignee?.legalName || null,
        reporterName: wi.reporter?.legalName || null,
      })),
      involvedParticipants: Array.from(participantMap.values()),
      allStaff,
    });
  } catch (error) {
    console.error('GET /api/projects/chat error:', error);
    return NextResponse.json({ error: 'Failed to load project chat.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, isExecutive, allowedSubIds } = ctx;

    const body = await req.json();
    const action = String(body.action || 'SEND_MESSAGE');

    const chatPermissionMap: Record<string, [string, string]> = {
      CREATE_CHANNEL: ['create_dept_channel', 'Create Department / Project Channels'],
      OPEN_OR_CREATE_DM: ['open_dm_issue_loop', 'Open DMs & Issue Discussion Loops'],
      OPEN_OR_CREATE_ISSUE_LOOP: ['open_dm_issue_loop', 'Open DMs & Issue Discussion Loops'],
      SAVE_CHANNEL_CANVAS: ['edit_channel_canvas', 'Edit Channel Canvas'],
      TOGGLE_HUDDLE: ['toggle_huddle', 'Start / End Channel Huddles'],
      EXECUTE_SLASH_COMMAND: ['run_slash_commands', 'Run /slash Commands & Vote in Polls'],
      VOTE_POLL: ['run_slash_commands', 'Run /slash Commands & Vote in Polls'],
      SEND_MESSAGE: ['post_message', 'Post & Edit Messages / Reactions'],
      EDIT_MESSAGE: ['post_message', 'Post & Edit Messages / Reactions'],
      TOGGLE_REACTION: ['post_message', 'Post & Edit Messages / Reactions'],
      TOGGLE_PIN: ['pin_message', 'Pin Announcements / Messages'],
    };
    const requiredChatPerm = chatPermissionMap[action];
    if (requiredChatPerm) {
      const chatBlock = enforceCustomAdminProjectAction(actor, 'project_chat', requiredChatPerm[0], requiredChatPerm[1]);
      if (chatBlock) return chatBlock;
    }

    if (action === 'CREATE_CHANNEL') {
      const projectId = String(body.projectId || '');
      const name = String(body.name || '').trim();
      if (!projectId || !name) {
        return NextResponse.json({ error: 'projectId and channel name are required.' }, { status: 400 });
      }
      const access = await verifyProjectAccess(projectId, actor.id, isExecutive, isFullExecutive, allowedSubIds);
      if ('error' in access) return access.error;

      const baseSlug =
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'channel';
      const slug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

      const channel = await prisma.projectChatChannel.create({
        data: {
          projectId,
          departmentId: body.departmentId ? String(body.departmentId) : null,
          channelType: String(body.channelType || 'DEPARTMENT'),
          slug,
          name,
          description: JSON.stringify({
            topic: body.description ? String(body.description).trim() : `Channel #${name}`,
            isPrivate: Boolean(body.isPrivate),
            scopeType: 'PROJECT',
            canvasMarkdown: `# #${name} Channel Canvas\n\nCollaborate on shared checklists, links, and decisions here.`,
          }),
          createdById: actor.id,
        },
      });
      return NextResponse.json({ success: true, channel });
    }

    // Open or create a 1-on-1 Direct Message loop with a specific person
    if (action === 'OPEN_OR_CREATE_DM') {
      const projectId = String(body.projectId || '');
      const targetEmployeeId = String(body.targetEmployeeId || '').trim();
      if (!projectId || !targetEmployeeId) {
        return NextResponse.json({ error: 'projectId and targetEmployeeId are required.' }, { status: 400 });
      }
      const dmAccess = await verifyProjectAccess(projectId, actor.id, isExecutive, isFullExecutive, allowedSubIds);
      if ('error' in dmAccess) return dmAccess.error;
      const targetEmp = await prisma.employee.findUnique({
        where: { id: targetEmployeeId },
        select: { id: true, legalName: true, jobTitle: true },
      });
      if (!targetEmp) return NextResponse.json({ error: 'Staff member not found.' }, { status: 404 });

      const pair = [actor.id, targetEmp.id].sort();
      const dmSlug = `dm-${pair[0].slice(0, 8)}-${pair[1].slice(0, 8)}`;

      let channel = await prisma.projectChatChannel.findUnique({
        where: { projectId_slug: { projectId, slug: dmSlug } },
      });
      if (!channel) {
        channel = await prisma.projectChatChannel.create({
          data: {
            projectId,
            channelType: 'DIRECT_MESSAGE',
            slug: dmSlug,
            name: targetEmp.id === actor.id ? `${actor.legalName} (Notes to Self)` : `${targetEmp.legalName}`,
            description: JSON.stringify({
              topic: `Direct Message between ${actor.legalName} and ${targetEmp.legalName}`,
              scopeType: 'DIRECT_MESSAGE',
              participantIds: pair,
              participantNames: [actor.legalName, targetEmp.legalName],
            }),
            createdById: actor.id,
          },
        });
      }
      return NextResponse.json({ success: true, channel });
    }

    // Open or create an Issue Loop channel for a specific work item
    if (action === 'OPEN_OR_CREATE_ISSUE_LOOP') {
      const projectId = String(body.projectId || '');
      const workItemId = String(body.workItemId || '').trim();
      const wiAccess = await verifyProjectAccess(projectId, actor.id, isExecutive, isFullExecutive, allowedSubIds);
      if ('error' in wiAccess) return wiAccess.error;
      const wi = await prisma.projectWorkItem.findUnique({ where: { id: workItemId } });
      if (!projectId || !wi) {
        return NextResponse.json({ error: 'Valid projectId and workItemId are required.' }, { status: 404 });
      }
      const wiSlug = `issue-${wi.itemKey.toLowerCase()}`;
      let channel = await prisma.projectChatChannel.findUnique({
        where: { projectId_slug: { projectId, slug: wiSlug } },
      });
      if (!channel) {
        channel = await prisma.projectChatChannel.create({
          data: {
            projectId,
            channelType: 'ISSUE_LOOP',
            slug: wiSlug,
            name: `${wi.itemKey} · ${wi.title.slice(0, 55)}`,
            description: JSON.stringify({
              topic: `[${wi.itemType} · ${wi.priority}] ${wi.itemKey}: ${wi.title}`,
              scopeType: 'ISSUE',
              workItemId: wi.id,
              itemKey: wi.itemKey,
              itemType: wi.itemType,
            }),
            createdById: actor.id,
          },
        });
      }
      return NextResponse.json({ success: true, channel });
    }

    // Save collaborative Slack Canvas for a channel
    if (action === 'SAVE_CHANNEL_CANVAS') {
      const channelId = String(body.channelId || '');
      const canvasMarkdown = String(body.canvasMarkdown || '');
      const topic = body.topic !== undefined ? String(body.topic) : undefined;
      const existing = await prisma.projectChatChannel.findUnique({
        where: { id: channelId },
        include: { project: { select: { organizationId: true } } },
      });
      if (!existing) return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
      if (!isFullExecutive && !allowedSubIds.includes(existing.project.organizationId)) {
        return NextResponse.json({ error: 'Forbidden: channel belongs to a subsidiary outside your scope.' }, { status: 403 });
      }
      const meta = parseMeta(existing.description);
      meta.canvasMarkdown = canvasMarkdown;
      if (topic !== undefined) meta.topic = topic;
      const updated = await prisma.projectChatChannel.update({
        where: { id: channelId },
        data: { description: JSON.stringify(meta) },
      });
      return NextResponse.json({ success: true, channel: updated });
    }

    // Start or end a Live Channel Huddle
    if (action === 'TOGGLE_HUDDLE') {
      const channelId = String(body.channelId || '');
      const active = Boolean(body.active);
      const existing = await prisma.projectChatChannel.findUnique({
        where: { id: channelId },
        include: { project: { select: { organizationId: true } } },
      });
      if (!existing) return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
      if (!isFullExecutive && !allowedSubIds.includes(existing.project.organizationId)) {
        return NextResponse.json({ error: 'Forbidden: channel belongs to a subsidiary outside your scope.' }, { status: 403 });
      }
      const meta = parseMeta(existing.description);
      meta.huddleActive = active;
      meta.huddleRoom = `bems-huddle-${existing.projectId.slice(0, 6)}-${existing.slug}`;
      meta.huddleStartedBy = active ? actor.legalName : null;
      meta.huddleStartedAt = active ? new Date().toISOString() : null;
      const updated = await prisma.projectChatChannel.update({
        where: { id: channelId },
        data: { description: JSON.stringify(meta) },
      });
      if (active) {
        await prisma.projectChatMessage.create({
          data: {
            projectId: existing.projectId,
            channelId: existing.id,
            authorId: actor.id,
            body: `🎧 **${actor.legalName}** started a Live Audio & Screen-Share Huddle in **#${existing.name}**. Click **Join Live Huddle** in the channel header to jump in!`,
            attachmentsJson: JSON.stringify([
              {
                assetKind: 'HUDDLE_CARD',
                roomName: meta.huddleRoom,
                startedBy: actor.legalName,
              },
            ]),
          },
        });
      }
      return NextResponse.json({ success: true, channel: updated });
    }

    // Execute Native ERP /Slash Commands (/task, /bug, /fund, /poll, /standup, /huddle)
    if (action === 'EXECUTE_SLASH_COMMAND') {
      const projectId = String(body.projectId || '');
      const channelId = String(body.channelId || '');
      const rawCommand = String(body.command || '').trim();
      const access = await verifyProjectAccess(projectId, actor.id, isExecutive, isFullExecutive, allowedSubIds);
      if ('error' in access) return access.error;
      const { project } = access;

      const [cmdWord, ...restTokens] = rawCommand.split(/\s+/);
      const cmd = cmdWord.toLowerCase();
      const argText = restTokens.join(' ').trim();

      if (cmd === '/task' || cmd === '/bug') {
        const isBug = cmd === '/bug';
        let priority = isBug ? 'URGENT' : 'HIGH';
        let title = argText || (isBug ? 'Production defect reported in chat' : 'New task created from chat');
        const firstToken = (restTokens[0] || '').toUpperCase();
        if (['URGENT', 'HIGH', 'MEDIUM', 'LOW'].includes(firstToken) && restTokens.length > 1) {
          priority = firstToken;
          title = restTokens.slice(1).join(' ').trim();
        }
        let seq = (await prisma.projectWorkItem.count()) + 101;
        let itemKey = `BEMS-${seq}`;
        while (await prisma.projectWorkItem.findUnique({ where: { itemKey }, select: { id: true } })) {
          seq += 1;
          itemKey = `BEMS-${seq}`;
        }
        const wi = await prisma.projectWorkItem.create({
          data: {
            itemKey,
            projectId: project.id,
            organizationId: project.organizationId,
            itemType: isBug ? 'BUG' : 'TASK',
            title,
            description: `Created via ${cmd} slash command in BEMS Slack by ${actor.legalName}.`,
            status: 'TODO',
            priority,
            severity: isBug ? 'CRITICAL' : null,
            assigneeId: body.assigneeId ? String(body.assigneeId) : actor.id,
            reporterId: actor.id,
          },
        });
        // Also auto-create its dedicated Issue Loop channel!
        const wiSlug = `issue-${wi.itemKey.toLowerCase()}`;
        await prisma.projectChatChannel
          .create({
            data: {
              projectId: project.id,
              channelType: 'ISSUE_LOOP',
              slug: wiSlug,
              name: `${wi.itemKey} · ${wi.title.slice(0, 55)}`,
              description: JSON.stringify({
                topic: `[${wi.itemType} · ${wi.priority}] ${wi.itemKey}: ${wi.title}`,
                scopeType: 'ISSUE',
                workItemId: wi.id,
                itemKey: wi.itemKey,
                itemType: wi.itemType,
              }),
              createdById: actor.id,
            },
          })
          .catch(() => null);

        const message = await prisma.projectChatMessage.create({
          data: {
            projectId: project.id,
            channelId,
            authorId: actor.id,
            body: `${isBug ? '🐞 **CRITICAL BUG CREATED**' : '⚡ **TASK CREATED**'} via \`${cmd}\`: **${wi.itemKey}** — ${wi.title}`,
            linkedWorkItemId: wi.id,
            attachmentsJson: JSON.stringify([
              {
                assetKind: 'ERP_WORK_ITEM_CARD',
                workItemId: wi.id,
                itemKey: wi.itemKey,
                itemType: wi.itemType,
                priority: wi.priority,
                status: wi.status,
                title: wi.title,
              },
            ]),
          },
          include: { author: { select: { id: true, legalName: true, jobTitle: true } } },
        });
        invalidateProjectsWorkspaceCache();
        return NextResponse.json({ success: true, message, workItem: wi });
      }

      if (cmd === '/fund') {
        // e.g. /fund 150000 Cloud Server & API Gateway Renewal
        const amountMatch = argText.match(/^(\d[\d,.]*)\s+(.+)$/);
        const amountNgn = amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : Number(body.amountNgn || 50000);
        const purpose = amountMatch ? amountMatch[2].trim() : argText || `Project requisition for ${project.title}`;
        const reqNumber = `REQ-CHAT-${Date.now().toString().slice(-6)}`;
        const exp = await prisma.expenditureRequest.create({
          data: {
            requestNumber: reqNumber,
            groupId: project.organizationId,
            subsidiaryId: project.organizationId,
            projectId: project.id,
            requestedById: actor.id,
            requestType: 'ORDINARY',
            title: `[${project.projectCode}] ${purpose}`,
            category: 'OPERATIONS',
            amountMinor: BigInt(Math.round(amountNgn * 100)),
            currency: 'NGN',
            justification: `Raised directly from BEMS Slack Chat in ${project.projectCode} by ${actor.legalName}.`,
            deliverable: purpose,
            neededBy: new Date(Date.now() + 3 * 86400000),
            approvalStatus: 'SUBMITTED',
          },
        });
        const message = await prisma.projectChatMessage.create({
          data: {
            projectId: project.id,
            channelId,
            authorId: actor.id,
            body: `💳 **PROJECT FUND REQUISITION RAISED** via \`/fund\`: **${exp.requestNumber}** — ₦${amountNgn.toLocaleString()} for *${purpose}*`,
            attachmentsJson: JSON.stringify([
              {
                assetKind: 'ERP_FINANCE_CARD',
                requestNumber: exp.requestNumber,
                amountNgn,
                purpose,
                status: 'PENDING_GMD',
              },
            ]),
          },
          include: { author: { select: { id: true, legalName: true, jobTitle: true } } },
        });
        invalidateProjectsWorkspaceCache();
        return NextResponse.json({ success: true, message });
      }

      if (cmd === '/poll') {
        // Parse quoted parts or lines or body.poll
        const quoted = Array.from(argText.matchAll(/"([^"]+)"/g)).map((m) => m[1]);
        const question = body.question || quoted[0] || argText || 'Team Decision Poll';
        const options: string[] =
          Array.isArray(body.options) && body.options.length >= 2
            ? body.options
            : quoted.length >= 3
            ? quoted.slice(1)
            : ['Approve & Proceed', 'Needs Revision', 'Discuss in Huddle'];

        const message = await prisma.projectChatMessage.create({
          data: {
            projectId: project.id,
            channelId,
            authorId: actor.id,
            body: `📊 **LIVE TEAM POLL:** ${question}`,
            attachmentsJson: JSON.stringify([
              {
                assetKind: 'ERP_POLL_CARD',
                question,
                options: options.map((opt, idx) => ({
                  id: `opt_${idx}`,
                  label: opt,
                  voterIds: [],
                  voterNames: [],
                })),
              },
            ]),
          },
          include: { author: { select: { id: true, legalName: true, jobTitle: true } } },
        });
        return NextResponse.json({ success: true, message });
      }

      if (cmd === '/standup') {
        const standupText =
          argText ||
          `**Yesterday:** Completed core implementation & sprint tasks\n**Today:** Advancing open issues & QA verification\n**Blockers:** None`;
        const message = await prisma.projectChatMessage.create({
          data: {
            projectId: project.id,
            channelId,
            authorId: actor.id,
            body: `🔥 **DAILY STANDUP CHECK-IN (${actor.legalName})**\n${standupText}`,
            attachmentsJson: JSON.stringify([
              {
                assetKind: 'ERP_STANDUP_CARD',
                authorName: actor.legalName,
                summary: standupText,
              },
            ]),
          },
          include: { author: { select: { id: true, legalName: true, jobTitle: true } } },
        });
        return NextResponse.json({ success: true, message });
      }
    }

    // Vote on an interactive poll card inside a message
    if (action === 'VOTE_POLL') {
      const messageId = String(body.messageId || '');
      const optionId = String(body.optionId || '');
      const existing = await prisma.projectChatMessage.findUnique({
        where: { id: messageId },
        include: { project: { select: { organizationId: true } } },
      });
      if (!existing) return NextResponse.json({ error: 'Poll message not found.' }, { status: 404 });
      if (!isFullExecutive && !allowedSubIds.includes(existing.project.organizationId)) {
        return NextResponse.json({ error: 'Forbidden: poll belongs to a subsidiary outside your scope.' }, { status: 403 });
      }

      let attachments: any[] = [];
      try {
        attachments = existing.attachmentsJson ? JSON.parse(existing.attachmentsJson) : [];
      } catch {}

      attachments = attachments.map((att) => {
        if (att.assetKind !== 'ERP_POLL_CARD' || !Array.isArray(att.options)) return att;
        return {
          ...att,
          options: att.options.map((opt: any) => {
            const voterIds: string[] = Array.isArray(opt.voterIds) ? opt.voterIds : [];
            const voterNames: string[] = Array.isArray(opt.voterNames) ? opt.voterNames : [];
            const hasVoted = voterIds.includes(actor.id);
            if (opt.id === optionId) {
              return {
                ...opt,
                voterIds: hasVoted ? voterIds.filter((id) => id !== actor.id) : [...voterIds, actor.id],
                voterNames: hasVoted
                  ? voterNames.filter((n) => n !== actor.legalName)
                  : [...voterNames, actor.legalName],
              };
            }
            return opt;
          }),
        };
      });

      const updated = await prisma.projectChatMessage.update({
        where: { id: messageId },
        data: { attachmentsJson: JSON.stringify(attachments) },
      });
      return NextResponse.json({ success: true, message: updated });
    }

    // Standard SEND_MESSAGE with Recipient Scope Targeting ('ALL_INVOLVED' vs 'SPECIFIC_PEOPLE')
    if (action === 'SEND_MESSAGE') {
      const projectId = String(body.projectId || '');
      const channelId = String(body.channelId || '');
      const text = String(body.body || '').trim();
      if (!projectId || !channelId || !text) {
        return NextResponse.json({ error: 'projectId, channelId, and message body are required.' }, { status: 400 });
      }
      const access = await verifyProjectAccess(projectId, actor.id, isExecutive, isFullExecutive, allowedSubIds);
      if ('error' in access) return access.error;

      // Check if message starts with a slash command!
      if (/^\/(task|bug|fund|poll|standup)\b/i.test(text) && !body.parentMessageId) {
        const cloneReq = new Request(req.url, {
          method: 'POST',
          headers: req.headers,
          body: JSON.stringify({
            action: 'EXECUTE_SLASH_COMMAND',
            projectId,
            channelId,
            command: text,
          }),
        });
        return POST(cloneReq);
      }

      const targetMode = String(body.targetMode || 'ALL_INVOLVED'); // 'ALL_INVOLVED' | 'SPECIFIC_PEOPLE'
      const targetPeople: Array<{ id: string; legalName: string }> = Array.isArray(body.targetPeople)
        ? body.targetPeople
        : [];
      const alsoSendDm = Boolean(body.alsoSendDm);

      const extraAttachments = Array.isArray(body.attachments) ? [...body.attachments] : [];
      if (targetMode === 'SPECIFIC_PEOPLE' && targetPeople.length > 0) {
        extraAttachments.push({
          assetKind: 'RECIPIENT_TARGET_BADGE',
          targetMode: 'SPECIFIC_PEOPLE',
          recipients: targetPeople,
        });
      } else if (body.scopeBroadcastLabel) {
        extraAttachments.push({
          assetKind: 'RECIPIENT_TARGET_BADGE',
          targetMode: 'ALL_INVOLVED',
          scopeLabel: String(body.scopeBroadcastLabel),
        });
      }

      const activeChan = await prisma.projectChatChannel.findUnique({ where: { id: channelId } });
      const chanMeta = parseMeta(activeChan?.description);
      const autoLinkedWorkItemId =
        body.linkedWorkItemId ||
        (activeChan?.channelType === 'ISSUE_LOOP' && chanMeta.workItemId ? String(chanMeta.workItemId) : null);

      const message = await prisma.projectChatMessage.create({
        data: {
          projectId,
          channelId,
          authorId: actor.id,
          parentMessageId: body.parentMessageId ? String(body.parentMessageId) : null,
          body: text,
          isAnnouncement: Boolean(body.isAnnouncement) && (isExecutive || access.project.teamLeadId === actor.id),
          linkedWorkItemId: body.parentMessageId ? null : autoLinkedWorkItemId,
          attachmentsJson: extraAttachments.length > 0 ? JSON.stringify(extraAttachments) : null,
        },
        include: {
          author: { select: { id: true, legalName: true, jobTitle: true } },
        },
      });

      // If user selected Specific People and opted to mirror directly to their 1-on-1 DM loop:
      if (targetMode === 'SPECIFIC_PEOPLE' && alsoSendDm && targetPeople.length > 0) {
        for (const person of targetPeople) {
          if (!person.id || person.id === actor.id) continue;
          const pair = [actor.id, person.id].sort();
          const dmSlug = `dm-${pair[0].slice(0, 8)}-${pair[1].slice(0, 8)}`;
          let dmChannel = await prisma.projectChatChannel.findUnique({
            where: { projectId_slug: { projectId, slug: dmSlug } },
          });
          if (!dmChannel) {
            dmChannel = await prisma.projectChatChannel.create({
              data: {
                projectId,
                channelType: 'DIRECT_MESSAGE',
                slug: dmSlug,
                name: person.legalName,
                description: JSON.stringify({
                  topic: `Direct Message between ${actor.legalName} and ${person.legalName}`,
                  scopeType: 'DIRECT_MESSAGE',
                  participantIds: pair,
                }),
                createdById: actor.id,
              },
            });
          }
          await prisma.projectChatMessage.create({
            data: {
              projectId,
              channelId: dmChannel.id,
              authorId: actor.id,
              body: `↪ *[Directed from #${activeChan?.name || 'Channel'}]* ${text}`,
              linkedWorkItemId: autoLinkedWorkItemId,
            },
          });
        }
      }

      return NextResponse.json({ success: true, message });
    }

    if (action === 'EDIT_MESSAGE') {
      const messageId = String(body.messageId || '');
      const newBody = String(body.body || '').trim();
      if (!messageId || !newBody) {
        return NextResponse.json({ error: 'messageId and new body are required.' }, { status: 400 });
      }
      const existing = await prisma.projectChatMessage.findUnique({
        where: { id: messageId },
        include: { project: { select: { organizationId: true } } },
      });
      if (!existing) return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
      if (!isFullExecutive && !allowedSubIds.includes(existing.project.organizationId)) {
        return NextResponse.json({ error: 'Forbidden: message belongs to a subsidiary outside your scope.' }, { status: 403 });
      }
      if (!isExecutive && existing.authorId !== actor.id) {
        return NextResponse.json({ error: 'You can only edit your own messages.' }, { status: 403 });
      }
      const updated = await prisma.projectChatMessage.update({
        where: { id: messageId },
        data: { body: newBody },
      });
      return NextResponse.json({ success: true, message: updated });
    }

    if (action === 'TOGGLE_REACTION') {
      const messageId = String(body.messageId || '');
      const emoji = String(body.emoji || '').trim();
      if (!messageId || !emoji) {
        return NextResponse.json({ error: 'messageId and emoji are required.' }, { status: 400 });
      }
      const existing = await prisma.projectChatMessage.findUnique({
        where: { id: messageId },
        include: { project: { select: { organizationId: true } } },
      });
      if (!existing) return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
      if (!isFullExecutive && !allowedSubIds.includes(existing.project.organizationId)) {
        return NextResponse.json({ error: 'Forbidden: message belongs to a subsidiary outside your scope.' }, { status: 403 });
      }

      let map: Record<string, string[]> = {};
      try {
        map = existing.reactionsJson ? JSON.parse(existing.reactionsJson) : {};
      } catch {}
      const list = Array.isArray(map[emoji]) ? map[emoji] : [];
      map[emoji] = list.includes(actor.id)
        ? list.filter((id) => id !== actor.id)
        : [...list, actor.id];

      const updated = await prisma.projectChatMessage.update({
        where: { id: messageId },
        data: { reactionsJson: JSON.stringify(map) },
      });
      return NextResponse.json({ success: true, message: updated });
    }

    if (action === 'TOGGLE_PIN') {
      const messageId = String(body.messageId || '');
      if (!messageId) return NextResponse.json({ error: 'messageId is required.' }, { status: 400 });
      const existing = await prisma.projectChatMessage.findUnique({
        where: { id: messageId },
        include: { project: { select: { teamLeadId: true, organizationId: true } } },
      });
      if (!existing) return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
      if (!isFullExecutive && !allowedSubIds.includes(existing.project.organizationId)) {
        return NextResponse.json({ error: 'Forbidden: message belongs to a subsidiary outside your scope.' }, { status: 403 });
      }
      if (!isExecutive && existing.project.teamLeadId !== actor.id) {
        return NextResponse.json({ error: 'Only Executives or Team Lead can pin messages.' }, { status: 403 });
      }
      const updated = await prisma.projectChatMessage.update({
        where: { id: messageId },
        data: { isPinned: !existing.isPinned },
      });
      return NextResponse.json({ success: true, message: updated });
    }

    return NextResponse.json({ error: 'Unsupported chat action.' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/projects/chat error:', error);
    return NextResponse.json({ error: 'Failed to process chat action.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, isExecutive, allowedSubIds } = ctx;
    const delBlock = enforceCustomAdminProjectAction(actor, 'project_chat', 'post_message', 'Post & Edit Messages / Reactions');
    if (delBlock) return delBlock;

    const { searchParams } = new URL(req.url);
    const messageId = String(searchParams.get('messageId') || '');
    if (!messageId) return NextResponse.json({ error: 'messageId is required.' }, { status: 400 });

    const existing = await prisma.projectChatMessage.findUnique({
      where: { id: messageId },
      include: { project: { select: { organizationId: true } } },
    });
    if (!existing) return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
    if (!isFullExecutive && !allowedSubIds.includes(existing.project.organizationId)) {
      return NextResponse.json({ error: 'Forbidden: message belongs to a subsidiary outside your scope.' }, { status: 403 });
    }
    if (!isExecutive && existing.authorId !== actor.id) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    await prisma.projectChatMessage.delete({ where: { id: messageId } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/projects/chat error:', error);
    return NextResponse.json({ error: 'Failed to delete message.' }, { status: 500 });
  }
}
