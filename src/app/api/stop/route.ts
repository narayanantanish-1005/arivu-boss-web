import { NextRequest, NextResponse } from "next/server";
import { getSession, updateSessionFields } from "@/lib/db";
import { constantTimeTokenMatch, extractToken, verifyOriginHeader } from "@/lib/security";

export async function POST(req: NextRequest) {
  if (!verifyOriginHeader(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as { pairCode?: string; token?: string };
  const pairCode = (body.pairCode || "").trim();
  if (!pairCode) return NextResponse.json({ error: "Missing pairCode" }, { status: 400 });

  const session = await getSession(pairCode);
  if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  const token = extractToken(req, body.token);
  if (!constantTimeTokenMatch(session.token, token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await updateSessionFields(pairCode, {
    stop_requested: true,
    running: false,
    pending_approval: null,
    current_thought: "Stopped by user.",
  });

  return NextResponse.json({ ok: true, stopped: true });
}
