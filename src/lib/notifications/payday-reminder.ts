import { prisma } from '@/lib/prisma';
import { sendEmail } from '@/lib/email';
import { getLagosTime, isWeeklyOffDay } from '@/lib/attendance/token';
import { formatPayrollPeriodLabel } from '@/lib/payroll-proration';

const SETTING_KEY = 'PAYDAY_REMINDER_LAST_SENT_DATE';
const PAYDAY_DAY = 3;
const WINDOW_DAYS = 7;
const SETTLED_BATCH_STATUSES = new Set(['PAID', 'WALLET_CREDITED', 'DISBURSED']);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNaira(minor: number | bigint): string {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(Number(minor) / 100);
}

/** Resolves the next payday (3rd) relative to a Lagos YYYY-MM-DD date, with whole days remaining. */
export function resolvePaydayWindow(lagosDate: string) {
  const [y, m, d] = lagosDate.split('-').map(Number);
  let payYear = y;
  let payMonth = m; // 1-12
  if (d > PAYDAY_DAY) {
    payMonth = m === 12 ? 1 : m + 1;
    payYear = m === 12 ? y + 1 : y;
  }
  const todayUtc = Date.UTC(y, m - 1, d);
  const paydayUtc = Date.UTC(payYear, payMonth - 1, PAYDAY_DAY);
  const daysRemaining = Math.round((paydayUtc - todayUtc) / 86_400_000);
  const periodName = formatPayrollPeriodLabel(payYear, payMonth);
  const paydayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(paydayUtc));
  return { payYear, payMonth, daysRemaining, periodName, paydayLabel, inWindow: daysRemaining >= 0 && daysRemaining <= WINDOW_DAYS };
}

/**
 * Daily 7-day payday reminder (email + in-app) to the GMD and Super Admin.
 * Runs from 7 days before the 3rd through payday, stops once the batch is PAID, WALLET_CREDITED, or DISBURSED,
 * and is idempotent per Lagos calendar day (persisted in WorkspaceSetting).
 */
export async function sendPaydayReminder({ force = false }: { force?: boolean } = {}) {
  const { workDate } = getLagosTime();
  const win = resolvePaydayWindow(workDate);
  if (!win.inWindow) return { ok: true, skipped: true, reason: `Outside 7-day payday window (${win.daysRemaining} days to payday).` };

  const rootOrg = await prisma.organization.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } });
  if (!force && rootOrg) {
    const existing = await prisma.workspaceSetting.findUnique({
      where: { organizationId_key: { organizationId: rootOrg.id, key: SETTING_KEY } },
    });
    if (existing?.value === workDate) return { ok: true, skipped: true, reason: `Already sent for ${workDate}.` };
  }

  const period = await prisma.payrollPeriod.findFirst({
    where: { year: win.payYear, month: win.payMonth },
    include: { batches: { orderBy: [{ version: 'desc' }, { createdAt: 'desc' }], take: 1, include: { items: { select: { employeeId: true, grossMinor: true } } } } },
  });
  const batch = period?.batches[0] || null;
  if (batch && SETTLED_BATCH_STATUSES.has(batch.status)) {
    return { ok: true, skipped: true, reason: `${win.periodName} batch already settled (${batch.status}).` };
  }
  if (batch) {
    const executedProposal = await prisma.walletReleaseProposal.findFirst({
      where: { sourceType: 'PAYROLL_BATCH', sourceId: batch.id, status: 'EXECUTED' },
      select: { id: true },
    });
    if (executedProposal) {
      return { ok: true, skipped: true, reason: `${win.periodName} payroll wallet release already executed.` };
    }
  }

  // Same deduction basis as Hybrid Payroll: previous month's attendance, 2%/5% of MONTHLY gross, capped at 100%,
  // excluding approved excuses and weekly off-days.
  const attYear = win.payMonth === 1 ? win.payYear - 1 : win.payYear;
  const attMonth = win.payMonth === 1 ? 12 : win.payMonth - 1;
  const isPreDecember2026 = win.payYear < 2026 || (win.payYear === 2026 && win.payMonth <= 11);
  const percentByEmployee = new Map<string, number>();
  if (batch && !isPreDecember2026) {
    const recs = await prisma.attendanceRecord.findMany({
      where: { workDate: { startsWith: `${attYear}-${String(attMonth).padStart(2, '0')}` }, deductionPercent: { gt: 0 } },
      select: { employeeId: true, workDate: true, deductionPercent: true, excuseStatus: true, employee: { select: { workSchedule: { select: { weeklyOffDays: true } } } } },
    });
    for (const r of recs) {
      if (r.excuseStatus === 'APPROVED') continue;
      if (isWeeklyOffDay(r.employee?.workSchedule?.weeklyOffDays, new Date(`${r.workDate}T12:00:00Z`)).isOffDay) continue;
      percentByEmployee.set(r.employeeId, (percentByEmployee.get(r.employeeId) || 0) + r.deductionPercent);
    }
  }
  const items = batch?.items || [];
  const grossMinor = items.reduce((s, i) => s + Number(i.grossMinor), 0);
  const deductionMinor = items.reduce((s, i) => {
    const pct = Math.min(100, Math.max(0, percentByEmployee.get(i.employeeId) || 0));
    return s + Math.round((Number(i.grossMinor) * pct) / 100);
  }, 0);
  const netMinor = Math.max(0, grossMinor - deductionMinor);
  const headcount = items.length;

  const statusLabel = !batch
    ? 'Not prepared yet — prepare the payroll batch now'
    : batch.status === 'SUBMITTED'
    ? 'Prepared — awaiting GMD sign-off'
    : batch.status === 'APPROVED'
    ? 'Approved — awaiting payment execution'
    : `Status: ${batch.status}`;

  const dueText = win.daysRemaining === 0 ? 'TODAY' : `in ${win.daysRemaining} day${win.daysRemaining === 1 ? '' : 's'}`;
  const title = win.daysRemaining === 0
    ? `🚨 Salary Payday Today — ${win.periodName}`
    : `Salary Payday in ${win.daysRemaining} Day${win.daysRemaining === 1 ? '' : 's'} — ${win.periodName}`;
  const body = `${win.periodName} staff salaries are due ${dueText} (${win.paydayLabel}). ${statusLabel}. Gross ${formatNaira(grossMinor)}, lateness deductions ${formatNaira(deductionMinor)}, net payroll ${formatNaira(netMinor)}, ${headcount} staff.`;

  const recipients = await prisma.employee.findMany({
    where: { role: { in: ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'] }, status: 'ACTIVE' },
    select: { id: true, legalName: true, role: true, workEmail: true },
  });

  const link = 'https://bemserp.work/finance?tab=Hybrid+payroll';
  const results: Array<{ name: string; role: string; email: string | null; sent: boolean; messageId?: string; error?: string }> = [];

  for (const r of recipients) {
    await prisma.systemNotification.create({
      data: { employeeId: r.id, kind: 'PAYROLL_UPCOMING_PAYDAY', title, body, linkUrl: '/finance?tab=Hybrid+payroll' },
    });

    const email = r.workEmail?.trim();
    if (!email || !email.includes('@') || email.toLowerCase().endsWith('@bems.internal')) {
      results.push({ name: r.legalName, role: r.role, email: email || null, sent: false, error: 'No deliverable email' });
      continue;
    }

    const row = (label: string, value: string, strong = false) => `
      <tr style="border-bottom:1px solid #e2e8f0;">
        <td style="padding:10px 14px;font-size:13px;color:#64748b;">${label}</td>
        <td style="padding:10px 14px;font-size:${strong ? 15 : 13}px;font-weight:${strong ? 800 : 700};color:${strong ? '#ea580c' : '#0f172a'};text-align:right;">${value}</td>
      </tr>`;

    const html = `
    <div style="background:#f8fafc;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
        <div style="padding:20px 24px;border-bottom:1px solid #e2e8f0;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#ea580c;">BEMS Group · Payroll Payday Reminder</div>
          <h1 style="margin:6px 0 8px;font-size:19px;font-weight:800;color:#0f172a;">${escapeHtml(title)}</h1>
          <span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;background:#fff7ed;color:#9a3412;border:1px solid #fed7aa;">${escapeHtml(statusLabel)}</span>
        </div>
        <div style="padding:20px 24px;font-size:14px;line-height:1.6;color:#334155;">
          <p style="margin:0 0 14px;">Hello <strong>${escapeHtml(r.legalName)}</strong>,</p>
          <p style="margin:0 0 18px;">Monthly staff salaries for <strong>${escapeHtml(win.periodName)}</strong> are due <strong>${dueText}</strong> — <strong>${escapeHtml(win.paydayLabel)}</strong>. Please review and complete sign-off so payment can go out on time.</p>
          <table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
            ${row('Gross Payroll', formatNaira(grossMinor))}
            ${row('Lateness Deductions', formatNaira(deductionMinor))}
            ${row('Active Headcount', `${headcount} staff`)}
            ${row('Net Payroll Due', formatNaira(netMinor), true)}
          </table>
          <div style="margin:20px 0 4px;">
            <a href="${link}" style="display:inline-block;background:#ea580c;color:#ffffff;font-weight:700;font-size:13px;padding:10px 18px;border-radius:10px;text-decoration:none;">Open Hybrid Payroll →</a>
          </div>
          <p style="margin:16px 0 0;font-size:12px;color:#64748b;">You will receive this reminder daily at 8:00 AM until payday or until payroll is credited to staff wallets or marked Paid.</p>
        </div>
      </div>
    </div>`;

    const res = await sendEmail({
      to: email,
      subject: `${title} (${statusLabel.split(' — ')[0]})`,
      html,
      text: `${title}\n\n${body}\n\nOpen Hybrid Payroll: ${link}`,
      eventType: 'PAYROLL_PAYDAY_REMINDER',
    });
    results.push({ name: r.legalName, role: r.role, email, sent: res.success, messageId: res.messageId, error: res.error });
  }

  if (rootOrg && recipients.length) {
    await prisma.workspaceSetting.upsert({
      where: { organizationId_key: { organizationId: rootOrg.id, key: SETTING_KEY } },
      update: { value: workDate, updatedById: recipients[0].id },
      create: { organizationId: rootOrg.id, key: SETTING_KEY, value: workDate, updatedById: recipients[0].id },
    });
  }

  return { ok: true, skipped: false, workDate, ...win, batchStatus: batch?.status || null, grossMinor, deductionMinor, netMinor, headcount, results };
}
