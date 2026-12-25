import { Pool } from "pg";
import path from "node:path";
import fs from "node:fs";

export interface StepRecord {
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

export interface PendingApproval {
  id: string;
  action: string;
  detail: string;
  thought: string;
}

export interface ExecutionPlan {
  summary: string;
  steps: string[];
}

export interface SessionRecord {
  pair_code: string;
  token: string;
  desktop_online: boolean;
  running: boolean;
  goal: string;
  plan: ExecutionPlan | null;
  current_subagent: string;
  current_thought: string;
  last_error: string;
  pending_approval: PendingApproval | null;
  steps: StepRecord[];
  last_job_id: string;
  last_spoken: string;
  screenshot_b64: string;
  pending_task: { id: string; prompt: string; source: string } | null;
  approval_decision: { approvalId: string; approved: boolean } | null;
  stop_requested: boolean;
  updated_at: number;
}

export interface TaskRecord {
  id: string;
  pair_code: string;
  prompt: string;
  source: string;
  routed_to: string;
  status: string;
  summary: string;
  error: string;
  created_at: number;
}

const PG_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL || "";

let pgPool: Pool | null = null;
let pgInitialized = false;

interface SqliteDB {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: unknown[]): unknown;
    get(...params: unknown[]): Record<string, unknown> | undefined;
    all(...params: unknown[]): Record<string, unknown>[];
  };
}

let sqliteDb: SqliteDB | null = null;

function getSqlite(): SqliteDB {
  if (sqliteDb) return sqliteDb;
  const mod = (process as unknown as { getBuiltinModule?: (id: string) => { DatabaseSync: new (p: string) => SqliteDB } }).getBuiltinModule?.("node:sqlite");
  if (!mod) {
    throw new Error("Neither POSTGRES_URL/DATABASE_URL nor Node 22 node:sqlite is available.");
  }
  const dir = process.env.VERCEL ? "/tmp" : path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  const dbPath = path.join(dir, "arivu.db");
  const db = new mod.DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS arivu_sessions (
      pair_code TEXT PRIMARY KEY,
      token TEXT NOT NULL,
      desktop_online INTEGER DEFAULT 0,
      running INTEGER DEFAULT 0,
      goal TEXT DEFAULT '',
      plan_json TEXT DEFAULT '',
      current_subagent TEXT DEFAULT 'Arivu',
      current_thought TEXT DEFAULT '',
      last_error TEXT DEFAULT '',
      pending_approval_json TEXT DEFAULT '',
      steps_json TEXT DEFAULT '[]',
      last_job_id TEXT DEFAULT '',
      last_spoken TEXT DEFAULT '',
      screenshot_b64 TEXT DEFAULT '',
      pending_task_json TEXT DEFAULT '',
      approval_decision_json TEXT DEFAULT '',
      stop_requested INTEGER DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS arivu_tasks (
      id TEXT PRIMARY KEY,
      pair_code TEXT NOT NULL,
      prompt TEXT NOT NULL,
      source TEXT NOT NULL,
      routed_to TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT DEFAULT '',
      error TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );
  `);
  sqliteDb = db;
  return db;
}

async function getPg(): Promise<Pool> {
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: PG_URL,
      ssl: PG_URL.includes("localhost") ? undefined : { rejectUnauthorized: false },
    });
  }
  if (!pgInitialized) {
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS arivu_sessions (
        pair_code TEXT PRIMARY KEY,
        token TEXT NOT NULL,
        desktop_online BOOLEAN DEFAULT FALSE,
        running BOOLEAN DEFAULT FALSE,
        goal TEXT DEFAULT '',
        plan_json TEXT DEFAULT '',
        current_subagent TEXT DEFAULT 'Arivu',
        current_thought TEXT DEFAULT '',
        last_error TEXT DEFAULT '',
        pending_approval_json TEXT DEFAULT '',
        steps_json TEXT DEFAULT '[]',
        last_job_id TEXT DEFAULT '',
        last_spoken TEXT DEFAULT '',
        screenshot_b64 TEXT DEFAULT '',
        pending_task_json TEXT DEFAULT '',
        approval_decision_json TEXT DEFAULT '',
        stop_requested BOOLEAN DEFAULT FALSE,
        updated_at BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS arivu_tasks (
        id TEXT PRIMARY KEY,
        pair_code TEXT NOT NULL,
        prompt TEXT NOT NULL,
        source TEXT NOT NULL,
        routed_to TEXT NOT NULL,
        status TEXT NOT NULL,
        summary TEXT DEFAULT '',
        error TEXT DEFAULT '',
        created_at BIGINT NOT NULL
      );
    `);
    pgInitialized = true;
  }
  return pgPool;
}

export function getDatabaseEngineName(): "postgres" | "sqlite" {
  return PG_URL ? "postgres" : "sqlite";
}

function safeParseJSON<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapSessionRow(row: Record<string, unknown>): SessionRecord {
  return {
    pair_code: String(row.pair_code ?? ""),
    token: String(row.token ?? ""),
    desktop_online: Boolean(row.desktop_online),
    running: Boolean(row.running),
    goal: String(row.goal ?? ""),
    plan: safeParseJSON<ExecutionPlan | null>(row.plan_json, null),
    current_subagent: String(row.current_subagent ?? "Arivu"),
    current_thought: String(row.current_thought ?? ""),
    last_error: String(row.last_error ?? ""),
    pending_approval: safeParseJSON<PendingApproval | null>(row.pending_approval_json, null),
    steps: safeParseJSON<StepRecord[]>(row.steps_json, []),
    last_job_id: String(row.last_job_id ?? ""),
    last_spoken: String(row.last_spoken ?? ""),
    screenshot_b64: String(row.screenshot_b64 ?? ""),
    pending_task: safeParseJSON<{ id: string; prompt: string; source: string } | null>(row.pending_task_json, null),
    approval_decision: safeParseJSON<{ approvalId: string; approved: boolean } | null>(row.approval_decision_json, null),
    stop_requested: Boolean(row.stop_requested),
    updated_at: Number(row.updated_at ?? Date.now()),
  };
}

export async function createSession(pairCode: string, token: string): Promise<SessionRecord> {
  const now = Date.now();
  if (PG_URL) {
    const pool = await getPg();
    await pool.query(
      `INSERT INTO arivu_sessions (pair_code, token, updated_at) VALUES ($1, $2, $3)
       ON CONFLICT (pair_code) DO UPDATE SET token = EXCLUDED.token, updated_at = EXCLUDED.updated_at`,
      [pairCode, token, now]
    );
  } else {
    const db = getSqlite();
    db.prepare(
      `INSERT INTO arivu_sessions (pair_code, token, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(pair_code) DO UPDATE SET token = excluded.token, updated_at = excluded.updated_at`
    ).run(pairCode, token, now);
  }
  const s = await getSession(pairCode);
  if (!s) throw new Error("Failed to create session");
  return s;
}

export async function getSession(pairCode: string): Promise<SessionRecord | null> {
  if (PG_URL) {
    const pool = await getPg();
    const res = await pool.query(`SELECT * FROM arivu_sessions WHERE pair_code = $1 LIMIT 1`, [pairCode]);
    if (res.rows.length === 0) return null;
    return mapSessionRow(res.rows[0]);
  }
  const db = getSqlite();
  const row = db.prepare(`SELECT * FROM arivu_sessions WHERE pair_code = ? LIMIT 1`).get(pairCode);
  return row ? mapSessionRow(row) : null;
}

export async function updateSessionFields(pairCode: string, patch: Partial<SessionRecord>): Promise<void> {
  const now = Date.now();
  const existing = await getSession(pairCode);
  if (!existing) return;

  const merged: SessionRecord = { ...existing, ...patch, updated_at: now };
  const planJson = merged.plan ? JSON.stringify(merged.plan) : "";
  const aprJson = merged.pending_approval ? JSON.stringify(merged.pending_approval) : "";
  const stepsJson = JSON.stringify(merged.steps ?? []);
  const pendingTaskJson = merged.pending_task ? JSON.stringify(merged.pending_task) : "";
  const aprDecJson = merged.approval_decision ? JSON.stringify(merged.approval_decision) : "";

  if (PG_URL) {
    const pool = await getPg();
    await pool.query(
      `UPDATE arivu_sessions SET
        desktop_online = $1, running = $2, goal = $3, plan_json = $4,
        current_subagent = $5, current_thought = $6, last_error = $7,
        pending_approval_json = $8, steps_json = $9, last_job_id = $10,
        last_spoken = $11, screenshot_b64 = $12, pending_task_json = $13,
        approval_decision_json = $14, stop_requested = $15, updated_at = $16
      WHERE pair_code = $17`,
      [
        merged.desktop_online, merged.running, merged.goal, planJson,
        merged.current_subagent, merged.current_thought, merged.last_error,
        aprJson, stepsJson, merged.last_job_id, merged.last_spoken,
        merged.screenshot_b64, pendingTaskJson, aprDecJson, merged.stop_requested,
        now, pairCode,
      ]
    );
  } else {
    const db = getSqlite();
    db.prepare(
      `UPDATE arivu_sessions SET
        desktop_online = ?, running = ?, goal = ?, plan_json = ?,
        current_subagent = ?, current_thought = ?, last_error = ?,
        pending_approval_json = ?, steps_json = ?, last_job_id = ?,
        last_spoken = ?, screenshot_b64 = ?, pending_task_json = ?,
        approval_decision_json = ?, stop_requested = ?, updated_at = ?
      WHERE pair_code = ?`
    ).run(
      merged.desktop_online ? 1 : 0,
      merged.running ? 1 : 0,
      merged.goal,
      planJson,
      merged.current_subagent,
      merged.current_thought,
      merged.last_error,
      aprJson,
      stepsJson,
      merged.last_job_id,
      merged.last_spoken,
      merged.screenshot_b64,
      pendingTaskJson,
      aprDecJson,
      merged.stop_requested ? 1 : 0,
      now,
      pairCode
    );
  }
}

export async function insertTask(task: TaskRecord): Promise<void> {
  if (PG_URL) {
    const pool = await getPg();
    await pool.query(
      `INSERT INTO arivu_tasks (id, pair_code, prompt, source, routed_to, status, summary, error, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [task.id, task.pair_code, task.prompt, task.source, task.routed_to, task.status, task.summary, task.error, task.created_at]
    );
  } else {
    const db = getSqlite();
    db.prepare(
      `INSERT INTO arivu_tasks (id, pair_code, prompt, source, routed_to, status, summary, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(task.id, task.pair_code, task.prompt, task.source, task.routed_to, task.status, task.summary, task.error, task.created_at);
  }
}

export async function listTasks(pairCode: string, limit = 15): Promise<TaskRecord[]> {
  if (PG_URL) {
    const pool = await getPg();
    const res = await pool.query(
      `SELECT * FROM arivu_tasks WHERE pair_code = $1 ORDER BY created_at DESC LIMIT $2`,
      [pairCode, limit]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      pair_code: String(r.pair_code),
      prompt: String(r.prompt),
      source: String(r.source),
      routed_to: String(r.routed_to),
      status: String(r.status),
      summary: String(r.summary ?? ""),
      error: String(r.error ?? ""),
      created_at: Number(r.created_at),
    }));
  }
  const db = getSqlite();
  const rows = db.prepare(`SELECT * FROM arivu_tasks WHERE pair_code = ? ORDER BY created_at DESC LIMIT ?`).all(pairCode, limit);
  return rows.map((r) => ({
    id: String(r.id),
    pair_code: String(r.pair_code),
    prompt: String(r.prompt),
    source: String(r.source),
    routed_to: String(r.routed_to),
    status: String(r.status),
    summary: String(r.summary ?? ""),
    error: String(r.error ?? ""),
    created_at: Number(r.created_at),
  }));
}
