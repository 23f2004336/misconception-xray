/**
 * The student's profile, shared by every screen. Loaded once from on-device
 * storage (IndexedDB); every change is saved straight back.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Evidence } from '../../engine/detective';
import { emptyProfile, recordEvidence, type Profile } from '../../engine/profile';
import { openStore, type ActivityRecord, type Store } from '../../storage/store';

interface ProfileApi {
  ready: boolean;
  /** false when the browser blocks storage: progress lasts only for this tab. */
  persistent: boolean;
  profile: Profile;
  /** Bumps whenever data changes, so screens can refresh activity lists. */
  version: number;
  record(evidence: Evidence[], activity: ActivityRecord): Promise<void>;
  listActivity(limit?: number): Promise<ActivityRecord[]>;
  exportAll(): Promise<string>;
  importAll(json: string): Promise<void>;
  clearAll(): Promise<void>;
}

const Ctx = createContext<ProfileApi | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store | null>(null);
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [version, setVersion] = useState(0);
  // Saves run one after another, never interleaved, so no answer is lost.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const serial = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(task, task);
    queue.current = run.catch(() => {});
    return run;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const s = await openStore();
      const p = await s.loadProfile();
      if (cancelled) return;
      setStore(s);
      setProfile(p);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const record = useCallback(
    (evidence: Evidence[], activity: ActivityRecord) =>
      serial(async () => {
        if (!store) return;
        const next = recordEvidence(await store.loadProfile(), evidence, activity.at);
        await store.saveProfile(next);
        await store.addActivity(activity);
        setProfile(next);
        setVersion((v) => v + 1);
      }),
    [store, serial],
  );

  const reload = useCallback(async () => {
    if (!store) return;
    setProfile(await store.loadProfile());
    setVersion((v) => v + 1);
  }, [store]);

  const api = useMemo<ProfileApi>(
    () => ({
      ready: store !== null,
      persistent: store?.persistent ?? true,
      profile,
      version,
      record,
      listActivity: async (limit) => (store ? store.listActivity(limit) : []),
      exportAll: async () => (store ? store.exportAll() : ''),
      importAll: (json) =>
        serial(async () => {
          if (!store) return;
          await store.importAll(json);
          await reload();
        }),
      clearAll: () =>
        serial(async () => {
          if (!store) return;
          await store.clearAll();
          await reload();
        }),
    }),
    [store, profile, version, record, reload, serial],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useProfile(): ProfileApi {
  const api = useContext(Ctx);
  if (!api) throw new Error('useProfile must be used inside <ProfileProvider>');
  return api;
}
