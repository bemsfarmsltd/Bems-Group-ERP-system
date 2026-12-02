import { requireCustomAdminHrAction } from '@/lib/hrRouteHelper';
import { executeDashboardCommand } from '@/lib/staged-actions';
import { dispatchNotificationBridge, resolveGmdNotificationTarget } from '@/lib/notifications/bridge';
import { NextResponse } from 'next/server';
import { getAuthenticatedEmployee, getHrAuthorizationScope } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  LifecycleAuthorizationError,
  transitionEmployeeStatus,
  verifyTargetEmployeeAccess,
} from '@/lib/employee-lifecycle';

export async function GET(req: Request) {
  try {
    const actor = await getAuthenticatedEmployee(req);
    if (!actor) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const hrScope = await getHrAuthorizationScope(actor);
    if (!hrScope.authorized) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status');

    const whereClause: any = {
      employee: {
        role: { in: ['STAFF', 'CUSTOM_ADMIN'] },
        ...(hrScope.isGlobal
          ? {}
          : {
              assignments: {
                some: {
                  subsidiaryId: { in: hrScope.subsidiaryIds },
                  status: 'ACTIVE',
                },
              },
            }),
      },
    };
    if (status && status !== 'ALL') {
      whereClause.status = status;
    }

    const leaves = await prisma.leaveRequest.findMany({
      where: whereClause,
      include: {
        employee: {
          select: {
            id: true,
            employeeNumber: true,
            legalName: true,
            workEmail: true,
            avatarUrl: true,
            jobTitle: true,
            assignments: {
              where: { status: 'ACTIVE' },
              include: {
                subsidiary: { select: { id: true, legalName: true, code: true } },
                department: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const serializedLeaves = leaves.map((l) => ({
      id: l.id,
      employeeId: l.employeeId,
      employeeName: l.employee.legalName,
      employeeNumber: l.employee.employeeNumber,
      avatarUrl: l.employee.avatarUrl,
      jobTitle: l.employee.jobTitle,
      subsidiary: l.employee.assignments[0]?.subsidiary?.legalName || 'BEMS Group',
      department: l.employee.assignments[0]?.department?.name || 'General',
      leaveType: l.leaveType,
      startDate: l.startDate,
      endDate: l.endDate,
      reason: l.reason,
      handoverNotes: l.handoverNotes,
      status: l.status,
      reviewedById: l.reviewedById,
      reviewedByName: l.reviewedByName,
      reviewNote: l.reviewNote,
      reviewedAt: l.reviewedAt,
      createdAt: l.createdAt,
    }));

    return NextResponse.json({
      success: true,
      leaves: serializedLeaves,
    });
  } catch (error) {
    console.error('HR Leave API Error:', error);
    return NextResponse.json({ error: 'Failed to fetch leave requests' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const actor = await getAuthenticatedEmployee(req);
    if (!actor) return NextResponse.json({ error: 'Sign in to manage leave.' }, { status: 401 });
    const body = await req.json();
    const actions: Record<string, string> = {
      CREATE: 'CREATE_LEAVE',
      APPROVE: 'APPROVE_LEAVE',
      REJECT: 'REJECT_LEAVE',
      END: 'END_LEAVE',
      REVOKE: 'END_LEAVE',
    };
    const sub_action = actions[String(body.action || '').toUpperCase()];
    if (!sub_action) return NextResponse.json({ error: 'Unknown leave action.' }, { status: 400 });
    if (sub_action !== 'CREATE_LEAVE') {
      const denied = requireCustomAdminHrAction(actor, 'leave', 'approve_reject_leave');
      if (denied) return denied;
    }
    const leave = await executeDashboardCommand(actor, 'leave_action', {
      ...body,
      leaveId: body.leaveRequestId || body.leaveId || body.id,
      sub_action,
      reviewNote: body.reviewNote,
      rejectionReason: body.reviewNote,
    });
    void import('@/lib/notifications/policy-matrix').then(m => m.dispatchMatrixNotifications({
      eventKey: 'LEAVE_REQUEST',
      title: sub_action === 'CREATE_LEAVE'
        ? `Leave Requested: ${actor.legalName}`
        : sub_action === 'END_LEAVE'
        ? 'Leave Ended / Revoked'
        : `Leave ${sub_action === 'APPROVE_LEAVE' ? 'Approved' : 'Rejected'}`,
      body: `${actor.legalName} ${sub_action === 'CREATE_LEAVE' ? `submitted a ${body.leaveType || 'Leave'} request` : sub_action === 'END_LEAVE' ? 'ended or revoked an approved leave request' : 'updated a leave request'}.`,
      category: 'LEAVE',
      priority: 'IMPORTANT',
      actionLabel: 'Open HR Leave',
      actionUrl: '/hr',
      targetEmployeeId: (leave as any)?.employeeId || actor.id,
    })).catch(() => {});
    if (sub_action === 'CREATE_LEAVE') {
      resolveGmdNotificationTarget()
        .then((gmdTarget) => {
          if (!gmdTarget.phone) return;
          return dispatchNotificationBridge({
            channel: 'WHATSAPP',
            recipient: gmdTarget.phone,
            eventType: 'LEAVE_REQUESTED',
            title: `Leave Approval Needed: ${actor.legalName}`,
            summary: `${actor.legalName} submitted a ${body.leaveType || 'Leave'} request awaiting executive review.`,
            correlationId: `leave_req_${Date.now()}`,
            metadata: {
              rawText: `📅 *BEMS Leave Approval Request*\nStaff: *${actor.legalName}*\nType: *${body.leaveType || 'Leave'}*\nDates: ${body.startDate || 'TBD'} → ${body.endDate || 'TBD'}\n\n🔗 Review: https://bemserp.work`,
            },
          });
        })
        .catch((err) => console.error('Failed to dispatch WhatsApp leave alert:', err));
    }
    return NextResponse.json({ success: true, leave });
  } catch (error: any) { return NextResponse.json({ error: error.message }, { status: 400 }); }
}
