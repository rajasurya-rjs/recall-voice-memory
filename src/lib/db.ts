import fs from "fs";
import path from "path";
import crypto from "crypto";
import type { DB } from "./types";
import { buildSeed } from "./seed";

// Local single-user demo store (hackathon build). Production swaps this for
// Supabase Postgres with RLS — schema in PRD §K.
// On Vercel only /tmp is writable (ephemeral per instance; sample data re-seeds on a cold start).
export const DATA_DIR = process.env.VERCEL ? "/tmp/recall-data" : path.join(/*turbopackIgnore: true*/ process.cwd(), ".data");
export const AUDIO_DIR = path.join(DATA_DIR, "audio");
const DB_FILE = path.join(DATA_DIR, "db.json");

let queue: Promise<unknown> = Promise.resolve();

function load(): DB {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const fresh: DB = { sessions: [], segments: [], memories: [], seeded: false };
    seedInto(fresh);
    save(fresh);
    return fresh;
  }
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8")) as DB;
}

function save(db: DB) {
  const tmp = DB_FILE + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function seedInto(db: DB) {
  const seed = buildSeed();
  db.sessions.push(...seed.sessions);
  db.segments.push(...seed.segments);
  db.memories.push(...seed.memories);
  db.seeded = true;
}

export function readDB(): DB {
  return load();
}

/** Serialized read-modify-write so concurrent requests don't clobber each other. */
export function mutate<T>(fn: (db: DB) => T): Promise<T> {
  const run = queue.then(() => {
    const db = load();
    const out = fn(db);
    save(db);
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

export function resetSample(): Promise<void> {
  return mutate((db) => {
    const ids = new Set(db.sessions.filter((s) => s.sample).map((s) => s.id));
    db.sessions = db.sessions.filter((s) => !ids.has(s.id));
    db.segments = db.segments.filter((s) => !ids.has(s.sessionId));
    db.memories = db.memories.filter((m) => !ids.has(m.sessionId));
    seedInto(db);
  });
}
