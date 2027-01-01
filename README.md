# Arivu Boss — Hosted AI Developer Platform & Voice-to-Desktop Multi-Agent Workspace

**An open-source AI developer tool and early-stage hosted cloud platform for voice-driven multi-agent orchestration and hardened desktop execution.**

Arivu Boss bridges cloud-hosted AI agent workflows with local developer environments. It provides a one-page voice workspace that automatically detects your laptop/desktop microphone, pairs any mobile mic over an encrypted HTTPS QR code, renders a real-time 3D star-warp execution field, and persists tasks and human-in-the-loop approvals in Postgres (cloud) or SQLite (local).

## Key Capabilities

- **Hosted Cloud Relay & Control Plane:** Deployable Next.js control plane with Postgres persistence for managing multi-agent tasks, sessions, and approvals.
- **Voice-to-Desktop Orchestration:** Automatic microphone detection with seamless mobile-to-desktop audio pairing via HTTPS QR code.
- **Hardened Windows Relay:** Secure local execution bridge (`exe2.exe`) authenticated via pairing codes and scoped tokens.
- **Multi-Model AI Support:** Configurable integration with Gemini (`GEMINI_API_KEY`) and OpenAI (`OPENAI_API_KEY`).

## Architecture

- **Web Platform:** Next.js (TypeScript) + 3D Starfield UI + REST/Relay API
- **Database:** Postgres (Vercel / Neon) or SQLite (local)
- **Desktop Agent:** Hardened Windows Relay (`exe2.exe`)

## Deploy to Vercel (Hosted Cloud Instance)

1. Push this repository to GitHub (or run `npx vercel --prod` from the project root).
2. Connect a Vercel Postgres / Neon database (`POSTGRES_URL` or `DATABASE_URL`) in Vercel Project Environment Variables.
3. Optional: add `GEMINI_API_KEY` or `OPENAI_API_KEY` in Vercel Environment Variables.
4. Open your deployed `https://<your-app>.vercel.app`, download `exe2.zip` from `/downloads/exe2.zip`, and run the exact relay command shown on the page:
   ```bat
   exe2.exe --relay https://<your-app>.vercel.app --pair-code <CODE> --token <TOKEN>
   ```

## Landing Page

A static overview landing page is available in [`docs/index.html`](./docs/index.html) and published via GitHub Pages.
