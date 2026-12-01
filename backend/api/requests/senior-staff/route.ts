import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedEmployee } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Returns active employees (excluding the requester) that can be selected as
 * "Senior Staff Aware" when submitting a fund request.
 */
export async function GET(request: Request) {
  try {
    const actor = await getAuthenticatedEmployee(request);
    if (!actor) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const employees = await prisma.employee.findMany({
      where: {
        status: 'ACTIVE',
        approvalStatus: 'APPROVED',
        id: { not: actor.id },
      },
      select: {
        id: true,
        legalName: true,
        employeeNumber: true,
        jobTitle: true,
        role: true,
        assignments: {
          where: { status: 'ACTIVE' },
          orderBy: [{ isPrimary: 'desc' }, { startsOn: 'desc' }],
          take: 1,
          select: {
            positionName: true,
            subsidiaryId: true,
            subsidiary: { select: { legalName: true } },
          },
        },
      },
      orderBy: { legalName: 'asc' },
    });

    const formatted = employees.map((emp) => {
      const primary = emp.assignments[0];
      return {
        id: emp.id,
        legalName: emp.legalName,
        employeeNumber: emp.employeeNumber,
        jobTitle: primary?.positionName || emp.jobTitle || emp.role,
        role: emp.role,
        subsidiaryId: primary?.subsidiaryId || null,
        subsidiaryName: primary?.subsidiary?.legalName || null,
      };
    });

    return NextResponse.json({ staff: formatted });
  } catch (error: any) {
    console.error('GET /api/requests/senior-staff error:', error);
    return NextResponse.json({ error: 'Failed to load senior staff directory.' }, { status: 500 });
  }
}
