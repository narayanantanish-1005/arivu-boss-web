import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import {
  createSession,
  getDatabaseEngineName,
  getSession,
  listTasks,
} from "@/lib/db";
import {
  constantTimeTokenMatch,
  extractToken,
  generatePairCode,
  generateSessionToken,
  verifyOriginHeader,
} from "@/lib/security";

export async function POST(req: NextRequest) {
  if (!verifyOriginHeader(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const pairCode = generatePairCode();
  const token = generateSessionToken();
  await createSession(pairCode, token);

  const proto = req.headers.get("x-forwarded-proto") || "https";
  const host = req.headers.get("host") || "localhost:3000";
  const baseUrl = `${proto}://${host}`;
  const phoneUrl = `${baseUrl}/phone?pairCode=${encodeURIComponent(pairCode)}&token=${encodeURIComponent(token)}`;
  const qrDataUrl = await QRCode.toDataURL(phoneUrl, { width: 240, margin: 1 });

  return NextResponse.json({
    pairCode,
    token,
    phoneUrl,
    qrDataUrl,
    dbEngine: getDatabaseEngineName(),
    relayCommand: `exe2.exe --relay ${baseUrl} --pair-code ${pairCode} --token ${token}`,
  });
}

export async function GET(req: NextRequest) {
  if (!verifyOriginHeader(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  const pairCode = req.nextUrl.searchParams.get("pairCode")?.trim() || "";
  if (!pairCode) {
    return NextResponse.json({ error: "Missing pairCode" }, { status: 400 });
  }
  const session = await getSession(pairCode);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  const token = extractToken(req);
  if (!constantTimeTokenMatch(session.token, token)) {
    return NextResponse.json({ error: "Unauthorized: invalid token" }, { status: 401 });
  }

  const tasks = await listTasks(pairCode, 12);
  const desktopOnline = session.desktop_online && Date.now() - session.updated_at < 15000;

  return NextResponse.json({
    pairCode: session.pair_code,
    desktopOnline,
    running: session.running,
    goal: session.goal,
    plan: session.plan,
    currentSubagent: session.current_subagent,
    currentThought: session.current_thought,
    lastError: session.last_error,
    pendingApproval: session.pending_approval,
    steps: session.steps,
    lastJobId: session.last_job_id,
    lastSpoken: session.last_spoken,
    screenshotB64: session.screenshot_b64,
    dbEngine: getDatabaseEngineName(),
    tasks,
  });
}
