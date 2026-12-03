import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolveProjectContext, logProjectAudit } from '@/lib/projectRouteHelper';
import {
  encryptCredentialSecret,
  decryptCredentialSecret,
  canRevealProjectCredential,
} from '@/lib/credentialVault';
import {
  canActorRevealVaultCredentials,
  enforceCustomAdminProjectAction,
} from '@/lib/projects/project-permissions';
import { invalidateProjectsWorkspaceCache } from '../route';

export async function POST(req: Request) {
  try {
    invalidateProjectsWorkspaceCache();
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, isExecutive, allowedSubIds, defaultOrgId } = ctx;

    const body = await req.json();
    const action = String(body.action || 'SUBMIT_HANDOVER');
    const projectId = String(body.projectId || '');
    if (!projectId) return NextResponse.json({ error: 'projectId is required.' }, { status: 400 });

    const scopedProject = await prisma.project.findFirst({
      where: {
        id: projectId,
        ...(isFullExecutive ? {} : { organizationId: { in: allowedSubIds } }),
      },
      select: { id: true, teamLeadId: true, organizationId: true },
    });
    if (!scopedProject) {
      return NextResponse.json({ error: 'Project not found or outside your subsidiary scope.' }, { status: 404 });
    }

    if (action === 'VERIFY_HANDOVER') {
      const verifyBlock = enforceCustomAdminProjectAction(actor, 'handover_vault', 'manage_handover', 'Verify / Complete Staff Handover');
      if (verifyBlock) return verifyBlock;
      const handoverId = String(body.handoverId || '');
      if (!handoverId) return NextResponse.json({ error: 'handoverId is required.' }, { status: 400 });
      if (!isExecutive && scopedProject.teamLeadId !== actor.id) {
        return NextResponse.json(
          { error: 'Only GMD, Super Admin, or the Project Team Lead can verify staff handovers.' },
          { status: 403 }
        );
      }
      const existingHandover = await prisma.projectStaffHandover.findFirst({
        where: { id: handoverId, projectId: scopedProject.id },
        select: { id: true },
      });
      if (!existingHandover) {
        return NextResponse.json({ error: 'Handover record not found for this project.' }, { status: 404 });
      }
      const handover = await prisma.projectStaffHandover.update({
        where: { id: handoverId },
        data: { submissionStatus: 'VERIFIED', verifiedById: actor.id, verifiedAt: new Date() },
      });
      return NextResponse.json({ success: true, handover });
    }

    const submitHandoverBlock = enforceCustomAdminProjectAction(actor, 'handover_vault', 'manage_handover', 'Verify / Complete Staff Handover');
    if (submitHandoverBlock) return submitHandoverBlock;

    const employeeId = body.employeeId && isExecutive ? String(body.employeeId) : actor.id;
    const technologiesUsedJson = Array.isArray(body.technologies)
      ? JSON.stringify(body.technologies)
      : body.technologiesUsedJson
      ? String(body.technologiesUsedJson)
      : '[]';

    const handover = await prisma.projectStaffHandover.upsert({
      where: { projectId_employeeId: { projectId, employeeId } },
      update: {
        docTitle: body.docTitle ? String(body.docTitle).trim() : null,
        docUrl: body.docUrl ? String(body.docUrl).trim() : null,
        docSummary: body.docSummary ? String(body.docSummary).trim() : null,
        technologiesUsedJson,
        submissionStatus: 'SUBMITTED',
        submittedAt: new Date(),
      },
      create: {
        projectId,
        employeeId,
        docTitle: body.docTitle ? String(body.docTitle).trim() : null,
        docUrl: body.docUrl ? String(body.docUrl).trim() : null,
        docSummary: body.docSummary ? String(body.docSummary).trim() : null,
        technologiesUsedJson,
        submissionStatus: 'SUBMITTED',
        submittedAt: new Date(),
      },
      include: {
        employee: { select: { id: true, legalName: true, employeeNumber: true, jobTitle: true } },
      },
    });

    await logProjectAudit({
      actorId: actor.id,
      actorName: actor.legalName,
      actorRole: actor.role,
      groupId: defaultOrgId,
      targetType: 'PROJECT_HANDOVER',
      targetId: handover.id,
      action: 'STAFF_HANDOVER_SUBMITTED',
      metadata: { projectId, employeeId, docTitle: handover.docTitle },
    });

    return NextResponse.json({ success: true, handover });
  } catch (error) {
    console.error('POST /api/projects/handover error:', error);
    return NextResponse.json({ error: 'Failed to submit project handover.' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    invalidateProjectsWorkspaceCache();
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, allowedSubIds, defaultOrgId } = ctx;

    const body = await req.json();
    const credBlock = enforceCustomAdminProjectAction(actor, 'handover_vault', 'add_edit_credentials', 'Add / Rotate Vault Credentials');
    if (credBlock) return credBlock;
    if (body.connectToFinance && Number(body.costNgn || 0) > 0) {
      const pushBlock = enforceCustomAdminProjectAction(actor, 'handover_vault', 'push_subscription_finance', 'Push Subscriptions to Finance Recurring');
      if (pushBlock) return pushBlock;
    }
    const projectId = String(body.projectId || '');
    const toolName = String(body.toolName || '').trim();
    const username = String(body.username || 'system-account').trim();
    const secret = String(body.secret || 'no-secret-stored');
    if (!projectId || !toolName) {
      return NextResponse.json(
        { error: 'projectId and toolName are required.' },
        { status: 400 }
      );
    }

    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        ...(isFullExecutive ? {} : { organizationId: { in: allowedSubIds } }),
      },
    });
    if (!project) return NextResponse.json({ error: 'Project not found or outside your subsidiary scope.' }, { status: 404 });

    const costNgn = Number(body.costNgn || 0);
    const billingCycle = body.billingCycle ? String(body.billingCycle).toUpperCase() : null;
    const renewalDate = body.renewalDate ? String(body.renewalDate) : null;
    const authType = body.authType ? String(body.authType) : 'PASSWORD_2FA';

    let expenditureRequestNumber: string | null = null;
    if (body.connectToFinance && costNgn > 0) {
      const count = await prisma.expenditureRequest.count();
      expenditureRequestNumber = `REQ-${new Date().getFullYear()}-${String(count + 1001).padStart(4, '0')}`;
      await prisma.expenditureRequest.create({
        data: {
          requestNumber: expenditureRequestNumber,
          groupId: project.organizationId,
          subsidiaryId: project.organizationId,
          requestedById: actor.id,
          projectId: project.id,
          requestType: 'ORDINARY',
          category: 'TECHNOLOGY_SUBSCRIPTION',
          amountMinor: BigInt(Math.round(costNgn * 100)),
          currency: project.currency || 'NGN',
          title: `[Tool/Cloud Subscription] ${toolName} (${billingCycle || 'MONTHLY'})`,
          justification: `Project ${project.projectCode} (${project.title}) tool/infrastructure subscription for ${toolName} (${body.environment || 'PROD'}). ${body.notes || ''}`.trim(),
          deliverable: `Active ${toolName} subscription & license for ${project.projectCode}${renewalDate ? ` (Renewal: ${renewalDate})` : ''}`,
          neededBy: renewalDate ? new Date(renewalDate) : new Date(Date.now() + 3 * 86400000),
          approvalStatus: 'SUBMITTED',
        },
      });
    }

    const structuredNotes = JSON.stringify({
      text: body.notes ? String(body.notes).trim() : '',
      authType,
      billingCycle,
      costNgn: costNgn > 0 ? costNgn : null,
      renewalDate,
      financeReqNumber: expenditureRequestNumber,
    });

    const encrypted = encryptCredentialSecret(secret);
    const entry = await prisma.projectCredentialEntry.create({
      data: {
        projectId,
        employeeId: actor.id,
        toolName,
        category: String(body.category || 'TECH_STACK'),
        environment: String(body.environment || 'PROD'),
        loginUrl: body.loginUrl ? String(body.loginUrl).trim() : null,
        username,
        encryptedSecret: encrypted.encryptedSecret,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        notes: structuredNotes,
      },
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
    });

    await logProjectAudit({
      actorId: actor.id,
      actorName: actor.legalName,
      actorRole: actor.role,
      groupId: defaultOrgId,
      targetType: 'PROJECT_CREDENTIAL',
      targetId: entry.id,
      action: 'CREDENTIAL_STORED',
      metadata: { projectId, toolName, category: entry.category },
    });

    return NextResponse.json({ success: true, entry });
  } catch (error) {
    console.error('PUT /api/projects/handover error:', error);
    return NextResponse.json({ error: 'Failed to store encrypted credential.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, allowedSubIds } = ctx;

    const body = await req.json();
    const action = String(body.action || 'REVEAL_SECRET');
    const credentialId = String(body.credentialId || '');
    if (!credentialId) return NextResponse.json({ error: 'credentialId is required.' }, { status: 400 });

    const entry = await prisma.projectCredentialEntry.findUnique({
      where: { id: credentialId },
      include: { project: { select: { id: true, projectCode: true, title: true, currency: true, teamLeadId: true, organizationId: true } } },
    });
    if (!entry) return NextResponse.json({ error: 'Credential entry not found.' }, { status: 404 });
    if (!isFullExecutive && !allowedSubIds.includes(entry.project.organizationId)) {
      return NextResponse.json({ error: 'Forbidden: credential belongs to a subsidiary outside your scope.' }, { status: 403 });
    }

    if (action === 'PUSH_SUBSCRIPTION_TO_FINANCE') {
      const pushBlock = enforceCustomAdminProjectAction(actor, 'handover_vault', 'push_subscription_finance', 'Push Subscriptions to Finance Recurring');
      if (pushBlock) return pushBlock;
      let parsed: any = {};
      try {
        parsed = entry.notes ? JSON.parse(entry.notes) : {};
      } catch {
        parsed = { text: entry.notes || '' };
      }
      const costNgn = Number(body.costNgn || parsed.costNgn || 0);
      if (costNgn <= 0) {
        return NextResponse.json({ error: 'Positive subscription cost (₦) is required to raise a Finance requisition.' }, { status: 400 });
      }
      const count = await prisma.expenditureRequest.count();
      const requestNumber = `REQ-${new Date().getFullYear()}-${String(count + 1001).padStart(4, '0')}`;
      await prisma.expenditureRequest.create({
        data: {
          requestNumber,
          groupId: entry.project.organizationId,
          subsidiaryId: entry.project.organizationId,
          requestedById: actor.id,
          projectId: entry.project.id,
          requestType: 'ORDINARY',
          category: 'TECHNOLOGY_SUBSCRIPTION',
          amountMinor: BigInt(Math.round(costNgn * 100)),
          currency: entry.project.currency || 'NGN',
          title: `[Tool/Cloud Subscription] ${entry.toolName} (${parsed.billingCycle || 'MONTHLY'})`,
          justification: `Project ${entry.project.projectCode} (${entry.project.title}) tool/subscription renewal for ${entry.toolName} (${entry.environment}).`,
          deliverable: `Active ${entry.toolName} subscription & license for ${entry.project.projectCode}`,
          neededBy: parsed.renewalDate ? new Date(parsed.renewalDate) : new Date(Date.now() + 3 * 86400000),
          approvalStatus: 'SUBMITTED',
        },
      });
      const nextNotes = JSON.stringify({ ...parsed, costNgn, financeReqNumber: requestNumber });
      await prisma.projectCredentialEntry.update({
        where: { id: entry.id },
        data: { notes: nextNotes },
      });
      invalidateProjectsWorkspaceCache();
      return NextResponse.json({ success: true, requestNumber });
    }

    const revealBlock = enforceCustomAdminProjectAction(actor, 'handover_vault', 'view_reveal_credentials', 'Reveal Encrypted Vault Credentials');
    if (revealBlock) return revealBlock;

    const allowed =
      canRevealProjectCredential({
        role: actor.role,
        actorId: actor.id,
        entryEmployeeId: entry.employeeId,
        projectTeamLeadId: entry.project.teamLeadId,
      }) || canActorRevealVaultCredentials(actor);
    if (!allowed) {
      return NextResponse.json(
        { error: 'Forbidden: only GMD, Super Admin, or Custom Admins with "Reveal Encrypted Vault Credentials" can reveal this secret.' },
        { status: 403 }
      );
    }

    const secret = decryptCredentialSecret({
      encryptedSecret: entry.encryptedSecret,
      iv: entry.iv,
      authTag: entry.authTag,
    });

    await logProjectAudit({
      actorId: actor.id,
      actorName: actor.legalName,
      actorRole: actor.role,
      groupId: entry.project.organizationId,
      subsidiaryId: entry.project.organizationId,
      targetType: 'PROJECT_CREDENTIAL',
      targetId: entry.id,
      action: 'CREDENTIAL_REVEALED',
      metadata: { toolName: entry.toolName, projectId: entry.projectId },
    });

    return NextResponse.json({ success: true, secret });
  } catch (error) {
    console.error('PATCH /api/projects/handover error:', error);
    return NextResponse.json({ error: 'Failed to decrypt credential.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    invalidateProjectsWorkspaceCache();
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, isExecutive, allowedSubIds } = ctx;
    const delBlock = enforceCustomAdminProjectAction(actor, 'handover_vault', 'delete_vault_attachments', 'Delete Vault Entries & Attachments');
    if (delBlock) return delBlock;

    const { searchParams } = new URL(req.url);
    const credentialId = String(searchParams.get('credentialId') || '');
    if (!credentialId) return NextResponse.json({ error: 'credentialId is required.' }, { status: 400 });

    const existing = await prisma.projectCredentialEntry.findUnique({
      where: { id: credentialId },
      include: { project: { select: { organizationId: true } } },
    });
    if (!existing) return NextResponse.json({ error: 'Credential entry not found.' }, { status: 404 });
    if (!isFullExecutive && !allowedSubIds.includes(existing.project.organizationId)) {
      return NextResponse.json({ error: 'Forbidden: credential belongs to a subsidiary outside your scope.' }, { status: 403 });
    }
    if (!isExecutive && existing.employeeId !== actor.id) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    await prisma.projectCredentialEntry.delete({ where: { id: credentialId } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/projects/handover error:', error);
    return NextResponse.json({ error: 'Failed to delete credential.' }, { status: 500 });
  }
}

