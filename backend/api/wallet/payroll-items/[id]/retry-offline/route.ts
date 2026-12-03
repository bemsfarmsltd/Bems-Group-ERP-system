import { walletHttp } from '@/lib/wallet/http';
import { sessionBinding } from '@/lib/wallet/security';
import { retryOfflinePayrollTransfer } from '@/lib/wallet/offline-payroll-retry';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  return walletHttp(request, async (actor) => {
    const body = await request.json().catch(() => ({}));
    const { id } = await params;
    const sessionHash = await sessionBinding(request, actor.id);
    return retryOfflinePayrollTransfer(
      actor,
      id,
      { pin: body?.pin, note: body?.note },
      sessionHash
    );
  });
}
