"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import StarWarpCanvas from "./StarWarpCanvas";

interface ExecutionPlan {
  summary: string;
  steps: string[];
}

interface PendingApproval {
  id: string;
  action: string;
  detail: string;
  thought: string;
}

interface StepRecord {
  step_num: number;
  subagent: string;
  thought: string;
  rectification?: string;
  expected_result?: string;
  verified_prev?: string;
  action_summary: string;
  result_note: string;
  approval_status?: string;
  timestamp: string;
}

interface TaskRecord {
  id: string;
  prompt: string;
  source: string;
  routed_to: string;
  status: string;
  summary: string;
  error: string;
  created_at: number;
}

type MicDetectState = "checking" | "detected" | "missing" | "denied";

export default function ArivuWorkspace() {
  const [pairCode, setPairCode] = useState("");
  const [token, setToken] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [phoneUrl, setPhoneUrl] = useState("");
  const [relayCommand, setRelayCommand] = useState("");
  const [dbEngine, setDbEngine] = useState("sqlite");

  const [micState, setMicState] = useState<MicDetectState>("checking");
  const [micDetail, setMicDetail] = useState("Scanning laptop/desktop audio inputs...");
  const [listening, setListening] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [provider, setProvider] = useState<"groq" | "gemini" | "openai">("groq");
  const [userApiKey, setUserApiKey] = useState("");

  const [desktopOnline, setDesktopOnline] = useState(false);
  const [running, setRunning] = useState(false);
  const [warpBoost, setWarpBoost] = useState(false);
  const [goal, setGoal] = useState("");
  const [plan, setPlan] = useState<ExecutionPlan | null>(null);
  const [thought, setThought] = useState("");
  const [lastError, setLastError] = useState("");
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);
  const [steps, setSteps] = useState<StepRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [screenshotB64, setScreenshotB64] = useState("");

  const recognitionRef = useRef<{ start: () => void; stop: () => void } | null>(null);

  const detectDesktopMicrophone = useCallback(async () => {
    setMicState("checking");
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
      setMicState("missing");
      setMicDetail("Browser audio API unavailable — scan the QR code to connect your phone mic.");
      return;
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter((d) => d.kind === "audioinput");
      if (audioInputs.length === 0) {
        setMicState("missing");
        setMicDetail("No microphone detected on this PC — connect your phone via the QR code below.");
        return;
      }

      // Probe stream briefly if labels are hidden (indicates permission not yet granted)
      if (audioInputs.every((d) => !d.label)) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
          const refreshed = await navigator.mediaDevices.enumerateDevices();
          const named = refreshed.filter((d) => d.kind === "audioinput" && d.label);
          if (named.length > 0) {
            setMicState("detected");
            setMicDetail(`Microphone ready: ${named[0].label}`);
            return;
          }
        } catch (err) {
          const name = err instanceof Error ? err.name : "";
          if (name === "NotFoundError" || name === "DevicesNotFoundError") {
            setMicState("missing");
            setMicDetail("No microphone hardware found — connect your phone via the QR code.");
            return;
          }
          setMicState("denied");
          setMicDetail("Desktop mic blocked or unavailable — connect your phone via QR code instead.");
          return;
        }
      }

      setMicState("detected");
      setMicDetail(`Microphone ready: ${audioInputs[0].label || "System Default Mic"}`);
    } catch {
      setMicState("missing");
      setMicDetail("Could not access desktop microphone — connect your phone via QR code.");
    }
  }, []);

  const initSession = useCallback(async () => {
    const res = await fetch("/api/session", { method: "POST" });
    if (!res.ok) return;
    const data = await res.json();
    setPairCode(data.pairCode);
    setToken(data.token);
    setQrDataUrl(data.qrDataUrl);
    setPhoneUrl(data.phoneUrl);
    setRelayCommand(data.relayCommand);
    setDbEngine(data.dbEngine || "sqlite");
  }, []);

  useEffect(() => {
    initSession();
    detectDesktopMicrophone();
    if (navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener("devicechange", detectDesktopMicrophone);
      return () => navigator.mediaDevices.removeEventListener("devicechange", detectDesktopMicrophone);
    }
  }, [initSession, detectDesktopMicrophone]);

  const pollSession = useCallback(async () => {
    if (!pairCode || !token) return;
    try {
      const res = await fetch(`/api/session?pairCode=${encodeURIComponent(pairCode)}`, {
        headers: { "X-Arivu-Token": token },
      });
      if (!res.ok) return;
      const d = await res.json();
      setDesktopOnline(Boolean(d.desktopOnline));
      setRunning(Boolean(d.running));
      setGoal(d.goal || "");
      setPlan(d.plan || null);
      setThought(d.currentThought || "");
      setLastError(d.lastError || "");
      setPendingApproval(d.pendingApproval || null);
      setSteps(d.steps || []);
      setTasks(d.tasks || []);
      setScreenshotB64(d.screenshotB64 || "");
      if (d.dbEngine) setDbEngine(d.dbEngine);
    } catch {
      // ignore transient network errors
    }
  }, [pairCode, token]);

  useEffect(() => {
    const id = setInterval(pollSession, 1600);
    return () => clearInterval(id);
  }, [pollSession]);

  async function submitCommand(text: string, source = "desktop_web") {
    const clean = text.trim();
    if (!clean || !pairCode || !token) return;
    setLastError("");
    setWarpBoost(true);
    setRunning(true);

    const res = await fetch("/api/command", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Arivu-Token": token,
      },
      body: JSON.stringify({
        pairCode,
        token,
        prompt: clean,
        source,
        userApiKey: userApiKey.trim() || undefined,
        provider,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setLastError(data.error || `Request failed (${res.status})`);
      setRunning(false);
    }
    setTimeout(() => setWarpBoost(false), 2600);
    pollSession();
  }

  function startDesktopVoice() {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setMicState("missing");
      setMicDetail("Speech recognition unsupported in this desktop browser — scan QR to use phone mic.");
      return;
    }
    const rec = new SR();
    rec.lang = "en-US";
    recognitionRef.current = rec;
    setListening(true);
    rec.onresult = (e) => {
      const t = e.results[0][0].transcript;
      setPrompt(t);
      submitCommand(t, "desktop_mic");
    };
    rec.onerror = () => {
      setListening(false);
      setMicState("denied");
      setMicDetail("Desktop mic blocked — scan the QR code to use your phone mic.");
    };
    rec.onend = () => setListening(false);
    rec.start();
  }

  async function handleApproval(approved: boolean) {
    if (!pendingApproval) return;
    await fetch("/api/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Arivu-Token": token },
      body: JSON.stringify({ pairCode, token, approvalId: pendingApproval.id, approved }),
    });
    pollSession();
  }

  async function handleStop() {
    await fetch("/api/stop", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Arivu-Token": token },
      body: JSON.stringify({ pairCode, token }),
    });
    setRunning(false);
    setWarpBoost(false);
    pollSession();
  }

  const needsPhonePrompt = micState === "missing" || micState === "denied";

  return (
    <>
      <StarWarpCanvas active={running || warpBoost} />

      <main className="page-shell">
        <header className="topbar">
          <div className="brand-title">Arivu Boss</div>
          <div className="status-row">
            <span className={`tag ${desktopOnline ? "tag-ok" : "tag-warn"}`}>
              {desktopOnline ? "PC Relay Online (exe2.exe)" : "PC Relay Offline"}
            </span>
            <span className="tag">DB: {dbEngine.toUpperCase()}</span>
            <span className="tag">Token Auth Active</span>
            {running && (
              <button type="button" className="btn btn-danger" onClick={handleStop}>
                Stop Task
              </button>
            )}
          </div>
        </header>

        <section className="hero">
          <h1>Speak on your phone or laptop; Arivu verifies and executes on your PC.</h1>
          <p>
            One-page voice workspace coordinating Arivu (Boss), Guru (Coder), and Mahadev (Analyst) with token-gated
            API routes, shell/file approval gates, and a live 3D star-warp execution field.
          </p>
        </section>

        {/* Automatic Mic Detection Banner */}
        <section className={`mic-banner ${needsPhonePrompt ? "needs-phone" : ""}`}>
          <div>
            <strong>
              {micState === "checking" && "Checking laptop/desktop microphone..."}
              {micState === "detected" && "Laptop / Desktop Microphone Ready"}
              {needsPhonePrompt && "Phone Microphone Recommended — Scan QR to Connect"}
            </strong>
            <div className="muted">{micDetail}</div>
          </div>
          <div className="status-row">
            {micState === "detected" && (
              <button type="button" className="btn btn-primary" onClick={startDesktopVoice}>
                {listening ? "Listening..." : "Speak on Desktop Mic"}
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={detectDesktopMicrophone}>
              Re-scan Mic
            </button>
          </div>
        </section>

        <div className="main-grid">
          {/* Left Column: Command, Plan, Approvals, Verified Steps, Roster */}
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <section className="panel">
              <h2>Send Voice or Text Goal</h2>
              <form
                className="form-inline"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitCommand(prompt, "desktop_text");
                }}
              >
                <input
                  id="goal-input"
                  className="input"
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g. Go to Figma and design a 3D grocery website, or analyze PropTech market gaps..."
                />
                <button id="run-goal-btn" type="submit" className="btn btn-primary">
                  {running ? "Running..." : "Start 3D Execute"}
                </button>
              </form>

              <div className="form-inline">
                <select
                  className="select"
                  value={provider}
                  onChange={(e) => {
                    const v = e.target.value;
                    setProvider(v === "openai" ? "openai" : v === "gemini" ? "gemini" : "groq");
                  }}
                >
                  <option value="groq">Groq (Free Tier · Llama 3.3 70B)</option>
                  <option value="gemini">Google Gemini (Free Tier)</option>
                  <option value="openai">OpenAI GPT-4o</option>
                </select>
                <input
                  className="input"
                  type="password"
                  value={userApiKey}
                  onChange={(e) => setUserApiKey(e.target.value)}
                  placeholder="Optional free key (GROQ_API_KEY / GEMINI_API_KEY)"
                />
              </div>

              {lastError && <div className="error-box">{lastError}</div>}

              {pendingApproval && (
                <div className="approval-box">
                  <strong>Human Approval Required ({pendingApproval.action})</strong>
                  <div style={{ marginTop: "4px", wordBreak: "break-word" }}>{pendingApproval.detail}</div>
                  <div className="muted" style={{ marginTop: "4px" }}>{pendingApproval.thought}</div>
                  <div className="status-row" style={{ marginTop: "10px" }}>
                    <button type="button" className="btn btn-ok" onClick={() => handleApproval(true)}>
                      Approve Action
                    </button>
                    <button type="button" className="btn btn-danger" onClick={() => handleApproval(false)}>
                      Reject
                    </button>
                  </div>
                </div>
              )}

              {plan && plan.steps?.length > 0 && (
                <div className="step-item">
                  <strong>Plan Before Acting</strong>
                  <div className="muted" style={{ marginTop: "2px" }}>{plan.summary}</div>
                  <ol style={{ margin: "6px 0 0 18px", padding: 0 }}>
                    {plan.steps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ol>
                </div>
              )}

              {thought && (
                <div className="muted">
                  <strong>Live Status:</strong> {thought}
                </div>
              )}
            </section>

            {/* Subagent Roster */}
            <section className="panel">
              <h3>Specialist Subagents</h3>
              <div className="agent-roster">
                <div className="agent-tile">
                  <strong>Arivu (Boss)</strong>
                  <div className="muted">Voice routing, plan verification, approvals, and kill-switch (`Ctrl+Shift+X`).</div>
                </div>
                <div className="agent-tile">
                  <strong>Guru (Coder)</strong>
                  <div className="muted">Frontend, Backend, Database, Integration, UI/UX, Specification.</div>
                </div>
                <div className="agent-tile">
                  <strong>Mahadev (Analyst)</strong>
                  <div className="muted">Dream One Idea, PropTech, Market Gaps, SWOT, Market Share, Economics.</div>
                </div>
              </div>
            </section>

            {/* Verified Steps & Database Task History */}
            <section className="panel">
              <h3>Verified Execution Log &amp; Database History</h3>
              {steps.length === 0 && tasks.length === 0 ? (
                <div className="muted">No tasks recorded for session {pairCode || "..."} yet.</div>
              ) : (
                <>
                  {steps.map((st) => (
                    <div key={st.step_num} className="step-item">
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                        <strong>
                          Step {st.step_num} · {st.subagent}
                        </strong>
                        <span className="muted">{st.timestamp}</span>
                      </div>
                      <div style={{ marginTop: "4px" }}>{st.thought}</div>
                      {st.verified_prev && <div className="muted">{st.verified_prev}</div>}
                      {st.rectification && (
                        <div style={{ color: "#fbbf24", marginTop: "4px" }}>Rectification: {st.rectification}</div>
                      )}
                      <div className="muted" style={{ marginTop: "4px" }}>
                        {st.action_summary} — {st.result_note}
                      </div>
                    </div>
                  ))}
                  {tasks.map((t) => (
                    <div key={t.id} className="step-item">
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                        <strong>
                          {t.routed_to} ({t.status})
                        </strong>
                        <span className="muted">{t.source}</span>
                      </div>
                      <div style={{ marginTop: "4px" }}>{t.prompt}</div>
                      {t.error ? (
                        <div style={{ color: "#fda4af", marginTop: "4px" }}>{t.error}</div>
                      ) : (
                        <div className="muted" style={{ marginTop: "4px" }}>{t.summary}</div>
                      )}
                    </div>
                  ))}
                </>
              )}
            </section>
          </div>

          {/* Right Column: HTTPS QR Phone Mic + Live Screen + exe2 Download */}
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <section className="panel">
              <h2>Connect Phone Mic (HTTPS QR)</h2>
              <p className="muted">
                {needsPhonePrompt
                  ? "No desktop mic found. Scan this QR code on your phone to use your phone microphone over HTTPS."
                  : "Scan anytime to control your PC wirelessly from your phone over HTTPS."}
              </p>

              <div className="qr-frame">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="Scan with phone camera for HTTPS microphone" />
                ) : (
                  <div className="muted">Generating authenticated QR...</div>
                )}
                {phoneUrl && (
                  <a href={phoneUrl} target="_blank" rel="noreferrer" className="btn btn-secondary">
                    Open Phone Mic View
                  </a>
                )}
              </div>
            </section>

            <section className="panel">
              <h2>Connect Windows Desktop (exe2.exe)</h2>
              <p className="muted">
                Download the hardened Windows executable and run this relay command to stream your screen and execute
                actions securely:
              </p>
              <a href="/downloads/exe2.zip" className="btn btn-primary">
                Download exe2.zip (Windows x64)
              </a>
              <div className="code-block">{relayCommand || "Creating pair token..."}</div>
              {screenshotB64 && (
                <div>
                  <div className="muted" style={{ marginBottom: "6px" }}>Live Desktop View</div>
                  <img
                    className="screen-img"
                    src={`data:image/png;base64,${screenshotB64}`}
                    alt="Live Windows Desktop"
                  />
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
