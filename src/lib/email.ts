import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { prisma } from '@/lib/prisma';

export interface EmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  eventType?: string;
}

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL && !process.env.NEXT_PUBLIC_APP_URL.includes('hostingersite.com'))
  ? process.env.NEXT_PUBLIC_APP_URL
  : 'https://bemserp.work';
const SMTP_FROM = process.env.SMTP_FROM || 'BEMS Group Notifications <notifications@bemserp.work>';
const RESEND_FROM = process.env.RESEND_FROM || 'BEMS Group Notifications <notifications@bemserp.work>';

function getResendClient(): Resend | null {
  const envKey = (process.env.RESEND_API_KEY || '').replace(/^["']|["']$/g, '').trim();
  if (!envKey || !envKey.startsWith('re_')) {
    return null;
  }
  return new Resend(envKey);
}

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 4000,
    greetingTimeout: 4000,
    socketTimeout: 5000,
  });
}

/**
 * Universal email sender with automatic Resend, SMTP, and fallback database logging
 */
export async function sendEmail({ to, subject, html, text, eventType = 'GENERAL_NOTIFICATION' }: EmailOptions): Promise<{ success: boolean; simulated?: boolean; messageId?: string; error?: string }> {
  const recipientList = Array.isArray(to) ? to : [to];
  const recipients = recipientList.join(', ');
  const recipientsStr = recipients;
  let lastFailureError: string | null = null;

  // 1. Prioritize Resend with retry capability
  const resend = getResendClient();
  if (resend) {
    let attempt = 0;
    while (attempt < 2) {
      attempt++;
      try {
        const response = await resend.emails.send({
          from: RESEND_FROM,
          to: recipientList,
          subject,
          html,
          text: text || subject,
        });

        if (response.error) {
          lastFailureError = JSON.stringify(response.error);
          console.error(`[Resend Error (attempt ${attempt})] to ${recipients}:`, lastFailureError);
          // If rate limited, sleep 1000ms and retry
          if (attempt === 1 && (response.error.name === 'rate_limit_exceeded' || (response.error as any).statusCode === 429)) {
            await new Promise((r) => setTimeout(r, 1000));
            continue;
          }
        } else {
          const messageId = response.data?.id;
          try {
            await prisma.outboundNotification.create({
              data: {
                channel: 'EMAIL',
                recipient: recipientsStr,
                eventType,
                payload: JSON.stringify({ subject, to: recipientList, provider: 'resend' }),
                status: 'SENT',
                externalId: messageId || `resend-${Date.now()}`,
              },
            });
          } catch (dbErr) {
            console.error('Failed to log outbound email notification:', dbErr);
          }

          return { success: true, messageId };
        }
      } catch (err: any) {
        lastFailureError = err?.message || String(err);
        console.error(`[Resend Exception (attempt ${attempt})] to ${recipients}:`, err);
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, 1000));
          continue;
        }
      }
    }
  }

  // 2. SMTP Transporter fallback
  const transporter = getTransporter();
  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from: SMTP_FROM,
        to: recipients,
        subject,
        html,
        text: text || subject,
      });

      try {
        await prisma.outboundNotification.create({
          data: {
            channel: 'EMAIL',
            recipient: recipients,
            eventType,
            payload: JSON.stringify({ subject, to: recipients }),
            status: 'SENT',
            externalId: info.messageId,
          },
        });
      } catch (dbErr) {
        console.error('Failed to log outbound email notification:', dbErr);
      }

      return { success: true, messageId: info.messageId };
    } catch (err) {
      lastFailureError = err instanceof Error ? err.message : String(err);
      console.error('SMTP email dispatch error, falling back to simulated log:', err);
    }
  }

  // Provider failure is never reported as delivered.
  await prisma.outboundNotification.create({ data: {
    channel: 'EMAIL', recipient: recipients, eventType,
    payload: JSON.stringify({ subject, providerConfigured: Boolean(resend || transporter), error: lastFailureError }),
    status: 'FAILED',
  } }).catch(() => {});
  return { success: false, error: lastFailureError || 'Email delivery is not configured.' };

}

/**
 * Helper to fetch all active GMD & System Admin email recipients
 */
export async function getExecutiveRecipients(): Promise<{ email: string; name: string }[]> {
  try {
    const execs = await prisma.employee.findMany({
      where: {
        role: { in: ['GMD', 'SYSTEM_ADMIN', 'SUPER_ADMIN'] },
        status: 'ACTIVE', approvalStatus: 'APPROVED',
      },
      select: { workEmail: true, legalName: true },
    });
    return execs.map(e => ({ email: e.workEmail, name: e.legalName }));
  } catch {
    return [];
  }
}

/**
 * Modern corporate email shell layout matching official BEMS specification
 */
function wrapEmailTemplate({
  title,
  preheader,
  badge = 'Live System Notification',
  content,
  callToAction,
}: {
  title: string;
  preheader: string;
  badge?: string;
  content: string;
  callToAction?: { label: string; url: string };
}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 32px 16px; color: #1e293b;">
  <div style="display:none;font-size:1px;color:#fff;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">
    ${preheader}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.05);">
    <!-- Top Accent Bar -->
    <tr>
      <td style="height: 6px; background: #ea580c; font-size: 0; line-height: 0;">&nbsp;</td>
    </tr>
    <tr>
      <td style="padding: 32px 36px 32px;">
        <!-- Brand Header Lockup -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 20px;">
          <tr>
            <td width="52" style="vertical-align: middle;">
              <img src="https://bemserp.work/bems-group-logo.png?v=20261024" alt="BEMS Group" width="46" height="46" style="border-radius: 8px; display: block; border: 0;" />
            </td>
            <td style="padding-left: 14px; vertical-align: middle;">
              <h1 style="margin: 0; font-size: 21px; font-weight: 900; letter-spacing: -0.025em; text-transform: uppercase; color: #0f172a; line-height: 1.1;">BEMS GROUP</h1>
              <p style="margin: 3px 0 0; font-size: 8.5px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: #64748b; line-height: 1.1;">FINANCIAL MANAGEMENT &amp; EXPENDITURE ACCOUNTABILITY PORTAL</p>
            </td>
          </tr>
        </table>

        <!-- Status Badge -->
        <div style="margin-bottom: 16px;">
          <span style="display: inline-block; padding: 4px 14px; background: #fff7ed; border: 1px solid #fed7aa; border-radius: 9999px; color: #ea580c; font-size: 11.5px; font-weight: 700;">
            ● ${badge}
          </span>
        </div>

        <!-- Main Title -->
        <h2 style="font-size: 24px; font-weight: 800; color: #0f172a; margin: 0 0 16px; letter-spacing: -0.03em; line-height: 1.25;">${title}</h2>

        <!-- Email Body Content -->
        <div style="color: #334155; font-size: 14px; line-height: 1.6;">
          ${content}
        </div>

        <!-- Call to Action Button -->
        ${callToAction ? `
        <div style="text-align: center; margin: 28px 0 24px;">
          <a href="${callToAction.url}" style="background: #ea580c; color: #ffffff !important; padding: 13px 32px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 14px; display: inline-block; box-shadow: 0 4px 12px rgba(234, 88, 12, 0.25);">
            ${callToAction.label}
          </a>
        </div>` : ''}

        <!-- Split Footer -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid #f1f5f9; padding-top: 20px; margin-top: 28px;">
          <tr>
            <td width="48%" style="vertical-align: middle;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="32" style="vertical-align: middle;">
                    <img src="https://bemserp.work/bems-group-logo.png?v=20261024" alt="" width="28" height="28" style="border-radius: 6px; display: block; border: 0;" />
                  </td>
                  <td style="padding-left: 8px; vertical-align: middle;">
                    <strong style="display: block; font-size: 12px; font-weight: 900; color: #0f172a; line-height: 1.1;">BEMS GROUP</strong>
                    <span style="display: block; font-size: 6.5px; font-weight: 700; color: #94a3b8; letter-spacing: 0.12em; text-transform: uppercase; margin-top: 2px;">FINANCIAL MANAGEMENT &amp; EXPENDITURE ACCOUNTABILITY</span>
                  </td>
                </tr>
              </table>
            </td>
            <td style="border-left: 1px solid #e2e8f0; padding-left: 16px; vertical-align: middle; font-size: 11px; color: #64748b; line-height: 1.4;">
              Automated live dispatch by<br />BEMS Financial Management System.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Template: Staff Registration Confirmation (Upon signup submission)
 */
export async function sendStaffSignupReceiptEmail(params: {
  to: string;
  staffName: string;
  employeeNumber: string;
  roleTitle: string;
  subsidiaryName: string;
}) {
  const content = `
    <p style="margin: 0 0 16px; color: #334155;">Hello <strong>${params.staffName}</strong>,</p>
    <p style="margin: 0 0 16px; color: #475569;">
      Your official staff registration dossier has been received and securely registered in the <strong>BEMS Group enterprise ledger</strong>.
    </p>

    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Assigned Staff ID:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 800; font-family: monospace; text-align: right;">${params.employeeNumber}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Corporate Role:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.roleTitle}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Subsidiary:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.subsidiaryName}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Dossier Status:</td>
          <td style="padding: 8px 0; text-align: right;">
            <span style="display: inline-block; padding: 3px 10px; background: #fffbeb; border: 1px solid #fef3c7; border-radius: 9999px; color: #b45309; font-size: 11px; font-weight: 700;">
              ● PENDING REVIEW
            </span>
          </td>
        </tr>
      </table>
    </div>

    <p style="margin: 0; color: #475569; font-size: 13px;">
      Your profile is currently awaiting executive verification. You will receive an activation email as soon as your access is approved.
    </p>
  `;

  return sendEmail({
    to: params.to,
    subject: `[BEMS Group] Staff Registration Dossier Received — ${params.employeeNumber}`,
    eventType: 'STAFF_SIGNUP_RECEIPT',
    html: wrapEmailTemplate({
      title: 'Registration Dossier Received',
      preheader: `Your BEMS staff identity ${params.employeeNumber} has been recorded.`,
      badge: 'Registration Recorded',
      content,
      callToAction: {
        label: 'View Portal Status →',
        url: APP_URL,
      },
    }),
  });
}

/**
 * Template: Staff Account Approved & Ready to Login
 */
export async function sendStaffLoginReadyEmail(params: {
  to: string;
  staffName: string;
  employeeNumber: string;
  roleTitle: string;
  subsidiaryName: string;
}) {
  const content = `
    <p style="margin: 0 0 16px; color: #334155;">Hello <strong>${params.staffName}</strong>,</p>
    <p style="margin: 0 0 16px; color: #475569;">
      Great news! Your staff onboarding profile and disbursement banking credentials have been <strong>approved</strong> by executive leadership.
    </p>

    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Official Staff ID:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 800; font-family: monospace; font-size: 15px; text-align: right;">${params.employeeNumber}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Work Email:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.to}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Corporate Role:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.roleTitle}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Subsidiary:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.subsidiaryName}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Account Status:</td>
          <td style="padding: 8px 0; text-align: right;">
            <span style="display: inline-block; padding: 3px 10px; background: #dcfce7; border: 1px solid #bbf7d0; border-radius: 9999px; color: #15803d; font-size: 11px; font-weight: 700;">
              ● ACTIVE &amp; APPROVED
            </span>
          </td>
        </tr>
      </table>
    </div>

    <p style="margin: 0; color: #475569; font-size: 13.5px;">
      You can now sign in using your registered email and password to access the <strong>Staff Requisition Portal</strong>, create fund requests, track advances, and upload 72-hour evidence deliverables.
    </p>
  `;

  return sendEmail({
    to: params.to,
    subject: `[BEMS Group] Your Staff Account is Approved — Ready to Sign In`,
    eventType: 'STAFF_LOGIN_READY',
    html: wrapEmailTemplate({
      title: 'Your Account is Approved & Ready',
      preheader: `Your account is approved. Sign in with Staff ID: ${params.employeeNumber}.`,
      badge: 'Account Approved & Active',
      content,
      callToAction: {
        label: 'Sign In to Staff Portal →',
        url: `${APP_URL}/?email=${encodeURIComponent(params.to)}`,
      },
    }),
  });
}

/**
 * Template: Executive & Admin Role Invitation Email (Self-Service Onboarding)
 */
export async function sendAdminInvitationEmail(params: {
  to: string;
  role: string;
  subsidiaryName: string;
  departmentName?: string;
  positionName?: string;
  inviteToken: string;
  expiresInDays?: number;
}) {
  const onboardUrl = `${APP_URL}/onboard?token=${encodeURIComponent(params.inviteToken)}`;
  const days = params.expiresInDays || 7;

  const content = `
    <p style="margin: 0 0 16px; color: #334155;">Hello,</p>
    <p style="margin: 0 0 16px; color: #475569;">
      You have been invited to join the <strong>BEMS Group Financial Management &amp; Accountability Portal</strong> in an executive / administrative capacity.
    </p>

    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Invited Email:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.to}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Provisioned Role:</td>
          <td style="padding: 8px 0; color: #ea580c; font-weight: 800; text-align: right;">${params.role}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Subsidiary / Entity:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.subsidiaryName}</td>
        </tr>
        ${params.departmentName ? `
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Department:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.departmentName}</td>
        </tr>` : ''}
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Link Validity:</td>
          <td style="padding: 8px 0; text-align: right;">
            <span style="display: inline-block; padding: 3px 10px; background: #fff7ed; border: 1px solid #fed7aa; border-radius: 9999px; color: #c2410c; font-size: 11px; font-weight: 700;">
              ● Valid for ${days} days
            </span>
          </td>
        </tr>
      </table>
    </div>

    <p style="margin: 0 0 12px; color: #475569; font-size: 13.5px;">
      Please click the button below to complete your onboarding dossier. You will enter your full legal name, contact information, banking details, and create your own private login password.
    </p>
  `;

  return sendEmail({
    to: params.to,
    subject: `[BEMS Group] Official Invitation: Executive & Governance Role Provisioning`,
    eventType: 'ADMIN_INVITATION',
    html: wrapEmailTemplate({
      title: 'Executive Role Invitation',
      preheader: `You have been provisioned as ${params.role} for ${params.subsidiaryName}. Complete your onboarding.`,
      badge: 'Executive Provisioning',
      content,
      callToAction: {
        label: 'Complete Your Onboarding →',
        url: onboardUrl,
      },
    }),
  });
}

/**
 * Template: Admin Directly Onboards Employee (Welcome with Credentials)
 */
export async function sendStaffOnboardWelcomeEmail(params: {
  to: string;
  name: string;
  employeeNumber: string;
  role: string;
  initialPassword?: string;
  subsidiaryName: string;
}) {
  const content = `
    <p style="margin: 0 0 16px; color: #334155;">Hello <strong>${params.name}</strong>,</p>
    <p style="margin: 0 0 16px; color: #475569;">
      A new enterprise account has been created for you on the <strong>BEMS Group Financial Management Portal</strong>.
    </p>

    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Official Staff ID:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 800; font-family: monospace; font-size: 15px; text-align: right;">${params.employeeNumber}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Work Email:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.to}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Assigned Role:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.role}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Subsidiary:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.subsidiaryName}</td>
        </tr>
        ${params.initialPassword ? `
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Initial Password:</td>
          <td style="padding: 8px 0; color: #c2410c; font-weight: 700; font-family: monospace; font-size: 14px; text-align: right;">${params.initialPassword}</td>
        </tr>` : ''}
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Account Status:</td>
          <td style="padding: 8px 0; text-align: right;">
            <span style="display: inline-block; padding: 3px 10px; background: #dcfce7; border: 1px solid #bbf7d0; border-radius: 9999px; color: #15803d; font-size: 11px; font-weight: 700;">
              ● ACTIVE &amp; READY
            </span>
          </td>
        </tr>
      </table>
    </div>

    <p style="margin: 0; color: #475569; font-size: 13.5px;">
      You can sign in immediately using the button below. Please update your password upon your first sign in.
    </p>
  `;

  return sendEmail({
    to: params.to,
    subject: `[BEMS Group] Your Account has been Provisioned — Access Credentials`,
    eventType: 'ACCOUNT_ONBOARDED_CREDENTIALS',
    html: wrapEmailTemplate({
      title: 'Corporate Account Provisioned',
      preheader: `Your ${params.role} profile is active. Sign in with Staff ID: ${params.employeeNumber}.`,
      badge: 'Account Provisioned',
      content,
      callToAction: {
        label: 'Open Management Portal →',
        url: `${APP_URL}/?email=${encodeURIComponent(params.to)}`,
      },
    }),
  });
}

/**
 * Template: GMD Alert for New Staff Registration
 */
export async function sendGmdNewStaffAlert(params: {
  gmdEmail: string;
  gmdName: string;
  staffName: string;
  employeeNumber: string;
  jobTitle: string;
  subsidiaryName: string;
  employmentType: string;
  workLocation: string;
  bankName: string;
  accountNumber: string;
}) {
  const content = `
    <p style="margin: 0 0 16px; color: #334155;">Hello <strong>${params.gmdName}</strong>,</p>
    <p style="margin: 0 0 16px; color: #475569;">
      A new employee onboarding dossier has been registered and is pending executive review:
    </p>

    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Candidate Name:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 700; text-align: right;">${params.staffName}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Staff Identity:</td>
          <td style="padding: 8px 0; color: #ea580c; font-weight: 800; font-family: monospace; text-align: right;">${params.employeeNumber}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Designation / Role:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.jobTitle}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Subsidiary:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.subsidiaryName}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Employment Type:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.employmentType}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Station:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.workLocation}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Disbursement Bank:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.bankName} (${params.accountNumber})</td>
        </tr>
      </table>
    </div>

    <p style="margin: 0; color: #475569; font-size: 13px;">
      Log in to the Executive Command Center to inspect the full statutory record, verify KYC credentials, and approve access.
    </p>
  `;

  return sendEmail({
    to: params.gmdEmail,
    subject: `⚡ [GMD Alert] New Staff Onboarding: ${params.staffName} (${params.employeeNumber})`,
    eventType: 'GMD_NEW_STAFF_ALERT',
    html: wrapEmailTemplate({
      title: 'New Staff Registration Dossier',
      preheader: `Action Required: New staff onboarding dossier for ${params.staffName} awaiting review.`,
      badge: 'Action Required',
      content,
      callToAction: {
        label: 'Review in Executive Center →',
        url: APP_URL,
      },
    }),
  });
}

/**
 * Template: GMD Real-Time Requisition Approval Alert
 */
export async function sendGmdRequisitionAlert(params: {
  gmdEmail: string;
  gmdName: string;
  requestNumber: string;
  requesterName: string;
  subsidiaryName: string;
  title?: string;
  description?: string | null;
  category: string;
  seniorStaffName?: string | null;
  amountMinor: number;
  justification: string;
  approverRole: string;
}) {
  const amountFormatted = `₦${(params.amountMinor / 100).toLocaleString('en-NG')}`;

  const content = `
    <p style="margin: 0 0 16px; color: #334155;">Hello <strong>${params.gmdName}</strong>,</p>
    <p style="margin: 0 0 16px; color: #475569;">
      An expenditure requisition has been submitted and requires executive approval:
    </p>

    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Request Number:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 800; font-family: monospace; text-align: right;">${params.requestNumber}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Amount:</td>
          <td style="padding: 8px 0; color: #ea580c; font-weight: 900; font-size: 16px; text-align: right;">${amountFormatted}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Requester:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.requesterName}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Subsidiary:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.subsidiaryName}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Request Name:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 700; text-align: right;">${params.title || params.category}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Category:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.category}</td>
        </tr>
        ${params.description ? `<tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500; vertical-align: top;">Description:</td>
          <td style="padding: 8px 0; color: #334155; text-align: right; max-width: 280px;">${params.description}</td>
        </tr>` : ''}
        ${params.seniorStaffName ? `<tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Senior Staff Aware:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.seniorStaffName}</td>
        </tr>` : ''}
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Target Approval Gate:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.approverRole}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500; vertical-align: top;">Justification:</td>
          <td style="padding: 8px 0; font-style: italic; color: #475569; text-align: right; max-width: 280px;">"${params.justification}"</td>
        </tr>
      </table>
    </div>

    <p style="margin: 0; color: #475569; font-size: 13px;">
      Direct executive action can be performed directly via the Executive Command Desk.
    </p>
  `;

  return sendEmail({
    to: params.gmdEmail,
    subject: `⚡ [GMD Action Required] Fund Request ${params.requestNumber} (${amountFormatted})`,
    eventType: 'GMD_REQUISITION_ALERT',
    html: wrapEmailTemplate({
      title: 'Expenditure Request Submitted',
      preheader: `Requisition ${params.requestNumber} for ${amountFormatted} submitted by ${params.requesterName}.`,
      badge: 'Action Required',
      content,
      callToAction: {
        label: `Review & Decide ${params.requestNumber} →`,
        url: `${APP_URL}/requests/${params.requestNumber}`,
      },
    }),
  });
}

/**
 * Dispatch 6-digit OTP email for initial System Admin registration
 */
export async function sendAdminVerificationOtpEmail(params: {
  email: string;
  fullName: string;
  code: string;
}): Promise<{ success: boolean; simulated?: boolean; messageId?: string; error?: string }> {
  const content = `
    <p style="margin: 0 0 16px 0; color: #334155; font-size: 15px; line-height: 1.6;">
      Hello <strong>${params.fullName}</strong>,
    </p>
    <p style="margin: 0 0 20px 0; color: #475569; font-size: 14px; line-height: 1.6;">
      You are completing the initial setup as the primary <strong>System Administrator</strong> for the BEMS Group Financial Management System.
    </p>
    <div style="background: #f8fafc; border: 2px dashed #ea580c; border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0;">
      <span style="font-size: 12px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.1em; display: block; margin-bottom: 8px;">
        One-Time Verification Passcode
      </span>
      <div style="font-size: 36px; font-weight: 900; color: #ea580c; letter-spacing: 0.25em; font-family: ui-monospace, Menlo, Monaco, Consolas, monospace;">
        ${params.code}
      </div>
      <span style="font-size: 12px; color: #94a3b8; display: block; margin-top: 8px;">
        Valid for 10 minutes · Do not share this code with anyone
      </span>
    </div>
    <p style="margin: 0; color: #64748b; font-size: 13px; line-height: 1.5;">
      If you did not initiate this setup, please disregard this email. The root administrator account will not be created without this verification code.
    </p>
  `;

  return sendEmail({
    to: params.email,
    subject: `🔐 [BEMS Group] ${params.code} is your System Admin Verification Code`,
    eventType: 'ADMIN_EMAIL_VERIFICATION',
    html: wrapEmailTemplate({
      title: 'Verify Your Administrator Email',
      preheader: `Your BEMS Group System Admin verification code is ${params.code}.`,
      badge: 'Security Verification',
      content,
    }),
  });
}

/**
 * Dispatches real-time email notification when a chat message is sent
 */
export async function sendChatMessageEmail(params: {
  to: string | string[];
  recipientName: string;
  senderName: string;
  senderRole: string;
  messageText: string;
  attachmentName?: string | null;
  requestNumber?: string;
  contextTitle: string;
  actionUrl?: string;
}) {
  const url = params.actionUrl || `${APP_URL}/requests/${params.requestNumber || ''}`;
  const subject = params.requestNumber
    ? `💬 [${params.requestNumber}] Message from ${params.senderName}`
    : `💬 Message from ${params.senderName} (${params.senderRole.replace(/_/g, ' ')})`;

  const content = `
    <h2 style="margin: 0 0 12px; font-size: 19px; font-weight: 800; color: #0f172a;">
      New Communication Message
    </h2>
    <p style="margin: 0 0 16px; color: #475569; font-size: 14px; line-height: 1.5;">
      Hello <strong>${params.recipientName}</strong>, you have received a new message regarding <strong>${params.contextTitle}</strong>.
    </p>

    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #ea580c; border-radius: 8px; padding: 16px; margin: 20px 0;">
      <div style="display: flex; align-items: center; margin-bottom: 8px;">
        <strong style="font-size: 13px; color: #0f172a;">${params.senderName}</strong>
        <span style="font-size: 11px; color: #64748b; margin-left: 8px;">(${params.senderRole.replace(/_/g, ' ')})</span>
      </div>
      <p style="margin: 0; font-size: 14px; color: #1e293b; line-height: 1.6; white-space: pre-wrap;">
        ${params.messageText}
      </p>
      ${params.attachmentName ? `
        <div style="margin-top: 10px; padding: 8px 12px; background: #eff6ff; border-radius: 6px; font-size: 12px; font-weight: 700; color: #1d4ed8;">
          📎 Attachment: ${params.attachmentName}
        </div>
      ` : ''}
    </div>
  `;

  return sendEmail({
    to: params.to,
    subject,
    eventType: 'CHAT_MESSAGE',
    text: `New Message from ${params.senderName} (${params.senderRole}):\n\n"${params.messageText}"\n\nOpen link to view: ${url}`,
    html: wrapEmailTemplate({
      title: 'New Conversation Message',
      preheader: `${params.senderName}: "${params.messageText.slice(0, 100)}"`,
      badge: params.requestNumber ? `Requisition Chat · ${params.requestNumber}` : 'Helpdesk Chat',
      content,
      callToAction: {
        label: 'View Conversation & Reply',
        url,
      },
    }),
  });
}

/**
 * Dispatches real-time email notification when an approval decision is made
 */
export async function sendApprovalDecisionEmail(params: {
  to: string | string[];
  recipientName: string;
  decision: 'APPROVED' | 'REJECTED' | 'CLARIFICATION_REQUESTED';
  decidedBy: string;
  decidedByRole: string;
  requestNumber: string;
  title: string;
  amountMinor: number;
  reason?: string | null;
}) {
  const url = `${APP_URL}/requests/${params.requestNumber}`;
  const amountFormatted = `₦${(params.amountMinor / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;

  const isApproved = params.decision === 'APPROVED';
  const isRejected = params.decision === 'REJECTED';

  const badgeColor = isApproved ? '#16a34a' : isRejected ? '#dc2626' : '#ea580c';
  const badgeBg = isApproved ? '#f0fdf4' : isRejected ? '#fef2f2' : '#fff7ed';
  const badgeBorder = isApproved ? '#bbf7d0' : isRejected ? '#fecaca' : '#fed7aa';
  const badgeText = isApproved ? 'Approved' : isRejected ? 'Declined' : 'Clarification Requested';

  const statusTitle = isApproved
    ? 'Requisition Approved'
    : isRejected
      ? 'Requisition Declined'
      : 'Clarification Requested';

  const subject = isApproved
    ? `✅ [Approved] Fund Request ${params.requestNumber} (${amountFormatted})`
    : isRejected
      ? `❌ [Declined] Fund Request ${params.requestNumber} (${amountFormatted})`
      : `⚠️ [Clarification Needed] Fund Request ${params.requestNumber} (${amountFormatted})`;

  const content = `
    <h2 style="margin: 0 0 12px; font-size: 19px; font-weight: 800; color: #0f172a;">
      ${statusTitle}
    </h2>
    <p style="margin: 0 0 16px; color: #475569; font-size: 14px; line-height: 1.5;">
      Hello <strong>${params.recipientName}</strong>, your expenditure requisition has received a formal decision from executive review.
    </p>

    <div style="background: ${badgeBg}; border: 1px solid ${badgeBorder}; border-left: 4px solid ${badgeColor}; border-radius: 8px; padding: 18px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
        <tr>
          <td style="padding: 6px 0; color: #64748b; width: 140px;">Requisition:</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 700;">${params.title} (<code>${params.requestNumber}</code>)</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Amount:</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 800; font-size: 15px;">${amountFormatted}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Reviewer:</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 700;">${params.decidedBy} (${params.decidedByRole.replace(/_/g, ' ')})</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Decision:</td>
          <td style="padding: 6px 0; color: ${badgeColor}; font-weight: 800; text-transform: uppercase;">${badgeText}</td>
        </tr>
        ${params.reason ? `
        <tr>
          <td style="padding: 6px 0; color: #64748b; vertical-align: top;">Decision Notes:</td>
          <td style="padding: 6px 0; color: #1e293b; font-style: italic;">"${params.reason}"</td>
        </tr>
        ` : ''}
      </table>
    </div>

    <p style="margin: 16px 0 0; color: #475569; font-size: 13px; line-height: 1.5;">
      ${isApproved
        ? 'Your request is cleared for finance disbursement processing. You will receive an update once the disbursement is logged.'
        : isRejected
          ? 'If you have further questions regarding this decision, you can reply directly in the requisition communication channel.'
          : 'Please open the requisition channel to provide the requested clarifications so review can resume.'}
    </p>
  `;

  return sendEmail({
    to: params.to,
    subject,
    eventType: `APPROVAL_${params.decision}`,
    text: `${statusTitle}: ${params.requestNumber} (${amountFormatted}) by ${params.decidedBy}.\n\nNotes: "${params.reason || 'None'}"\n\nLink: ${url}`,
    html: wrapEmailTemplate({
      title: statusTitle,
      preheader: `${statusTitle}: ${params.requestNumber} - ${amountFormatted}`,
      badge: badgeText,
      content,
      callToAction: {
        label: `Open Requisition ${params.requestNumber} →`,
        url,
      },
    }),
  });
}

/**
 * Template: GMD Alert for Staff Attendance Clock-In
 */
export async function sendGmdAttendanceAlert(params: {
  to: string;
  gmdName: string;
  staffName: string;
  employeeNumber: string;
  subsidiaryName: string;
  departmentName?: string;
  stationName: string;
  workDate: string;
  timeStr: string;
  status: 'PRESENT' | 'LATE' | string;
  deductionPercent?: number;
  method: 'KIOSK_PIN' | 'MOBILE_QR' | string;
}) {
  const isLate = params.status === 'LATE';
  const statusBadge = isLate
    ? `<span style="display: inline-block; padding: 4px 10px; border-radius: 9999px; background: #fef2f2; color: #dc2626; font-weight: 700; font-size: 11px; border: 1px solid #fecaca;">LATE (${params.deductionPercent || 0}% deduction)</span>`
    : `<span style="display: inline-block; padding: 4px 10px; border-radius: 9999px; background: #ecfdf5; color: #059669; font-weight: 700; font-size: 11px; border: 1px solid #a7f3d0;">ON TIME (PRESENT)</span>`;

  const methodLabel = params.method === 'KIOSK_PIN' ? 'Office Tablet Kiosk (PIN)' : 'Staff Mobile App (Geofenced QR)';

  const subject = isLate
    ? `⚠️ Late Attendance Alert: ${params.staffName} (${params.subsidiaryName})`
    : `🕒 Staff Clock-In: ${params.staffName} (${params.subsidiaryName})`;

  const content = `
    <p style="margin: 0 0 16px; color: #334155;">Hello <strong>${params.gmdName}</strong>,</p>
    <p style="margin: 0 0 16px; color: #475569;">
      A staff member has recorded an attendance punch for today:
    </p>

    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Staff Member:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 700; text-align: right;">${params.staffName}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Staff ID:</td>
          <td style="padding: 8px 0; color: #ea580c; font-weight: 800; font-family: monospace; text-align: right;">${params.employeeNumber}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Subsidiary / Dept:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.subsidiaryName}${params.departmentName ? ` · ${params.departmentName}` : ''}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Punch Time (Lagos):</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 700; font-family: monospace; text-align: right;">${params.timeStr} (${params.workDate})</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Office Location / Station:</td>
          <td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${params.stationName}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Check-In Method:</td>
          <td style="padding: 8px 0; color: #475569; font-weight: 500; text-align: right;">${methodLabel}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Punctuality Status:</td>
          <td style="padding: 8px 0; text-align: right;">${statusBadge}</td>
        </tr>
      </table>
    </div>
  `;

  return sendEmail({
    to: params.to,
    subject,
    eventType: 'ATTENDANCE_CLOCK_IN',
    text: `Attendance Punch: ${params.staffName} (${params.employeeNumber}) clocked in at ${params.timeStr} at ${params.stationName}. Status: ${params.status}.`,
    html: wrapEmailTemplate({
      title: isLate ? 'Late Staff Attendance' : 'Staff Clock-In Recorded',
      preheader: `${params.staffName} clocked in at ${params.timeStr} (${params.status})`,
      badge: isLate ? 'ATTENDANCE WARNING' : 'ATTENDANCE DISPATCH',
      content,
      callToAction: {
        label: 'View Attendance Register →',
        url: `${APP_URL}/attendance`,
      },
    }),
  });
}

export async function sendSalaryWalletCreditedEmail(params: {
  to: string;
  recipientName: string;
  employeeNumber: string;
  periodName: string;
  grossMinor: number;
  deductionsMinor: number;
  netMinor: number;
  approvedBy: string;
  approvedByRole: string;
}) {
  const walletUrl = `${APP_URL}/wallet`;
  const grossFormatted = `₦${(params.grossMinor / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
  const deductionsFormatted = `₦${(params.deductionsMinor / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
  const netFormatted = `₦${(params.netMinor / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
  const subject = `💸 [${params.periodName} Salary Credited] ${netFormatted} added to your BEMS Wallet`;

  const content = `
    <h2 style="margin: 0 0 12px; font-size: 19px; font-weight: 800; color: #0f172a;">
      ${params.periodName} Salary Credited to Your BEMS Wallet
    </h2>
    <p style="margin: 0 0 16px; color: #475569; font-size: 14px; line-height: 1.5;">
      Hello <strong>${params.recipientName}</strong>, your monthly salary for <strong>${params.periodName}</strong> has been approved by <strong>${params.approvedBy}</strong> (${params.approvedByRole.replace(/_/g, ' ')}) and credited directly into your internal <strong>BEMS Wallet</strong>.
    </p>

    <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-left: 4px solid #16a34a; border-radius: 8px; padding: 18px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
        <tr>
          <td style="padding: 6px 0; color: #64748b; width: 150px;">Payroll Period:</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 700;">${params.periodName}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Staff Wallet ID:</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 700; font-family: monospace;">WLT-${params.employeeNumber}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Gross Salary:</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 700;">${grossFormatted}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Lateness Deductions:</td>
          <td style="padding: 6px 0; color: #d97706; font-weight: 700;">-${deductionsFormatted}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0 4px; color: #166534; font-weight: 800;">Net Credited to Wallet:</td>
          <td style="padding: 8px 0 4px; color: #15803d; font-weight: 900; font-size: 16px;">${netFormatted}</td>
        </tr>
      </table>
    </div>

    <p style="margin: 16px 0 0; color: #475569; font-size: 13px; line-height: 1.5;">
      You can now open the <strong>BEMS Staff Mobile App</strong> or <strong>BEMS Staff Web Portal</strong> to withdraw your salary directly to your verified personal bank account at any time.
    </p>
  `;

  return sendEmail({
    to: params.to,
    subject,
    eventType: 'SALARY_WALLET_CREDITED',
    text: `${params.periodName} Salary Credited: ${netFormatted} has been added to your BEMS Wallet (WLT-${params.employeeNumber}). Open ${walletUrl} or the BEMS Staff App to withdraw to your bank account.`,
    html: wrapEmailTemplate({
      title: `${params.periodName} Salary Credited`,
      preheader: `${netFormatted} credited to your BEMS Wallet for ${params.periodName}`,
      badge: 'BEMS WALLET CREDITED',
      content,
      callToAction: {
        label: 'Open BEMS Wallet & Withdraw →',
        url: walletUrl,
      },
    }),
  });
}

export async function sendSalaryWithdrawalReminderEmail(params: {
  to: string;
  recipientName: string;
  employeeNumber: string;
  periodName: string;
  netMinor: number;
  withdrawnMinor: number;
  unwithdrawnMinor: number;
  triggeredByName: string;
}) {
  const staffAppUrl = `${APP_URL}/staff-app`;
  const walletUrl = `${APP_URL}/wallet`;
  const netFormatted = `₦${(params.netMinor / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
  const withdrawnFormatted = `₦${(params.withdrawnMinor / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
  const unwithdrawnFormatted = `₦${(params.unwithdrawnMinor / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
  const isPartial = params.withdrawnMinor > 0;
  const subject = `🔔 Reminder: Withdraw your ${params.periodName} Salary (${unwithdrawnFormatted} ready in BEMS Wallet)`;

  const content = `
    <h2 style="margin: 0 0 12px; font-size: 19px; font-weight: 800; color: #0f172a;">
      Your ${params.periodName} Salary Is Ready for Withdrawal
    </h2>
    <p style="margin: 0 0 16px; color: #475569; font-size: 14px; line-height: 1.5;">
      Hello <strong>${params.recipientName}</strong>, this is a friendly reminder from <strong>BEMS Group Finance</strong> (${params.triggeredByName}) that your approved <strong>${params.periodName}</strong> salary ${isPartial ? 'still has an unwithdrawn balance' : 'is sitting'} in your <strong>BEMS Wallet</strong> ready for instant bank withdrawal.
    </p>

    <div style="background: #fff7ed; border: 1px solid #fed7aa; border-left: 4px solid #ea580c; border-radius: 8px; padding: 18px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
        <tr>
          <td style="padding: 6px 0; color: #64748b; width: 170px;">Payroll Period:</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 700;">${params.periodName}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Staff Wallet ID:</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 700; font-family: monospace;">WLT-${params.employeeNumber}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Net Salary Credited:</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 700;">${netFormatted}</td>
        </tr>
        ${isPartial ? `<tr>
          <td style="padding: 6px 0; color: #64748b;">Already Withdrawn:</td>
          <td style="padding: 6px 0; color: #059669; font-weight: 700;">${withdrawnFormatted}</td>
        </tr>` : ''}
        <tr>
          <td style="padding: 8px 0 4px; color: #9a3412; font-weight: 800;">Available to Withdraw:</td>
          <td style="padding: 8px 0 4px; color: #ea580c; font-weight: 900; font-size: 16px;">${unwithdrawnFormatted}</td>
        </tr>
      </table>
    </div>

    <p style="margin: 16px 0 0; color: #475569; font-size: 13px; line-height: 1.5;">
      Open the <strong>BEMS Staff App</strong> (<a href="${staffAppUrl}" style="color: #ea580c; font-weight: 700;">${staffAppUrl}</a>) or the web wallet (<a href="${walletUrl}" style="color: #ea580c; font-weight: 700;">${walletUrl}</a>), select the <strong>Salary</strong> channel, and withdraw to your verified personal bank account at <strong>₦0.00 fee</strong> (company covers Monnify transfer charges).
    </p>
  `;

  return sendEmail({
    to: params.to,
    subject,
    eventType: 'SALARY_WITHDRAWAL_REMINDER',
    text: `Reminder: ${unwithdrawnFormatted} from your ${params.periodName} salary is ready to withdraw in your BEMS Wallet (WLT-${params.employeeNumber}). Open ${staffAppUrl} or ${walletUrl}, select the Salary channel, and withdraw to your bank at ₦0.00 transfer fee.`,
    html: wrapEmailTemplate({
      title: `Withdraw Your ${params.periodName} Salary`,
      preheader: `${unwithdrawnFormatted} from your ${params.periodName} salary is ready in your BEMS Wallet`,
      badge: 'SALARY WITHDRAWAL REMINDER',
      content,
      callToAction: {
        label: 'Open BEMS Staff App & Withdraw →',
        url: staffAppUrl,
      },
    }),
  });
}

