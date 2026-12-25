# Arivu Boss — Vercel Full-Stack Website + Hardened Windows Relay

One-page voice workspace that detects your laptop/desktop microphone automatically, pairs any phone mic over HTTPS QR code when needed, drives a 3D star-warp execution field while working, and persists tasks/approvals in Postgres (Vercel) or SQLite (local).

## Deploy to Vercel

1. Push `/home/antigravity/arivu-web` to GitHub (or run `npx vercel --prod` inside `arivu-web/`).
2. Connect a Vercel Postgres / Neon database (`POSTGRES_URL` or `DATABASE_URL`) in Vercel Project Environment Variables.
3. Optional: add `GEMINI_API_KEY` or `OPENAI_API_KEY` in Vercel Environment Variables.
4. Open your deployed `https://<your-app>.vercel.app`, download `exe2.zip` from `/downloads/exe2.zip`, and run the exact relay command shown on the page:
   ```bat
   exe2.exe --relay https://<your-app>.vercel.app --pair-code <CODE> --token <TOKEN>
   ```
