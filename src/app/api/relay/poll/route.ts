import { NextRequest, NextResponse } from "next/server";
import { getSession, updateSessionFields } from "@/lib/db";
import { constantTimeTokenMatch, extractToken } from "@/lib/security";

export async function GET(req: NextRequest) {
  const pairCode = req.nextUrl.searchParams.get("pairCode")?.trim() || "";
  if (!pairCode) return NextResponse.json({ error: "Missing pairCode" }, { status: 400 });

  const session = await getSession(pairCode);
  if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  const token = extractToken(req);
  if (!constantTimeTokenMatch(session.token, token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pendingTask = session.pending_task;
  const approvalDecision = session.approval_decision;
  const stopRequested = session.stop_requested;

  await updateSessionFields(pairCode, {
    desktop_online: true,
    pending_task: null,
    approval_decision: null,
    stop_requested: false,
  });

  return NextResponse.json({
    pendingTask,
    approvalDecision,
    stopRequested,
  });
}
