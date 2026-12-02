import { NextResponse } from "next/server";
import { sanitizeUserError } from "@/lib/safe-error";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedEmployee, hasAnyRole } from "@/lib/auth";
import { toSystemRequestId } from "@/lib/request-id";
import { notifyApprovalRequired } from "@/lib/notifications/bridge";
import { buildDatedRequestPrefix, createWithUniqueRequestNumber } from "@/lib/request-number";
import { nairaToKoboBigInt } from "@/lib/domain-states";

export async function POST(request: Request) {
  try {
    const actor = await getAuthenticatedEmployee(request);
    if (!actor) return NextResponse.json({ error: "Sign in to submit a fund request." }, { status: 401 });
    if (hasAnyRole(actor, ["GMD", "SYSTEM_ADMIN", "SUPER_ADMIN"])) {
      return NextResponse.json({ error: "The Group Managing Director and Super admin accounts are executive governance roles and do not submit fund requests." }, { status: 403 });
    }

    const body = await request.json();
    let {
      subsidiaryId,
      vendorId,
      requestType,
      category,
      amountNaira,
      amountMinor: inputAmountMinor,
      title,
      description,
      justification,
      rationale,
      deliverable,
      seniorStaffId,
      seniorStaffName,
      neededBy,
      isRecurring,
      recurringInterval,
    } = body;

    // Normalize category if human label was passed from mobile
    if (category) {
      const lower = category.toLowerCase();
      if (lower.includes("software") || lower.includes("cloud") || lower.includes("infrastructure")) {
        category = "IT_SOFTWARE";
      } else if (lower.includes("power") || lower.includes("diesel") || lower.includes("facility")) {
        category = "OFFICE_EXPENSE";
      } else if (lower.includes("advance") || lower.includes("petty cash")) {
        category = "OFFICE_EXPENSE";
        requestType = "ADVANCE";
      } else if (lower.includes("travel") || lower.includes("logistics")) {
        category = "TRAVEL";
      } else if (lower.includes("marketing")) {
        category = "MARKETING";
      } else if (lower.includes("asset")) {
        category = "ASSET";
      }
    } else {
      category = "OFFICE_EXPENSE";
    }

    // Resolve subsidiaryId from the requester's active assignment if omitted (never fall back to an arbitrary first organization)
    if (!subsidiaryId) {
      const assignment = await prisma.employeeAssignment.findFirst({
        where: { employeeId: actor.id, status: "ACTIVE" },
        orderBy: { isPrimary: "desc" },
      });
      if (assignment) {
        subsidiaryId = assignment.subsidiaryId;
      }
    }

    if (!subsidiaryId) {
      return NextResponse.json(
        { error: "Explicit subsidiaryId or an active subsidiary assignment is required to submit a fund request." },
        { status: 400 }
      );
    }

    // Resolve minor unit amount (kobo) using exact integer string math
    let amountMinor: bigint;
    try {
      if (inputAmountMinor !== undefined && inputAmountMinor !== null) {
        amountMinor = BigInt(Math.round(Number(inputAmountMinor)));
      } else if (amountNaira !== undefined && amountNaira !== null) {
        amountMinor = nairaToKoboBigInt(amountNaira);
      } else if (body.amount !== undefined && body.amount !== null) {
        amountMinor = nairaToKoboBigInt(body.amount);
      } else {
        return NextResponse.json({ error: "Specify a valid expenditure amount." }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: "Specify a valid numeric expenditure amount." }, { status: 400 });
    }

    if (amountMinor <= BigInt(0)) {
      return NextResponse.json({ error: "Expenditure amount must be strictly greater than zero." }, { status: 400 });
    }

    const MAX_REQUEST_MINOR = BigInt('10000000000'); // ₦100,000,000 corporate ceiling per requisition
    if (amountMinor > MAX_REQUEST_MINOR) {
      return NextResponse.json({ error: "Single expenditure request exceeds maximum corporate threshold of ₦100,000,000." }, { status: 400 });
    }

    const titleStr = typeof title === "string" ? title.trim() : "";
    const descStr = typeof description === "string" && description.trim() ? description.trim() : null;
    const justStr = String(justification || rationale || "").trim();
    if (titleStr.length < 3) {
      return NextResponse.json({ error: "A clear request name/title (at least 3 characters) is required." }, { status: 400 });
    }
    if (descStr !== null && descStr.length < 5) {
      return NextResponse.json({ error: "Request description must be at least 5 characters." }, { status: 400 });
    }
    if (justStr.length < 5) {
      return NextResponse.json({ error: "A business justification (at least 5 characters) is required." }, { status: 400 });
    }
    const delivStr = (typeof deliverable === "string" && deliverable.trim()) || "Itemized receipt and proof of delivery.";
    const needDate = neededBy ? new Date(neededBy) : new Date(Date.now() + 7 * 24 * 3600 * 1000);

    let resolvedSeniorStaffId: string | null = typeof seniorStaffId === "string" && seniorStaffId.trim() ? seniorStaffId.trim() : null;
    let resolvedSeniorStaffName: string | null = typeof seniorStaffName === "string" && seniorStaffName.trim() ? seniorStaffName.trim() : null;
    if (resolvedSeniorStaffId) {
      const seniorEmp = await prisma.employee.findFirst({
        where: { id: resolvedSeniorStaffId, status: "ACTIVE" },
        select: { id: true, legalName: true },
      });
      if (seniorEmp) {
        resolvedSeniorStaffId = seniorEmp.id;
        resolvedSeniorStaffName = seniorEmp.legalName;
      } else {
        resolvedSeniorStaffId = null;
      }
    }

    // In 3-role model, staff submits and GMD approves directly
    const initialApproverRole = "GMD";

    // Lookup group parent
    const sub = await prisma.organization.findUnique({
      where: { id: subsidiaryId },
    });
    if (!sub || sub.status !== "ACTIVE") {
      return NextResponse.json({ error: "Target subsidiary was not found or is inactive." }, { status: 404 });
    }
    const groupId = sub.parentGroupId || sub.id;

    // Create request atomically with channel and initial approval step
    const newRequest = await createWithUniqueRequestNumber(buildDatedRequestPrefix("REQ"), async (reqNum) => {
      return await prisma.expenditureRequest.create({
        data: {
          requestNumber: reqNum,
          groupId,
          subsidiaryId,
          requestedById: actor.id,
          vendorId: vendorId || null,
          requestType: requestType || "ORDINARY",
          category,
          amountMinor,
          currency: "NGN",
          title: titleStr,
          description: descStr,
          justification: justStr,
          deliverable: delivStr,
          seniorStaffId: resolvedSeniorStaffId,
          seniorStaffName: resolvedSeniorStaffName,
          neededBy: needDate,
          approvalStatus: "IN_REVIEW",
          paymentStatus: "UNPAID",
          accountabilityStatus: "PENDING",
          isRecurring: !!isRecurring,
          recurringInterval: isRecurring ? recurringInterval : null,
          channel: {
            create: {
              classification: "GENERAL",
              messages: {
                create: {
                  authorName: "System",
                  authorRole: "SYSTEM",
                  messageType: "AUDIT_EVENT",
                  body: `Request ${reqNum} created and submitted. Assigned to The Group Managing Director for executive approval.${resolvedSeniorStaffName ? ` Senior staff aware: ${resolvedSeniorStaffName}.` : ''}`,
                },
              },
            },
          },
          approvalSteps: {
            create: {
              stageIndex: 1,
              assignedRole: initialApproverRole,
              status: "PENDING",
            },
          },
        },
      });
    });

    // Save any supporting documentation attachments
    if (Array.isArray(body.attachments) && body.attachments.length > 0) {
      for (const att of body.attachments) {
        if (att && att.fileUrl && att.fileName) {
          try {
            await prisma.attachment.create({
              data: {
                ownerType: "REQUEST",
                ownerId: newRequest.id,
                requestId: newRequest.id,
                fileName: att.fileName,
                fileUrl: att.fileUrl,
                contentType: att.contentType || "application/octet-stream",
                uploadedById: actor.id,
              },
            });
          } catch (attErr) {
            console.error("Failed to link attachment to request:", attErr);
          }
        }
      }
    }
    try {
      const org = await prisma.organization.findUnique({ where: { id: subsidiaryId }, select: { legalName: true } });
      await notifyApprovalRequired({
        requestNumber: newRequest.requestNumber,
        title: titleStr,
        description: descStr,
        category,
        seniorStaffName: resolvedSeniorStaffName,
        amountMinor: Number(amountMinor),
        approverRole: initialApproverRole,
        requesterName: actor.legalName,
        subsidiaryName: org?.legalName || "BEMS Group",
        justification: justStr,
      });
      if (resolvedSeniorStaffId && resolvedSeniorStaffId !== actor.id) {
        await prisma.systemNotification.create({
          data: {
            employeeId: resolvedSeniorStaffId,
            kind: "REQUEST_SENIOR_STAFF_CC",
            title: `You were listed as Senior Staff Aware (${newRequest.requestNumber})`,
            body: `${actor.legalName} submitted "${titleStr}" (₦${(Number(amountMinor) / 100).toLocaleString("en-NG")}) and listed you as the senior staff aware.`,
            linkUrl: `/requests/${encodeURIComponent(newRequest.requestNumber)}`,
          },
        }).catch(() => {});
      }
    } catch (notifErr) {
      console.error("Notification bridge error:", notifErr);
    }

    return NextResponse.json({
      success: true,
      id: newRequest.id,
      systemId: toSystemRequestId(newRequest.id),
      requestNumber: newRequest.requestNumber,
      amountMinor: Number(newRequest.amountMinor),
    });
  } catch (error: any) {
    console.error("Failed to create request:", error);
    return NextResponse.json(
      { error: sanitizeUserError(error, "Unable to submit your fund request right now. Please check your details and try again.") },
      { status: 500 }
    );
  }
}
