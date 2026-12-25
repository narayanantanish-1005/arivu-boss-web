import { NextRequest, NextResponse } from "next/server";
import { getSession, updateSessionFields } from "@/lib/db";
import { constantTimeTokenMatch, extractToken, verifyOriginHeader } from "@/lib/security";

export async function POST(req: NextRequest) {
  if (!verifyOriginHeader(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    pairCode?: string;
    token?: string;
    approvalId?: string;
    approved?: boolean;
  };
  const pairCode = (body.pairCode || "").trim();
  if (!pairCode || !body.approvalId) {
    return NextResponse.json({ error: "Missing pairCode or approvalId" }, { status: 400 });
  }
  const session = await getSession(pairCode);
  if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  const token = extractToken(req, body.token);
  if (!constantTimeTokenMatch(session.token, token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await updateSessionFields(pairCode, {
    approval_decision: { approvalId: body.approvalId, approved: Boolean(body.approved) },
    pending_approval: null,
  });

  return NextResponse.json({ ok: true, approved: Boolean(body.approved) });
}
