import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolveProjectContext, logProjectAudit, serializeBigInt } from '@/lib/projectRouteHelper';
import { getDistributedCache, setDistributedCache, invalidateDistributedCache } from '@/lib/server-cache';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ctx = await resolveProjectContext(req, true);
    if ('error' in ctx) return ctx.error;
    const { actor, isExecutive, allowedSubIds, useSubFilter } = ctx;
    const url = new URL(req.url);
    const isStaffView = url.searchParams.get('view') === 'staff';
    const effectiveExecutive = isExecutive && !isStaffView;

    const cacheKey = `staff-goals:v1:${actor.id}:${effectiveExecutive ? 'EXEC' : 'STAFF'}:${useSubFilter ? allowedSubIds.join(',') : 'ALL'}`;
    const cached = await getDistributedCache<any>(cacheKey);
    if (cached) {
      return NextResponse.json(cached, { headers: { 'X-Bems-Cache': 'HIT' } });
    }

    const goals = await prisma.staffGoal.findMany({
      where: effectiveExecutive
        ? useSubFilter
          ? { organizationId: { in: allowedSubIds } }
          : undefined
        : { employeeId: actor.id },
      orderBy: [{ deadline: 'asc' }, { createdAt: 'desc' }],
      include: {
        employee: { select: { id: true, legalName: true, employeeNumber: true, jobTitle: true } },
        organization: { select: { id: true, legalName: true, code: true } },
      },
    });

    let staffOptions: any[] = [];
    let subsidiaries: any[] = [];
    if (effectiveExecutive) {
      const [emps, orgs, agreements] = await Promise.all([
        prisma.employee.findMany({
          where: {
            status: 'ACTIVE',
            ...(useSubFilter ? { assignments: { some: { subsidiaryId: { in: allowedSubIds }, status: 'ACTIVE' } } } : {}),
          },
          orderBy: { legalName: 'asc' },
          select: {
            id: true,
            legalName: true,
            employeeNumber: true,
            jobTitle: true,
            assignments: {
              where: { status: 'ACTIVE' },
              orderBy: [{ isPrimary: 'desc' }, { startsOn: 'asc' }],
              take: 1,
              select: { subsidiaryId: true },
            },
          },
        }),
        prisma.organization.findMany({
          where: { status: 'ACTIVE', ...(useSubFilter ? { id: { in: allowedSubIds } } : {}) },
          orderBy: { legalName: 'asc' },
          select: { id: true, legalName: true, code: true, type: true },
        }),
        prisma.employmentAgreement.findMany({
          where: { status: 'ACTIVE' },
          include: { compensations: { orderBy: { effectiveFrom: 'desc' }, take: 1 } },
        }),
      ]);

      const salaryMap = new Map<string, bigint>();
      for (const ag of agreements) {
        const gross = ag.compensations?.[0]?.grossMinor;
        if (gross !== undefined) salaryMap.set(ag.employeeId, BigInt(gross));
      }

      staffOptions = emps.map((e) => ({
        id: e.id,
        legalName: e.legalName,
        employeeNumber: e.employeeNumber,
        jobTitle: e.jobTitle,
        subsidiaryId: e.assignments?.[0]?.subsidiaryId || null,
        monthlySalaryMinor: (salaryMap.get(e.id) || BigInt(0)).toString(),
      }));
      subsidiaries = orgs;
    }

    const payload = serializeBigInt({
      success: true,
      actor: { id: actor.id, legalName: actor.legalName, role: actor.role },
      goals,
      staffOptions,
      subsidiaries,
    });
    await setDistributedCache(cacheKey, payload, 15_000);
    return NextResponse.json(payload, { headers: { 'X-Bems-Cache': 'MISS' } });
  } catch (error) {
    console.error('GET /api/staff-goals error:', error);
    return NextResponse.json({ error: 'Failed to load staff goals.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await resolveProjectContext(req, true);
    if ('error' in ctx) return ctx.error;
    const { actor, isExecutive, defaultOrgId } = ctx;
    if (!isExecutive) {
      return NextResponse.json({ error: 'Only GMD or Super Admin can assign staff goals.' }, { status: 403 });
    }

    const body = await req.json();
    const employeeId = String(body.employeeId || '').trim();
    const title = String(body.title || '').trim();
    const deadline = String(body.deadline || '').trim();
    const periodType = String(body.periodType || 'MONTHLY').toUpperCase() === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
    const periodLabel = String(
      body.periodLabel || (periodType === 'ANNUAL' ? deadline.slice(0, 4) : deadline.slice(0, 7))
    ).trim();
    const targetValue = Math.max(0.01, Number(body.targetValue || 1));
    const unit = String(body.unit || 'tasks').trim() || 'tasks';
    const penaltyPercent = Math.min(100, Math.max(0, Number(body.penaltyPercent ?? 5)));
    const graceDays = Math.min(60, Math.max(0, Math.round(Number(body.graceDays ?? 1))));

    if (!employeeId || !title || !deadline) {
      return NextResponse.json({ error: 'employeeId, title, and deadline are required.' }, { status: 400 });
    }

    const empAssign = await prisma.employeeAssignment.findFirst({
      where: { employeeId, status: 'ACTIVE' },
      orderBy: [{ isPrimary: 'desc' }, { startsOn: 'asc' }],
      select: { subsidiaryId: true },
    });
    const organizationId = String(body.organizationId || empAssign?.subsidiaryId || defaultOrgId || '');
    if (!organizationId) {
      return NextResponse.json({ error: 'Organization could not be resolved.' }, { status: 400 });
    }

    const goal = await prisma.staffGoal.create({
      data: {
        organizationId,
        employeeId,
        createdById: actor.id,
        title,
        description: body.description ? String(body.description).trim() : null,
        periodType,
        periodLabel,
        deadline,
        targetValue,
        unit,
        penaltyPercent,
        graceDays,
      },
      include: {
        employee: { select: { id: true, legalName: true, employeeNumber: true, jobTitle: true } },
        organization: { select: { id: true, legalName: true, code: true } },
      },
    });

    await logProjectAudit({
      actorId: actor.id,
      actorName: actor.legalName,
      actorRole: actor.role,
      groupId: organizationId,
      subsidiaryId: organizationId,
      targetType: 'STAFF_GOAL',
      targetId: goal.id,
      action: 'STAFF_GOAL_CREATED',
      metadata: { employeeId, title, periodType, periodLabel, deadline, targetValue, unit },
    });
    await invalidateDistributedCache('staff-goals:');
    return NextResponse.json(serializeBigInt({ success: true, goal }));
  } catch (error) {
    console.error('POST /api/staff-goals error:', error);
    return NextResponse.json({ error: 'Failed to create staff goal.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await resolveProjectContext(req, true);
    if ('error' in ctx) return ctx.error;
    const { actor, isExecutive, allowedSubIds } = ctx;

    const body = await req.json();
    const goalId = String(body.goalId || '').trim();
    const action = String(body.action || '').toUpperCase();
    if (!goalId || !action) {
      return NextResponse.json({ error: 'goalId and action are required.' }, { status: 400 });
    }

    const goal = await prisma.staffGoal.findFirst({
      where: { id: goalId, organizationId: { in: allowedSubIds } },
      include: {
        employee: { select: { id: true, legalName: true } },
        organization: { select: { id: true, legalName: true } },
      },
    });
    if (!goal) return NextResponse.json({ error: 'Staff goal not found.' }, { status: 404 });

    if (action === 'UPDATE_PROGRESS') {
      if (!isExecutive && goal.employeeId !== actor.id) {
        return NextResponse.json({ error: 'You can only update your own goal progress.' }, { status: 403 });
      }
      const achievedValue = Math.max(0, Number(body.achievedValue ?? goal.achievedValue));
      const progressNote = body.progressNote !== undefined ? String(body.progressNote).trim() : goal.progressNote;
      const achieved = achievedValue >= goal.targetValue;
      const nextStatus = achieved ? 'ACHIEVED' : goal.status === 'ACHIEVED' ? 'IN_PROGRESS' : goal.status;
      const updated = await prisma.staffGoal.update({
        where: { id: goal.id },
        data: { achievedValue, progressNote, status: nextStatus },
      });
      await invalidateDistributedCache('staff-goals:');
      return NextResponse.json(serializeBigInt({ success: true, goal: updated }));
    }

    if (action === 'APPLY_GOAL_PENALTY') {
      if (!isExecutive) {
        return NextResponse.json({ error: 'Only GMD or Super Admin can apply goal salary penalties.' }, { status: 403 });
      }
      const activeEmpAg = await prisma.employmentAgreement.findFirst({
        where: { employeeId: goal.employeeId, status: 'ACTIVE' },
        include: { compensations: { orderBy: { effectiveFrom: 'desc' }, take: 1 } },
      });
      const baseSalaryMinor = BigInt(activeEmpAg?.compensations?.[0]?.grossMinor || 0);
      const defaultMinor =
        baseSalaryMinor > BigInt(0)
          ? BigInt(Math.round((Number(baseSalaryMinor) * Number(goal.penaltyPercent || 5)) / 100))
          : BigInt(0);
      const amountMinor =
        body.deductionAmountNgn !== undefined && body.deductionAmountNgn !== ''
          ? BigInt(Math.max(0, Math.round(Number(body.deductionAmountNgn) * 100)))
          : defaultMinor;

      if (amountMinor <= BigInt(0)) {
        return NextResponse.json(
          { error: 'Deduction amount must be greater than 0 (enter NGN amount or configure employee salary).' },
          { status: 400 }
        );
      }

      const reason = String(
        body.reason ||
          `Staff ${goal.periodType} Goal Missed (${goal.periodLabel}): ${goal.title} — ${goal.achievedValue}/${goal.targetValue} ${goal.unit} (Deadline ${goal.deadline})`
      ).trim();

      const adj = await prisma.payrollDeductionAdjustment.create({
        data: {
          organizationId: goal.organizationId,
          employeeId: goal.employeeId,
          category: 'STAFF_GOAL_PENALTY',
          direction: 'DEDUCTION',
          amountMinor,
          reason,
          status: 'APPROVED',
          proposedById: actor.id,
          reviewedById: actor.id,
          reviewedAt: new Date(),
        },
      });

      const updated = await prisma.staffGoal.update({
        where: { id: goal.id },
        data: {
          status: 'MISSED',
          penaltyApplied: true,
          penaltyMinor: amountMinor,
          deductionAdjustmentId: adj.id,
        },
      });

      await logProjectAudit({
        actorId: actor.id,
        actorName: actor.legalName,
        actorRole: actor.role,
        groupId: goal.organizationId,
        subsidiaryId: goal.organizationId,
        targetType: 'STAFF_GOAL',
        targetId: goal.id,
        action: 'STAFF_GOAL_PENALTY_APPLIED',
        metadata: { employeeId: goal.employeeId, amountMinor: amountMinor.toString(), deductionAdjustmentId: adj.id },
      });
      await invalidateDistributedCache('staff-goals:');
      return NextResponse.json(serializeBigInt({ success: true, goal: updated, adjustment: adj }));
    }

    if (action === 'SUBMIT_GOAL_EXCUSE') {
      if (!isExecutive && goal.employeeId !== actor.id) {
        return NextResponse.json({ error: 'You can only submit an excuse for your own goal.' }, { status: 403 });
      }
      const excuseNote = String(body.excuseNote || '').trim();
      if (!excuseNote) {
        return NextResponse.json({ error: 'excuseNote is required.' }, { status: 400 });
      }
      const updated = await prisma.staffGoal.update({
        where: { id: goal.id },
        data: {
          excuseNote,
          excuseSubmittedAt: new Date(),
          excuseStatus: 'PENDING',
        },
      });
      if (goal.deductionAdjustmentId) {
        await prisma.payrollDeductionAdjustment
          .update({
            where: { id: goal.deductionAdjustmentId },
            data: { status: 'DISPUTED', disputeNote: excuseNote },
          })
          .catch(() => {});
      }
      await invalidateDistributedCache('staff-goals:');
      return NextResponse.json(serializeBigInt({ success: true, goal: updated }));
    }

    if (action === 'REVIEW_GOAL_EXCUSE') {
      if (!isExecutive) {
        return NextResponse.json({ error: 'Only GMD or Super Admin can review goal excuses.' }, { status: 403 });
      }
      const decision = String(body.decision || '').toUpperCase();
      if (!['WAIVE', 'REJECT'].includes(decision)) {
        return NextResponse.json({ error: 'decision must be WAIVE or REJECT.' }, { status: 400 });
      }
      const reviewNote = String(body.reviewNote || '').trim() || null;
      const waived = decision === 'WAIVE';

      const updated = await prisma.staffGoal.update({
        where: { id: goal.id },
        data: {
          excuseStatus: waived ? 'APPROVED_WAIVED' : 'REJECTED',
          excuseReviewedById: actor.id,
          excuseReviewedAt: new Date(),
          excuseReviewNote: reviewNote,
          ...(waived ? { status: 'EXCUSED_WAIVED', penaltyApplied: false, penaltyMinor: BigInt(0) } : {}),
        },
      });

      if (goal.deductionAdjustmentId) {
        await prisma.payrollDeductionAdjustment
          .update({
            where: { id: goal.deductionAdjustmentId },
            data: {
              status: waived ? 'REJECTED' : 'APPROVED',
              reviewedById: actor.id,
              reviewedAt: new Date(),
              disputeNote: reviewNote ? `${goal.excuseNote || ''}\n[Admin Review]: ${reviewNote}`.trim() : goal.excuseNote,
            },
          })
          .catch(() => {});
      }
      await invalidateDistributedCache('staff-goals:');
      return NextResponse.json(serializeBigInt({ success: true, goal: updated }));
    }

    return NextResponse.json({ error: 'Unsupported staff goal action.' }, { status: 400 });
  } catch (error) {
    console.error('PATCH /api/staff-goals error:', error);
    return NextResponse.json({ error: 'Failed to update staff goal.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await resolveProjectContext(req, true);
    if ('error' in ctx) return ctx.error;
    const { isExecutive, allowedSubIds } = ctx;
    if (!isExecutive) {
      return NextResponse.json({ error: 'Only GMD or Super Admin can delete staff goals.' }, { status: 403 });
    }
    const id = String(new URL(req.url).searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'Goal id is required.' }, { status: 400 });
    const existing = await prisma.staffGoal.findFirst({ where: { id, organizationId: { in: allowedSubIds } } });
    if (!existing) return NextResponse.json({ error: 'Staff goal not found.' }, { status: 404 });
    await prisma.staffGoal.delete({ where: { id } });
    await invalidateDistributedCache('staff-goals:');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/staff-goals error:', error);
    return NextResponse.json({ error: 'Failed to delete staff goal.' }, { status: 500 });
  }
}
