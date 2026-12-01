import { walletHttp } from '@/lib/wallet/http';
import { saveVerifiedOfflineStaffBank } from '@/lib/wallet/offline-staff-bank';

export async function POST(request: Request, { params }: { params: Promise<{ employeeId: string }> }) {
  return walletHttp(request, async (actor) => {
    const { employeeId } = await params;
    const body = await request.json();
    return saveVerifiedOfflineStaffBank(actor, employeeId, body);
  });
}
