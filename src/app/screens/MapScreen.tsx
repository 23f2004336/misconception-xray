/**
 * Personal Misconception Map: what the student tends to get wrong, what they
 * have mastered, and how that is changing. Everything comes from data stored
 * on this device; nothing is sent anywhere.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { frequentMisconceptions, overview, progressSeries, strengths, type RuleInsight, type Trend } from '../../engine/insights';
import { summarise, type RuleStatus } from '../../engine/profile';
import type { ActivityRecord } from '../../storage/store';
import { IconApprox, IconBeaker, IconCheck, IconLock, IconQuestion, IconScan, IconX } from '../components/Icons';
import { MathStatic } from '../components/Math';
import { ProgressChart } from '../components/ProgressChart';
import type { Navigate } from '../lib/nav';
import { useProfile } from '../lib/profile';

const PROGRESS_WINDOW = 8;

const STATUS: Record<RuleStatus, { label: string; icon: typeof IconCheck; cls: string }> = {
  misconception: { label: 'Misconception', icon: IconX, cls: 'border-bad/30 bg-bad-soft text-bad-strong' },
  developing: { label: 'Improving', icon: IconApprox, cls: 'border-warn/30 bg-warn-soft text-warn' },
  secure: { label: 'Secure', icon: IconCheck, cls: 'border-good/30 bg-good-soft text-good' },
  untested: { label: 'Not tested', icon: IconQuestion, cls: 'border-dashed border-line-strong bg-card text-muted' },
};

const TREND: Record<Trend, string> = {
  new: 'Not seen yet',
  'needs-practice': 'Showed up in your latest answer',
  improving: 'Improving: your last two chances were right',
  steady: 'Steady',
};

export function MapScreen({ navigate }: { navigate: Navigate }) {
  const { profile, ready, persistent, version, listActivity } = useProfile();
  const [activity, setActivity] = useState<ActivityRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    listActivity(6).then((a) => !cancelled && setActivity(a));
    return () => {
      cancelled = true;
    };
  }, [listActivity, version]);

  const data = useMemo(
    () => ({
      overview: overview(profile),
      topics: summarise(profile),
      work: frequentMisconceptions(profile),
      strong: strengths(profile),
      progress: progressSeries(profile, PROGRESS_WINDOW),
    }),
    [profile],
  );

  const empty = data.overview.opportunities === 0;

  return (
    <div className="space-y-8">
      <section className="animate-fade-up">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-accent">My Misconception Map</p>
        <h1 className="max-w-3xl text-4xl font-semibold leading-[1.08] sm:text-5xl">
          How you think, <span className="italic text-ink-soft">not just what you got wrong.</span>
        </h1>
        <p className="mt-4 flex max-w-2xl items-start gap-2 text-ink-soft">
          <IconLock size={18} className="mt-1 shrink-0" />
          {persistent
            ? 'Built from your X-Rays and Detective answers, and stored only in this browser.'
            : "Your browser is blocking storage (private mode?), so this map will be lost when you close the tab."}
        </p>
      </section>

      {!ready ? null : empty ? (
        <EmptyState navigate={navigate} />
      ) : (
        <>
          <Stats o={data.overview} />

          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <Panel title="Work on these" subtitle="Misconceptions you've shown, strongest first.">
              {data.work.length === 0 ? (
                <p className="text-sm text-muted">Nothing right now. Every misconception you've shown is now secure.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.work.map((r) => (
                    <WorkItem key={r.id} r={r} navigate={navigate} />
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Strengths" subtitle="Traps you reliably avoid.">
              {data.strong.length === 0 ? (
                <p className="text-sm text-muted">Answer a few more questions correctly and your strengths will show here.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {data.strong.map((r) => (
                    <li key={r.id} className="flex items-center gap-1.5 rounded-full bg-good-soft px-3 py-1 text-sm text-ink">
                      <IconCheck size={15} className="text-good" /> {r.title}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <Panel
            title="Learning progress"
            subtitle={`Share of your last ${PROGRESS_WINDOW} chances to make a misconception that you handled correctly.`}
          >
            <ProgressChart points={data.progress} window={PROGRESS_WINDOW} />
          </Panel>

          <section aria-label="Map by topic">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-2xl font-semibold">The map</h2>
              <Legend />
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.topics.map((t) => (
                <li key={t.topic} className="rounded-3xl border border-line bg-card p-5 shadow-card">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold">{t.label}</h3>
                    <span className="text-sm tabular-nums text-muted">{t.mastery === null ? '—' : `${Math.round(t.mastery * 100)}%`}</span>
                  </div>
                  <Meter value={t.mastery} />
                  <ul className="mt-4 space-y-1.5">
                    {t.rules.map((r) => {
                      const s = STATUS[r.status];
                      return (
                        <li key={r.id} className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${s.cls}`}>
                          <s.icon size={15} className="mt-0.5 shrink-0" />
                          <span className="text-ink">
                            {r.title}
                            <span className="sr-only"> ({s.label})</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          </section>

          <Panel title="Recent activity">
            <ul className="divide-y divide-line">
              {activity.map((a, i) => (
                <li key={a.id ?? i} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                  <span className="flex w-24 items-center gap-1.5 text-muted">
                    {a.kind === 'xray' ? <IconScan size={15} /> : <IconBeaker size={15} />}
                    {a.kind === 'xray' ? 'X-Ray' : 'Detective'}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    <MathStatic latex={a.latex[0] ?? ''} />
                  </span>
                  <span className={a.correct ? 'text-good' : a.correct === false ? 'text-bad-strong' : 'text-muted'}>
                    {a.correct ? 'Correct' : a.correct === false ? 'Mistake found' : 'Not checked'}
                  </span>
                  <span className="w-28 text-right text-muted">{new Date(a.at).toLocaleDateString()}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </>
      )}

      <DataControls />
    </div>
  );
}

// ---------------------------------------------------------------------------

function Stats({ o }: { o: ReturnType<typeof overview> }) {
  const tiles = [
    { label: 'Chances recorded', value: o.opportunities },
    { label: 'Misconceptions seen', value: o.misconceptionsSeen },
    { label: 'Secure concepts', value: o.secure },
    { label: 'Misconceptions overcome', value: o.overcome },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((t) => (
        <li key={t.label} className="rounded-2xl border border-line bg-card px-4 py-3 shadow-card">
          <div className="text-sm text-muted">{t.label}</div>
          <div className="mt-1 font-sans text-3xl font-semibold text-ink">{t.value}</div>
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-card p-5 shadow-card sm:p-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function WorkItem({ r, navigate }: { r: RuleInsight; navigate: Navigate }) {
  const s = STATUS[r.status];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1">
        <div className="font-medium text-ink">{r.title}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${s.cls}`}>
            <s.icon size={13} /> {s.label}
          </span>
          <span>
            shown {r.exhibited}×, avoided {r.avoided}×
          </span>
          <span>{TREND[r.trend]}</span>
        </div>
      </div>
      <button
        type="button"
        onClick={() => navigate({ tab: 'detective', suspects: [r.id], startedAt: Date.now() })}
        className="flex items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 text-sm font-medium text-ink-soft transition-colors hover:border-ink hover:text-ink"
      >
        <IconBeaker size={15} /> Test yourself
      </button>
    </li>
  );
}

function Meter({ value }: { value: number | null }) {
  return (
    <div className="mt-2 h-2 overflow-hidden rounded-full bg-accent-soft" aria-hidden>
      {value !== null && <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, value * 100)}%` }} />}
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-2 text-xs" aria-label="Legend">
      {(Object.keys(STATUS) as RuleStatus[]).map((k) => {
        const s = STATUS[k];
        return (
          <li key={k} className={`flex items-center gap-1 rounded-full border px-2 py-0.5 ${s.cls}`}>
            <s.icon size={12} /> {s.label}
          </li>
        );
      })}
    </ul>
  );
}

function EmptyState({ navigate }: { navigate: Navigate }) {
  return (
    <section className="film relative overflow-hidden rounded-3xl px-6 py-10 text-white shadow-lift sm:px-10">
      <span className="scanline animate-scan" aria-hidden />
      <h2 className="text-3xl font-semibold">Your map is empty, for now.</h2>
      <p className="mt-2 max-w-xl text-white/75">
        Every X-Ray you run and every Detective question you answer adds to it. After a few, you'll see which misconceptions
        keep coming back, and which ones you've beaten.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate({ tab: 'xray' })}
          className="flex items-center gap-2 rounded-full bg-white px-5 py-2.5 font-medium text-ink transition hover:bg-scan"
        >
          <IconScan size={17} /> X-Ray some working
        </button>
        <button
          type="button"
          onClick={() => navigate({ tab: 'detective' })}
          className="flex items-center gap-2 rounded-full border border-white/30 px-5 py-2.5 font-medium text-white transition hover:border-white"
        >
          <IconBeaker size={17} /> Start an investigation
        </button>
      </div>
    </section>
  );
}

/** Export, import and delete: the student owns their data. */
function DataControls() {
  const { exportAll, importAll, clearAll } = useProfile();
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    const blob = new Blob([await exportAll()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `misconception-x-ray-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage({ tone: 'good', text: 'Exported. Keep the file somewhere safe; it contains your learning history.' });
  };

  const doImport = async (file: File) => {
    try {
      if (file.size > 5_000_000) throw new Error('That file is too large to be an export.');
      await importAll(await file.text());
      setMessage({ tone: 'good', text: 'Imported. Your map now shows the data from that file.' });
    } catch (e) {
      setMessage({ tone: 'bad', text: `Nothing was changed. ${e instanceof Error ? e.message : String(e)}` });
    }
  };

  return (
    <section className="rounded-3xl border border-line bg-paper/60 p-5 sm:p-6" aria-label="Your data">
      <h2 className="text-lg font-semibold">Your data</h2>
      <p className="mt-0.5 text-sm text-muted">
        Move your map to another device, or remove it completely. Importing replaces what's here.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void doExport()} className="rounded-full border border-line-strong bg-card px-4 py-2 text-sm font-medium hover:border-ink">
          Export to a file
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} className="rounded-full border border-line-strong bg-card px-4 py-2 text-sm font-medium hover:border-ink">
          Import from a file
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void doImport(f);
          }}
        />
        {confirming ? (
          <span className="flex flex-wrap items-center gap-2 rounded-full bg-bad-soft px-3 py-1 text-sm text-bad-strong">
            Delete everything? This can't be undone.
            <button
              type="button"
              onClick={async () => {
                await clearAll();
                setConfirming(false);
                setMessage({ tone: 'good', text: 'All your data has been deleted from this device.' });
              }}
              className="rounded-full bg-bad px-3 py-1 font-medium text-white hover:bg-bad-strong"
            >
              Delete
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="rounded-full px-2 py-1 font-medium hover:underline">
              Cancel
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="rounded-full px-4 py-2 text-sm font-medium text-bad-strong hover:bg-bad-soft">
            Delete my data
          </button>
        )}
      </div>
      {message && (
        <p role="status" className={`mt-3 text-sm ${message.tone === 'good' ? 'text-good' : 'text-bad-strong'}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
