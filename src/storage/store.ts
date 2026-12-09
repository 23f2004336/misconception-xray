/**
 * On-device storage. Nothing ever leaves the student's browser.
 *
 * Uses IndexedDB (the browser's built-in database) through the tiny `idb`
 * library. If IndexedDB is unavailable (some private-browsing modes), we fall
 * back to memory so the app still works — and say so, because progress will
 * then be lost when the tab closes.
 *
 * Students own their data: they can export it to a file, import it on another
 * device, or delete everything. Imports are validated strictly: a file is
 * data, never code, and anything malformed is rejected.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { RULES_BY_ID } from '../engine/malrules';
import { emptyProfile, type Profile, type RuleStats } from '../engine/profile';

export interface ActivityRecord {
  id?: number;
  at: number;
  kind: 'xray' | 'detective';
  /** The problem and the student's lines (LaTeX). */
  latex: string[];
  /** Misconceptions shown in this activity. */
  ruleIds: string[];
  /** Was the final answer correct? null if it could not be decided. */
  correct: boolean | null;
}

export interface Store {
  /** false when using the in-memory fallback. */
  readonly persistent: boolean;
  loadProfile(): Promise<Profile>;
  saveProfile(profile: Profile): Promise<void>;
  addActivity(record: ActivityRecord): Promise<void>;
  /** Newest first. */
  listActivity(limit?: number): Promise<ActivityRecord[]>;
  exportAll(): Promise<string>;
  importAll(json: string): Promise<void>;
  clearAll(): Promise<void>;
}

const DB_NAME = 'misconception-x-ray';
const DB_VERSION = 1;
const PROFILE_KEY = 'me';
const MAX_ACTIVITY = 500;
const MAX_EVENTS_PER_RULE = 1000;
const EXPORT_FORMAT = 1;

interface XRaySchema extends DBSchema {
  profile: { key: string; value: Profile };
  activity: { key: number; value: ActivityRecord; indexes: { at: number } };
}

// ---------------------------------------------------------------------------
// Validation (used for imports, and defensively when loading)
// ---------------------------------------------------------------------------

const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 1e7;
const isTime = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;

export function validateProfile(raw: unknown): Profile {
  if (!raw || typeof raw !== 'object') throw new Error('Profile is missing.');
  const p = raw as { version?: unknown; rules?: unknown };
  if (p.version !== 1) throw new Error('Unsupported profile version.');
  if (!p.rules || typeof p.rules !== 'object' || Array.isArray(p.rules)) throw new Error('Profile rules are malformed.');
  const rules: Record<string, RuleStats> = {};
  for (const [id, s] of Object.entries(p.rules as Record<string, unknown>)) {
    if (!RULES_BY_ID.has(id)) continue; // unknown (e.g. from a newer version): skip safely
    const st = s as { exhibited?: unknown; avoided?: unknown; events?: unknown };
    if (!isCount(st.exhibited) || !isCount(st.avoided) || !Array.isArray(st.events)) {
      throw new Error(`Malformed data for "${id}".`);
    }
    const events = st.events.slice(-MAX_EVENTS_PER_RULE).map((e: unknown) => {
      const ev = e as { at?: unknown; exhibited?: unknown };
      if (!isTime(ev.at) || typeof ev.exhibited !== 'boolean') throw new Error(`Malformed event for "${id}".`);
      return { at: ev.at, exhibited: ev.exhibited };
    });
    rules[id] = { exhibited: st.exhibited, avoided: st.avoided, events };
  }
  return { version: 1, rules };
}

function validateActivity(raw: unknown): ActivityRecord {
  const a = raw as Partial<ActivityRecord>;
  if (!a || typeof a !== 'object') throw new Error('Activity record is malformed.');
  if (!isTime(a.at) || (a.kind !== 'xray' && a.kind !== 'detective')) throw new Error('Activity record is malformed.');
  if (!Array.isArray(a.latex) || !a.latex.every((l) => typeof l === 'string' && l.length < 2000)) throw new Error('Activity record is malformed.');
  if (!Array.isArray(a.ruleIds) || !a.ruleIds.every((r) => typeof r === 'string')) throw new Error('Activity record is malformed.');
  if (a.correct !== null && typeof a.correct !== 'boolean') throw new Error('Activity record is malformed.');
  return { at: a.at, kind: a.kind, latex: a.latex.slice(0, 20), ruleIds: a.ruleIds.filter((r) => RULES_BY_ID.has(r)), correct: a.correct };
}

interface ExportFile {
  app: 'misconception-x-ray';
  format: number;
  exportedAt: number;
  profile: Profile;
  activity: ActivityRecord[];
}

export function parseExport(json: string): { profile: Profile; activity: ActivityRecord[] } {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const f = data as Partial<ExportFile>;
  if (!f || f.app !== 'misconception-x-ray') throw new Error('This is not a Misconception X-Ray export.');
  if (f.format !== EXPORT_FORMAT) throw new Error('This export was made by an unsupported version.');
  if (!Array.isArray(f.activity)) throw new Error('Activity history is malformed.');
  return {
    profile: validateProfile(f.profile),
    activity: f.activity.slice(-MAX_ACTIVITY).map(validateActivity),
  };
}

function makeExport(profile: Profile, activity: ActivityRecord[]): string {
  const file: ExportFile = {
    app: 'misconception-x-ray',
    format: EXPORT_FORMAT,
    exportedAt: Date.now(),
    profile,
    activity: activity.map(({ id: _id, ...rest }) => rest),
  };
  return JSON.stringify(file, null, 2);
}

// ---------------------------------------------------------------------------
// IndexedDB store
// ---------------------------------------------------------------------------

class IndexedDbStore implements Store {
  readonly persistent = true;
  constructor(private db: IDBPDatabase<XRaySchema>) {}

  async loadProfile(): Promise<Profile> {
    const raw = await this.db.get('profile', PROFILE_KEY);
    if (!raw) return emptyProfile();
    try {
      return validateProfile(raw);
    } catch {
      return emptyProfile(); // corrupted data should never crash the app
    }
  }

  async saveProfile(profile: Profile): Promise<void> {
    await this.db.put('profile', profile, PROFILE_KEY);
  }

  async addActivity(record: ActivityRecord): Promise<void> {
    const { id: _id, ...rest } = record;
    const tx = this.db.transaction('activity', 'readwrite');
    await tx.store.add(rest as ActivityRecord);
    // Keep only the most recent records.
    const count = await tx.store.count();
    if (count > MAX_ACTIVITY) {
      let cursor = await tx.store.index('at').openCursor();
      for (let excess = count - MAX_ACTIVITY; cursor && excess > 0; excess--) {
        await cursor.delete();
        cursor = await cursor.continue();
      }
    }
    await tx.done;
  }

  async listActivity(limit = 50): Promise<ActivityRecord[]> {
    const out: ActivityRecord[] = [];
    let cursor = await this.db.transaction('activity').store.index('at').openCursor(null, 'prev');
    while (cursor && out.length < limit) {
      out.push(cursor.value);
      cursor = await cursor.continue();
    }
    return out;
  }

  async exportAll(): Promise<string> {
    return makeExport(await this.loadProfile(), (await this.listActivity(MAX_ACTIVITY)).reverse());
  }

  async importAll(json: string): Promise<void> {
    const { profile, activity } = parseExport(json); // validate BEFORE touching existing data
    const tx = this.db.transaction(['profile', 'activity'], 'readwrite');
    await tx.objectStore('activity').clear();
    for (const a of activity) await tx.objectStore('activity').add(a);
    await tx.objectStore('profile').put(profile, PROFILE_KEY);
    await tx.done;
  }

  async clearAll(): Promise<void> {
    const tx = this.db.transaction(['profile', 'activity'], 'readwrite');
    await tx.objectStore('profile').clear();
    await tx.objectStore('activity').clear();
    await tx.done;
  }
}

// ---------------------------------------------------------------------------
// In-memory fallback
// ---------------------------------------------------------------------------

export class MemoryStore implements Store {
  readonly persistent = false;
  private profile: Profile = emptyProfile();
  private activity: ActivityRecord[] = [];

  async loadProfile() {
    return this.profile;
  }
  async saveProfile(profile: Profile) {
    this.profile = profile;
  }
  async addActivity(record: ActivityRecord) {
    // Same ordering and limit as the IndexedDB store: by time, newest kept.
    this.activity = [...this.activity, record].sort((a, b) => a.at - b.at).slice(-MAX_ACTIVITY);
  }
  async listActivity(limit = 50) {
    return [...this.activity].reverse().slice(0, limit);
  }
  async exportAll() {
    return makeExport(this.profile, this.activity);
  }
  async importAll(json: string) {
    const { profile, activity } = parseExport(json);
    this.profile = profile;
    this.activity = activity;
  }
  async clearAll() {
    this.profile = emptyProfile();
    this.activity = [];
  }
}

/** Open the on-device store, falling back to memory if IndexedDB is unavailable. */
export async function openStore(name = DB_NAME): Promise<Store> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB unavailable');
    const db = await openDB<XRaySchema>(name, DB_VERSION, {
      upgrade(database) {
        database.createObjectStore('profile');
        const activity = database.createObjectStore('activity', { keyPath: 'id', autoIncrement: true });
        activity.createIndex('at', 'at');
      },
    });
    return new IndexedDbStore(db);
  } catch {
    return new MemoryStore();
  }
}
