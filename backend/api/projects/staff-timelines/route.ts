import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolveProjectContext, logProjectAudit, serializeBigInt } from '@/lib/projectRouteHelper';
import { enforceCustomAdminProjectAction, hasProjectAction } from '@/lib/projects/project-permissions';
import { invalidateProjectsWorkspaceCache } from '../route';

function computeSlaStatus(targetDate?: string | null, completedAt?: Date | null): string {
  const today = new Date().toISOString().split('T')[0];
  if (completedAt) {
    const doneDay = completedAt.toISOString().split('T')[0];
    if (targetDate && doneDay > targetDate) return 'COMPLETED_LATE';
    return 'COMPLETED_ON_TIME';
  }
  if (!targetDate) return 'ON_TRACK';
  if (today > targetDate) return 'OVERDUE';
  const diffDays = Math.ceil((new Date(targetDate).getTime() - new Date(today).getTime()) / 86400000);
  if (diffDays <= 3) return 'AT_RISK';
  return 'ON_TRACK';
}

export async function POST(req: Request) {
  try {
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, isExecutive, allowedSubIds, defaultOrgId } = ctx;

    const body = await req.json();
    const projectId = String(body.projectId || '');
    const employeeId = String(body.employeeId || '');
    if (!projectId || !employeeId) {
      return NextResponse.json({ error: 'projectId and employeeId are required.' }, { status: 400 });
    }

    const assignBlock = enforceCustomAdminProjectAction(actor, 'staff_timelines', 'assign_staff_deadline', 'Assign Staff & Set Deadlines');
    if (assignBlock) return assignBlock;
    if (body.projectRole === 'TEAM_LEAD') {
      const leadBlock = enforceCustomAdminProjectAction(actor, 'projects', 'assign_team_lead', 'Assign Project Team Lead');
      if (leadBlock) return leadBlock;
    }

    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        ...(isFullExecutive ? {} : { organizationId: { in: allowedSubIds } }),
      },
      select: { id: true, teamLeadId: true },
    });
    if (!project) {
      return NextResponse.json({ error: 'Project not found or outside your subsidiary scope.' }, { status: 404 });
    }
    if (!isExecutive && project.teamLeadId !== actor.id) {
      return NextResponse.json(
        { error: 'Only GMD, Super Admin, or the Project Team Lead can assign staff timelines.' },
        { status: 403 }
      );
    }

    const assignedStartDate = body.assignedStartDate ? String(body.assignedStartDate) : new Date().toISOString().split('T')[0];
    const targetCompletionDate = body.targetCompletionDate ? String(body.targetCompletionDate) : null;
    const slaStatus = computeSlaStatus(targetCompletionDate, null);

    const member = await prisma.projectMember.upsert({
      where: { projectId_employeeId: { projectId, employeeId } },
      update: {
        projectRole: body.projectRole ? String(body.projectRole) : undefined,
        allocationPercent: body.allocationPercent !== undefined ? Number(body.allocationPercent) : undefined,
        assignedStartDate,
        targetCompletionDate,
        slaStatus,
      },
      create: {
        projectId,
        employeeId,
        projectRole: String(body.projectRole || 'PROJECT_MEMBER'),
        raciRole: body.projectRole === 'TEAM_LEAD' ? 'A' : 'R',
        allocationPercent: Math.min(100, Math.max(5, Number(body.allocationPercent || 100))),
        assignedStartDate,
        targetCompletionDate,
        slaStatus,
      },
      include: {
        employee: { select: { id: true, legalName: true, employeeNumber: true, jobTitle: true } },
      },
    });

    if (body.projectRole === 'TEAM_LEAD') {
      await prisma.project.update({
        where: { id: projectId },
        data: { teamLeadId: employeeId },
      });
    }

    await logProjectAudit({
      actorId: actor.id,
      actorName: actor.legalName,
      actorRole: actor.role,
      groupId: defaultOrgId,
      targetType: 'PROJECT_MEMBER',
      targetId: member.id,
      action: 'STAFF_TIMELINE_SET',
      metadata: { projectId, employeeId, targetCompletionDate, projectRole: member.projectRole },
    });

    return NextResponse.json(serializeBigInt({ success: true, member }));
  } catch (error) {
    console.error('POST /api/projects/staff-timelines error:', error);
    return NextResponse.json({ error: 'Failed to assign staff timeline.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await resolveProjectContext(req, true);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, isExecutive, allowedSubIds } = ctx;

    const body = await req.json();
    const action = String(body.action || 'UPDATE');

    if (action === 'UPDATE_PROJECT_SLA_POLICY') {
      const slaBlock = enforceCustomAdminProjectAction(actor, 'staff_timelines', 'manage_sla_policy', 'Configure Project SLA Policy');
      if (slaBlock) return slaBlock;
      if (!isExecutive && !hasProjectAction(actor, 'staff_timelines', 'manage_sla_policy')) {
        return NextResponse.json({ error: 'Only GMD, Super Admin, or authorized Custom Admins can configure SLA penalty policy.' }, { status: 403 });
      }
      const projectId = String(body.projectId || '');
      if (!projectId) return NextResponse.json({ error: 'projectId is required.' }, { status: 400 });
      const targetProject = await prisma.project.findFirst({
        where: {
          id: projectId,
          ...(isFullExecutive ? {} : { organizationId: { in: allowedSubIds } }),
        },
        select: { id: true },
      });
      if (!targetProject) {
        return NextResponse.json({ error: 'Project not found or outside your subsidiary scope.' }, { status: 404 });
      }
      const slaPenaltyPercent = Math.min(100, Math.max(0, Number(body.slaPenaltyPercent ?? 5)));
      const slaGraceDays = Math.min(60, Math.max(0, Math.round(Number(body.slaGraceDays ?? 1))));
      const updatedProject = await prisma.project.update({
        where: { id: targetProject.id },
        data: { slaPenaltyPercent, slaGraceDays },
        select: { id: true, slaPenaltyPercent: true, slaGraceDays: true },
      });
      invalidateProjectsWorkspaceCache();
      return NextResponse.json({ success: true, project: updatedProject });
    }

    if (action === 'APPLY_TASK_SLA_PENALTY') {
      const penBlock = enforceCustomAdminProjectAction(actor, 'staff_timelines', 'flag_payroll_penalty', 'Apply Task SLA / Payroll Deduction Penalty');
      if (penBlock) return penBlock;
      if (!isExecutive && !hasProjectAction(actor, 'staff_timelines', 'flag_payroll_penalty')) {
        return NextResponse.json({ error: 'Only GMD, Super Admin, or authorized Custom Admins can apply SLA salary penalties.' }, { status: 403 });
      }
      const workItemId = String(body.workItemId || '');
      if (!workItemId) return NextResponse.json({ error: 'workItemId is required.' }, { status: 400 });
      const item = await prisma.projectWorkItem.findFirst({
        where: { id: workItemId, project: { organizationId: { in: allowedSubIds } } },
        include: {
          project: true,
          assignee: { select: { id: true, legalName: true } },
        },
      });
      if (!item) return NextResponse.json({ error: 'Task not found.' }, { status: 404 });
      if (!item.assigneeId || !item.assignee) {
        return NextResponse.json({ error: 'Task has no assigned staff member.' }, { status: 400 });
      }

      const activeEmpAgreement = await prisma.employmentAgreement.findFirst({
        where: { employeeId: item.assigneeId, status: 'ACTIVE' },
        include: { compensations: { orderBy: { effectiveFrom: 'desc' }, take: 1 } },
      });
      const pct = Number(item.project.slaPenaltyPercent ?? 5);
      const baseSalaryMinor = BigInt(activeEmpAgreement?.compensations?.[0]?.grossMinor || 0);
      const defaultMinor = baseSalaryMinor > BigInt(0)
        ? BigInt(Math.round((Number(baseSalaryMinor) * pct) / 100))
        : BigInt(0);
      const amountMinor =
        body.deductionAmountNgn !== undefined && body.deductionAmountNgn !== ''
          ? BigInt(Math.max(0, Math.round(Number(body.deductionAmountNgn) * 100)))
          : defaultMinor;
      if (amountMinor <= BigInt(0)) {
        return NextResponse.json(
          { error: 'Deduction amount must be greater than 0 (staff salary or custom NGN amount required).' },
          { status: 400 }
        );
      }

      const reason = String(
        body.reason ||
          `Project SLA Penalty (${pct}%, grace ${item.project.slaGraceDays ?? 1}d) for ${item.itemKey}: ${item.title} (Due ${item.dueDate || 'N/A'})`
      ).trim();

      const adj = await prisma.payrollDeductionAdjustment.create({
        data: {
          organizationId: item.project.organizationId,
          employeeId: item.assigneeId,
          category: 'PROJECT_SLA_PENALTY',
          direction: 'DEDUCTION',
          amountMinor,
          reason,
          status: 'APPROVED',
          proposedById: actor.id,
          reviewedById: actor.id,
          reviewedAt: new Date(),
        },
      });

      const updatedItem = await prisma.projectWorkItem.update({
        where: { id: item.id },
        data: {
          slaPenaltyApplied: true,
          slaPenaltyMinor: amountMinor,
          deductionAdjustmentId: adj.id,
        },
      });

      const member = await prisma.projectMember.findUnique({
        where: { projectId_employeeId: { projectId: item.projectId, employeeId: item.assigneeId } },
      });
      if (member) {
        await prisma.projectMember.update({
          where: { id: member.id },
          data: {
            salaryDeductionFlagged: true,
            proposedDeductionMinor: BigInt(member.proposedDeductionMinor || 0) + amountMinor,
            performanceImpactNote: reason,
            deductionAdjustmentId: adj.id,
            slaStatus: 'OVERDUE',
          },
        });
      }

      await logProjectAudit({
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: item.project.organizationId,
        subsidiaryId: item.project.organizationId,
        targetType: 'PROJECT_WORK_ITEM',
        targetId: item.id,
        action: 'TASK_SLA_PENALTY_APPLIED',
        metadata: { itemKey: item.itemKey, employeeId: item.assigneeId, amountMinor: amountMinor.toString(), deductionAdjustmentId: adj.id },
      });
      invalidateProjectsWorkspaceCache();
      return NextResponse.json(serializeBigInt({ success: true, workItem: updatedItem, adjustment: adj }));
    }

    if (action === 'SUBMIT_TASK_EXCUSE') {
      const workItemId = String(body.workItemId || '');
      const excuseNote = String(body.excuseNote || '').trim();
      if (!workItemId || !excuseNote) {
        return NextResponse.json({ error: 'workItemId and excuseNote are required.' }, { status: 400 });
      }
      const item = await prisma.projectWorkItem.findFirst({
        where: { id: workItemId, project: { organizationId: { in: allowedSubIds } } },
        include: { project: true },
      });
      if (!item) return NextResponse.json({ error: 'Task not found.' }, { status: 404 });
      if (!isExecutive && item.assigneeId !== actor.id) {
        return NextResponse.json({ error: 'You can only submit an excuse for your own assigned task.' }, { status: 403 });
      }

      const updatedItem = await prisma.projectWorkItem.update({
        where: { id: item.id },
        data: {
          excuseNote,
          excuseSubmittedAt: new Date(),
          excuseStatus: 'PENDING',
        },
      });

      if (item.deductionAdjustmentId) {
        await prisma.payrollDeductionAdjustment.update({
          where: { id: item.deductionAdjustmentId },
          data: { status: 'DISPUTED', disputeNote: excuseNote },
        }).catch(() => {});
      }

      await logProjectAudit({
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: item.project.organizationId,
        subsidiaryId: item.project.organizationId,
        targetType: 'PROJECT_WORK_ITEM',
        targetId: item.id,
        action: 'TASK_EXCUSE_SUBMITTED',
        metadata: { itemKey: item.itemKey, excuseNote },
      });
      invalidateProjectsWorkspaceCache();
      return NextResponse.json(serializeBigInt({ success: true, workItem: updatedItem }));
    }

    if (action === 'REVIEW_TASK_EXCUSE') {
      const excuseBlock = enforceCustomAdminProjectAction(actor, 'staff_timelines', 'review_delay_excuse', 'Approve / Reject Delay Excuses');
      if (excuseBlock) return excuseBlock;
      if (!isExecutive && !hasProjectAction(actor, 'staff_timelines', 'review_delay_excuse')) {
        return NextResponse.json({ error: 'Only GMD, Super Admin, or authorized Custom Admins can approve or waive task excuses.' }, { status: 403 });
      }
      const workItemId = String(body.workItemId || '');
      const decision = String(body.decision || '').toUpperCase(); // WAIVE | REJECT
      const reviewNote = String(body.reviewNote || '').trim() || null;
      if (!workItemId || !['WAIVE', 'REJECT'].includes(decision)) {
        return NextResponse.json({ error: 'workItemId and decision (WAIVE or REJECT) are required.' }, { status: 400 });
      }
      const item = await prisma.projectWorkItem.findFirst({
        where: { id: workItemId, project: { organizationId: { in: allowedSubIds } } },
        include: { project: true },
      });
      if (!item) return NextResponse.json({ error: 'Task not found.' }, { status: 404 });

      const waived = decision === 'WAIVE';
      const updatedItem = await prisma.projectWorkItem.update({
        where: { id: item.id },
        data: {
          excuseStatus: waived ? 'APPROVED_WAIVED' : 'REJECTED',
          excuseReviewedById: actor.id,
          excuseReviewedAt: new Date(),
          excuseReviewNote: reviewNote,
          ...(waived ? { slaPenaltyApplied: false, slaPenaltyMinor: BigInt(0) } : {}),
        },
      });

      if (item.deductionAdjustmentId) {
        await prisma.payrollDeductionAdjustment.update({
          where: { id: item.deductionAdjustmentId },
          data: {
            status: waived ? 'REJECTED' : 'APPROVED',
            reviewedById: actor.id,
            reviewedAt: new Date(),
            disputeNote: reviewNote ? `${item.excuseNote || ''}\n[Admin Review]: ${reviewNote}`.trim() : item.excuseNote,
          },
        }).catch(() => {});
      }

      if (item.assigneeId) {
        const remaining = await prisma.projectWorkItem.findMany({
          where: { projectId: item.projectId, assigneeId: item.assigneeId, slaPenaltyApplied: true },
          select: { slaPenaltyMinor: true },
        });
        const totalMinor = remaining.reduce((s, r) => s + BigInt(r.slaPenaltyMinor || 0), BigInt(0));
        await prisma.projectMember.updateMany({
          where: { projectId: item.projectId, employeeId: item.assigneeId },
          data: {
            salaryDeductionFlagged: totalMinor > BigInt(0),
            proposedDeductionMinor: totalMinor,
          },
        });
      }

      await logProjectAudit({
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: item.project.organizationId,
        subsidiaryId: item.project.organizationId,
        targetType: 'PROJECT_WORK_ITEM',
        targetId: item.id,
        action: waived ? 'TASK_EXCUSE_WAIVED' : 'TASK_EXCUSE_REJECTED',
        metadata: { itemKey: item.itemKey, decision, reviewNote },
      });
      invalidateProjectsWorkspaceCache();
      return NextResponse.json(serializeBigInt({ success: true, workItem: updatedItem }));
    }

    const memberId = String(body.memberId || '');
    if (!memberId) return NextResponse.json({ error: 'memberId is required.' }, { status: 400 });

    const existing = await prisma.projectMember.findFirst({
      where: { id: memberId, project: { organizationId: { in: allowedSubIds } } },
      include: { project: true, employee: { select: { id: true, legalName: true } } },
    });
    if (!existing) return NextResponse.json({ error: 'Staff assignment not found.' }, { status: 404 });

    if (action === 'MARK_COMPLETED') {
      const markBlock = enforceCustomAdminProjectAction(actor, 'staff_timelines', 'mark_deliverable_complete', 'Mark Deliverables Completed');
      if (markBlock) return markBlock;
      if (!isExecutive && existing.employeeId !== actor.id && existing.project.teamLeadId !== actor.id) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
      }
      const now = new Date();
      const slaStatus = computeSlaStatus(existing.targetCompletionDate, now);
      const updated = await prisma.projectMember.update({
        where: { id: memberId },
        data: { completedAt: now, slaStatus },
      });
      return NextResponse.json(serializeBigInt({ success: true, member: updated }));
    }

    if (action === 'FLAG_DEDUCTION') {
      const flagBlock = enforceCustomAdminProjectAction(actor, 'staff_timelines', 'flag_payroll_penalty', 'Apply Task SLA / Payroll Deduction Penalty');
      if (flagBlock) return flagBlock;
      if (!isExecutive && !hasProjectAction(actor, 'staff_timelines', 'flag_payroll_penalty')) {
        return NextResponse.json(
          { error: 'Only GMD, Super Admin, or authorized Custom Admins can flag payroll deductions for missed project timelines.' },
          { status: 403 }
        );
      }
      const amountNgn = Math.max(0, Number(body.deductionAmountNgn || 0));
      const amountMinor = BigInt(Math.round(amountNgn * 100));
      const reason = String(
        body.reason ||
          `Project SLA / deadline breach on ${existing.project.projectCode} (${existing.project.title}). Target: ${existing.targetCompletionDate || 'N/A'}`
      ).trim();

      let deductionAdjustmentId = existing.deductionAdjustmentId;
      if (amountMinor > BigInt(0)) {
        const adj = await prisma.payrollDeductionAdjustment.create({
          data: {
            organizationId: existing.project.organizationId,
            employeeId: existing.employeeId,
            category: 'OTHER',
            direction: 'DEDUCTION',
            amountMinor,
            reason,
            status: 'PROPOSED',
            proposedById: actor.id,
          },
        });
        deductionAdjustmentId = adj.id;
      }

      const updated = await prisma.projectMember.update({
        where: { id: memberId },
        data: {
          salaryDeductionFlagged: true,
          proposedDeductionMinor: amountMinor,
          performanceImpactNote: reason,
          deductionAdjustmentId,
        },
      });

      await logProjectAudit({
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: existing.project.organizationId,
        subsidiaryId: existing.project.organizationId,
        targetType: 'PROJECT_MEMBER',
        targetId: memberId,
        action: 'SLA_DEDUCTION_FLAGGED',
        metadata: { employeeId: existing.employeeId, amountNgn, deductionAdjustmentId },
      });

      return NextResponse.json(serializeBigInt({ success: true, member: updated }));
    }

    const updateBlock = enforceCustomAdminProjectAction(actor, 'staff_timelines', 'assign_staff_deadline', 'Assign Staff & Set Deadlines');
    if (updateBlock) return updateBlock;

    const nextTarget =
      body.targetCompletionDate !== undefined
        ? body.targetCompletionDate
          ? String(body.targetCompletionDate)
          : null
        : existing.targetCompletionDate;
    const nextStart =
      body.assignedStartDate !== undefined
        ? body.assignedStartDate
          ? String(body.assignedStartDate)
          : null
        : existing.assignedStartDate;
    const slaStatus = computeSlaStatus(nextTarget, existing.completedAt);

    const updated = await prisma.projectMember.update({
      where: { id: memberId },
      data: {
        assignedStartDate: nextStart,
        targetCompletionDate: nextTarget,
        projectRole: body.projectRole !== undefined ? String(body.projectRole) : existing.projectRole,
        performanceImpactNote:
          body.performanceImpactNote !== undefined ? String(body.performanceImpactNote) : existing.performanceImpactNote,
        slaStatus,
      },
    });

    return NextResponse.json(serializeBigInt({ success: true, member: updated }));
  } catch (error) {
    console.error('PATCH /api/projects/staff-timelines error:', error);
    return NextResponse.json({ error: 'Failed to update staff timeline.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await resolveProjectContext(req);
    if ('error' in ctx) return ctx.error;
    const { actor, isFullExecutive, allowedSubIds } = ctx;
    const delBlock = enforceCustomAdminProjectAction(actor, 'staff_timelines', 'remove_staff_timeline', 'Remove Staff Timeline Assignments');
    if (delBlock) return delBlock;
    const { searchParams } = new URL(req.url);
    const memberId = String(searchParams.get('memberId') || '');
    if (!memberId) return NextResponse.json({ error: 'memberId is required.' }, { status: 400 });

    const existing = await prisma.projectMember.findFirst({
      where: {
        id: memberId,
        ...(isFullExecutive ? {} : { project: { organizationId: { in: allowedSubIds } } }),
      },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Staff assignment not found or outside your subsidiary scope.' }, { status: 404 });
    }

    await prisma.projectMember.delete({ where: { id: memberId } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/projects/staff-timelines error:', error);
    return NextResponse.json({ error: 'Failed to remove staff assignment.' }, { status: 500 });
  }
}

