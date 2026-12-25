import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSession, insertTask, updateSessionFields } from "@/lib/db";
import { constantTimeTokenMatch, extractToken, verifyOriginHeader } from "@/lib/security";

function detectSubagent(prompt: string): "Guru" | "Mahadev" | "Arivu" {
  const lower = prompt.toLowerCase();
  const analyst = ["idea", "dream", "property", "proptech", "market", "gap", "swot", "strength", "weakness", "share", "finance", "economics"];
  const coder = ["code", "build", "figma", "3d", "frontend", "backend", "database", "sql", "api", "ui", "ux", "spec", "integrate"];
  const aHits = analyst.filter((k) => lower.includes(k)).length;
  const cHits = coder.filter((k) => lower.includes(k)).length;
  if (aHits > cHits) return "Mahadev";
  if (cHits > 0) return "Guru";
  return "Arivu";
}

async function runCloudAISpecialist(
  prompt: string,
  subagent: string,
  apiKey: string,
  provider: "groq" | "gemini" | "openai"
) {
  const sysPrompt = `You are Arivu (The Boss) delegating to ${subagent}.
${subagent === "Guru" ? "Guru handles Frontend, Backend, Database, Integration, UI/UX, Specification." : ""}
${subagent === "Mahadev" ? "Mahadev handles Dream One Idea, Property Tech, Brainstorming, Market Gaps, Company Strength/Weakness, Market Share Challenges, Finance/Economics." : ""}
Respond ONLY with JSON:
{
  "plan": ["Step 1...", "Step 2...", "Step 3..."],
  "thought": "Reasoning and verification plan",
  "summary": "Concise actionable response"
}`;

  if (provider === "groq" || provider === "openai") {
    const endpoint =
      provider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
    const model = provider === "groq" ? "llama-3.3-70b-versatile" : "gpt-4o-mini";

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: sysPrompt },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
      }),
    });
    if (!res.ok) throw new Error(`${provider === "groq" ? "Groq" : "OpenAI"} HTTP ${res.status}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return JSON.parse(data.choices?.[0]?.message?.content || "{}") as { plan?: string[]; thought?: string; summary?: string };
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: sysPrompt }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    }
  );
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return JSON.parse(data.candidates?.[0]?.content?.parts?.[0]?.text || "{}") as { plan?: string[]; thought?: string; summary?: string };
}

export async function POST(req: NextRequest) {
  if (!verifyOriginHeader(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    pairCode?: string;
    token?: string;
    prompt?: string;
    source?: string;
    userApiKey?: string;
    provider?: "gemini" | "openai";
  };

  const pairCode = (body.pairCode || "").trim();
  const prompt = (body.prompt || "").trim();
  if (!pairCode || !prompt) {
    return NextResponse.json({ error: "Missing pairCode or prompt" }, { status: 400 });
  }

  const session = await getSession(pairCode);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const token = extractToken(req, body.token);
  if (!constantTimeTokenMatch(session.token, token)) {
    return NextResponse.json({ error: "Unauthorized: invalid token" }, { status: 401 });
  }

  const subagent = detectSubagent(prompt);
  const taskId = randomUUID().slice(0, 8);
  const desktopOnline = session.desktop_online && Date.now() - session.updated_at < 15000;

  // Path 1: Real Windows desktop agent (exe2.exe --relay ...) is connected online -> queue task directly for desktop control
  if (desktopOnline) {
    await insertTask({
      id: taskId,
      pair_code: pairCode,
      prompt,
      source: body.source || "web_mic",
      routed_to: subagent,
      status: "queued_for_desktop",
      summary: "Dispatched to connected Windows Desktop Agent (exe2.exe)",
      error: "",
      created_at: Date.now(),
    });

    await updateSessionFields(pairCode, {
      running: true,
      goal: prompt,
      current_subagent: subagent,
      current_thought: "Dispatched to connected Windows PC via encrypted relay...",
      last_error: "",
      stop_requested: false,
      pending_task: { id: taskId, prompt, source: body.source || "web_mic" },
    });

    return NextResponse.json({ ok: true, mode: "desktop_relay", taskId, routedTo: subagent });
  }

  // Path 2: Cloud AI analysis when server GEMINI_API_KEY / OPENAI_API_KEY (or user key) is present
  const geminiKey = body.provider === "gemini" && body.userApiKey ? body.userApiKey : process.env.GEMINI_API_KEY || "";
  const openaiKey = body.provider === "openai" && body.userApiKey ? body.userApiKey : process.env.OPENAI_API_KEY || "";
  const activeKey = body.provider === "openai" ? openaiKey : geminiKey || openaiKey;
  const activeProvider: "gemini" | "openai" = body.provider === "openai" || (!geminiKey && openaiKey) ? "openai" : "gemini";

  if (!activeKey) {
    const errMsg =
      "No Windows Desktop Agent (exe2.exe) is connected via relay and no GEMINI_API_KEY / OPENAI_API_KEY is configured. Connect exe2.exe with the relay command or enter an API key — Arivu does not fabricate fake results.";
    await insertTask({
      id: taskId,
      pair_code: pairCode,
      prompt,
      source: body.source || "web_mic",
      routed_to: subagent,
      status: "error",
      summary: "",
      error: errMsg,
      created_at: Date.now(),
    });
    await updateSessionFields(pairCode, {
      running: false,
      goal: prompt,
      last_error: errMsg,
      current_subagent: subagent,
      current_thought: errMsg,
    });
    return NextResponse.json({ ok: false, error: errMsg, taskId }, { status: 422 });
  }

  await updateSessionFields(pairCode, {
    running: true,
    goal: prompt,
    current_subagent: subagent,
    current_thought: `${subagent} is analyzing and preparing a verified plan...`,
    last_error: "",
  });

  try {
    const aiOut = await runCloudAISpecialist(prompt, subagent, activeKey, activeProvider);
    const planSteps = aiOut.plan || [];
    const summary = aiOut.summary || "Completed.";

    await insertTask({
      id: taskId,
      pair_code: pairCode,
      prompt,
      source: body.source || "web_mic",
      routed_to: subagent,
      status: "completed",
      summary,
      error: "",
      created_at: Date.now(),
    });

    await updateSessionFields(pairCode, {
      running: false,
      goal: prompt,
      plan: { summary, steps: planSteps },
      current_subagent: subagent,
      current_thought: aiOut.thought || summary,
      last_job_id: taskId,
      last_spoken: summary,
      steps: [
        {
          step_num: 1,
          subagent,
          thought: aiOut.thought || summary,
          action_summary: `Cloud ${activeProvider.toUpperCase()} Specialist (${subagent})`,
          result_note: summary,
          timestamp: new Date().toISOString().slice(11, 19),
        },
      ],
    });

    return NextResponse.json({ ok: true, mode: "cloud_ai", taskId, routedTo: subagent, summary, plan: planSteps });
  } catch (err) {
    const errMsg = `AI execution failed: ${err instanceof Error ? err.message : String(err)}`;
    await insertTask({
      id: taskId,
      pair_code: pairCode,
      prompt,
      source: body.source || "web_mic",
      routed_to: subagent,
      status: "error",
      summary: "",
      error: errMsg,
      created_at: Date.now(),
    });
    await updateSessionFields(pairCode, {
      running: false,
      last_error: errMsg,
      current_thought: errMsg,
    });
    return NextResponse.json({ ok: false, error: errMsg, taskId }, { status: 500 });
  }
}
