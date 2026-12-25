"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import StarWarpCanvas from "@/components/StarWarpCanvas";

interface PendingApproval {
  id: string;
  action: string;
  detail: string;
  thought: string;
}

interface ExecutionPlan {
  summary: string;
  steps: string[];
}

function PhoneMicInner() {
  const params = useSearchParams();
  const pairCode = params.get("pairCode") || "";
  const token = params.get("token") || "";

  const [listening, setListening] = useState(false);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("Tap the orb and speak a command for your desktop.");
  const [textInput, setTextInput] = useState("");
  const [plan, setPlan] = useState<ExecutionPlan | null>(null);
  const [approval, setApproval] = useState<PendingApproval | null>(null);
  const [screenB64, setScreenB64] = useState("");
  const [lastSpokenJob, setLastSpokenJob] = useState("");

  const poll = useCallback(async () => {
    if (!pairCode || !token) return;
    try {
      const res = await fetch(`/api/session?pairCode=${encodeURIComponent(pairCode)}`, {
        headers: { "X-Arivu-Token": token },
      });
      if (!res.ok) return;
      const d = await res.json();
      setRunning(Boolean(d.running));
      setPlan(d.plan || null);
      setApproval(d.pendingApproval || null);
      setScreenB64(d.screenshotB64 || "");
      if (d.lastError) {
        setStatus(d.lastError);
      } else if (d.running && d.currentThought) {
        setStatus(`${d.currentSubagent}: ${d.currentThought}`);
      } else if (d.lastJobId && d.lastJobId !== lastSpokenJob) {
        setLastSpokenJob(d.lastJobId);
        setStatus(d.lastSpoken || "Completed.");
        if ("speechSynthesis" in window && d.lastSpoken) {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(new SpeechSynthesisUtterance(d.lastSpoken));
        }
      }
    } catch {
      // ignore transient poll errors
    }
  }, [pairCode, token, lastSpokenJob]);

  useEffect(() => {
    const id = setInterval(poll, 1400);
    return () => clearInterval(id);
  }, [poll]);

  async function sendPrompt(prompt: string) {
    const clean = prompt.trim();
    if (!clean) return;
    setRunning(true);
    setStatus(`Sending: "${clean}"`);
    const res = await fetch("/api/command", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Arivu-Token": token },
      body: JSON.stringify({ pairCode, token, prompt: clean, source: "phone_https_mic" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus(data.error || "Command error");
      setRunning(false);
    }
    poll();
  }

  function startPhoneMic() {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setStatus("Tap the text box below and use your phone keyboard microphone.");
      return;
    }
    const rec = new SR();
    rec.lang = "en-US";
    setListening(true);
    setStatus("Listening...");
    rec.onresult = (e) => sendPrompt(e.results[0][0].transcript);
    rec.onerror = () => {
      setListening(false);
      setStatus("Could not start voice capture — use keyboard dictation below.");
    };
    rec.onend = () => setListening(false);
    rec.start();
  }

  async function decideApproval(approved: boolean) {
    if (!approval) return;
    await fetch("/api/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Arivu-Token": token },
      body: JSON.stringify({ pairCode, token, approvalId: approval.id, approved }),
    });
    setApproval(null);
    poll();
  }

  async function stopTask() {
    await fetch("/api/stop", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Arivu-Token": token },
      body: JSON.stringify({ pairCode, token }),
    });
    setRunning(false);
  }

  if (!pairCode || !token) {
    return (
      <main className="phone-shell">
        <div className="panel">
          <h2>Invalid Pairing Link</h2>
          <p className="muted">Scan the QR code on the Arivu Boss desktop page to pair securely.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="phone-shell">
      <div>
        <h1 style={{ margin: 0, fontSize: "20px" }}>Arivu Phone Mic</h1>
        <div className="tag tag-ok" style={{ marginTop: "6px", display: "inline-block" }}>
          Paired: {pairCode}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "14px", width: "100%" }}>
        <button
          type="button"
          className={`mic-orb ${listening ? "listening" : running ? "working" : ""}`}
          onClick={startPhoneMic}
        >
          {listening ? "Listening..." : running ? "Working..." : "Tap to Speak"}
        </button>

        <div style={{ fontSize: "14px", color: "#cbd5e1", maxWidth: "340px" }}>{status}</div>

        {approval && (
          <div className="approval-box" style={{ width: "100%", textAlign: "left" }}>
            <strong>Approve Desktop Action?</strong>
            <div style={{ marginTop: "4px", wordBreak: "break-word" }}>
              {approval.action}: {approval.detail}
            </div>
            <div className="status-row" style={{ marginTop: "10px" }}>
              <button type="button" className="btn btn-ok" style={{ flex: 1 }} onClick={() => decideApproval(true)}>
                Approve
              </button>
              <button type="button" className="btn btn-danger" style={{ flex: 1 }} onClick={() => decideApproval(false)}>
                Reject
              </button>
            </div>
          </div>
        )}

        {plan && plan.steps?.length > 0 && (
          <div className="panel" style={{ width: "100%", textAlign: "left" }}>
            <h3>Plan</h3>
            <ol style={{ margin: "0 0 0 18px", padding: 0, fontSize: "13px" }}>
              {plan.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            {screenB64 && (
              <img className="screen-img" src={`data:image/png;base64,${screenB64}`} alt="Live PC View" />
            )}
          </div>
        )}
      </div>

      <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "10px" }}>
        {running && (
          <button type="button" className="btn btn-danger" style={{ width: "100%" }} onClick={stopTask}>
            STOP DESKTOP TASK
          </button>
        )}
        <form
          className="form-inline"
          onSubmit={(e) => {
            e.preventDefault();
            const v = textInput;
            setTextInput("");
            sendPrompt(v);
          }}
        >
          <input
            className="input"
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Or use keyboard mic..."
          />
          <button type="submit" className="btn btn-primary">
            Send
          </button>
        </form>
      </div>
    </main>
  );
}

export default function PhonePage() {
  return (
    <>
      <StarWarpCanvas active={false} />
      <Suspense fallback={<div className="phone-shell">Loading Arivu Phone Mic...</div>}>
        <PhoneMicInner />
      </Suspense>
    </>
  );
}
