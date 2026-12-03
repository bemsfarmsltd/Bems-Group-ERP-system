import { walletHttp } from '@/lib/wallet/http';
import { notifyUnwithdrawnSalaryStaff } from '@/lib/finance/salary-notify';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return walletHttp(request, async (actor) => {
    const body = await request.json().catch(() => ({}));
    return notifyUnwithdrawnSalaryStaff(actor, {
      payrollItemIds: body?.payrollItemIds,
      scope: typeof body?.scope === 'string' ? body.scope : null,
    });
  });
}
