import { NextRequest, NextResponse } from "next/server";
import { ExecutionPlan, getSession, PendingApproval, StepRecord, updateSessionFields } from "@/lib/db";
import { constantTimeTokenMatch, extractToken } from "@/lib/security";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    pairCode?: string;
    token?: string;
    running?: boolean;
    goal?: string;
    plan?: ExecutionPlan | null;
    currentSubagent?: string;
    currentThought?: string;
    lastError?: string;
    pendingApproval?: PendingApproval | null;
    steps?: StepRecord[];
    lastJobId?: string;
    lastSpoken?: string;
    screenshotB64?: string;
  };

  const pairCode = (body.pairCode || "").trim();
  if (!pairCode) return NextResponse.json({ error: "Missing pairCode" }, { status: 400 });

  const session = await getSession(pairCode);
  if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  const token = extractToken(req, body.token);
  if (!constantTimeTokenMatch(session.token, token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await updateSessionFields(pairCode, {
    desktop_online: true,
    running: Boolean(body.running),
    goal: body.goal ?? session.goal,
    plan: body.plan !== undefined ? body.plan : session.plan,
    current_subagent: body.currentSubagent ?? session.current_subagent,
    current_thought: body.currentThought ?? session.current_thought,
    last_error: body.lastError ?? "",
    pending_approval: body.pendingApproval !== undefined ? body.pendingApproval : session.pending_approval,
    steps: Array.isArray(body.steps) ? body.steps : session.steps,
    last_job_id: body.lastJobId ?? session.last_job_id,
    last_spoken: body.lastSpoken ?? session.last_spoken,
    screenshot_b64: body.screenshotB64 ?? session.screenshot_b64,
  });

  return NextResponse.json({ ok: true });
}
