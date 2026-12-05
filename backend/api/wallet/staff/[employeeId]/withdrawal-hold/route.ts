import { NextResponse } from 'next/server';
import { getAuthenticatedEmployee } from '@/lib/auth';
import { extractRequestForensics } from '@/lib/audit-forensics';
import { WalletError } from '@/lib/wallet/errors';
import {
  readStaffWithdrawalHoldDetail,
  setStaffWithdrawalHold,
  type StaffWithdrawalHoldScope,
} from '@/lib/wallet/withdrawal-hold';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    const actor = await getAuthenticatedEmployee(request, { disallowServiceToken: true });
    if (!actor) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    const { employeeId } = await context.params;
    const detail = await readStaffWithdrawalHoldDetail(actor, employeeId);
    return NextResponse.json(detail, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: any) {
    const status = err instanceof WalletError ? err.status : typeof err?.status === 'number' ? err.status : 500;
    return NextResponse.json({ error: err?.message || 'Could not load withdrawal hold status.' }, { status });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    const actor = await getAuthenticatedEmployee(request, { disallowServiceToken: true });
    if (!actor) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    const { employeeId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const hold = Boolean(body.hold);
    const scope: StaffWithdrawalHoldScope = body.scope === 'ALL' ? 'ALL' : 'SALARY';
    const payrollItemId =
      typeof body.payrollItemId === 'string' && body.payrollItemId.trim()
        ? body.payrollItemId.trim()
        : null;
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim()
        : null;

    const forensics = extractRequestForensics(request);
    const result = await setStaffWithdrawalHold(actor, employeeId, {
      hold,
      scope,
      payrollItemId,
      reason,
      forensics,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    const status = err instanceof WalletError ? err.status : typeof err?.status === 'number' ? err.status : 500;
    return NextResponse.json({ error: err?.message || 'Could not update withdrawal hold.' }, { status });
  }
}
