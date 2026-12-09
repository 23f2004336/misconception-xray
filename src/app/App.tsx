import { useCallback, useState } from 'react';
import { IconBeaker, IconLock, IconMap, IconScan } from './components/Icons';
import type { Route } from './lib/nav';
import { ProfileProvider } from './lib/profile';
import { DetectiveScreen } from './screens/DetectiveScreen';
import { MapScreen } from './screens/MapScreen';
import { XRayScreen } from './screens/XRayScreen';

type Tab = Route['tab'];
type DetectiveRoute = Extract<Route, { tab: 'detective' }>;

const TABS: { id: Tab; label: string; icon: typeof IconScan }[] = [
  { id: 'xray', label: 'Step X-Ray', icon: IconScan },
  { id: 'detective', label: 'Detective', icon: IconBeaker },
  { id: 'map', label: 'My map', icon: IconMap },
];

export function App() {
  const [tab, setTab] = useState<Tab>('xray');
  // The Detective keeps its investigation while you look at other tabs.
  const [detective, setDetective] = useState<DetectiveRoute>({ tab: 'detective' });

  const go = useCallback((t: Tab) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  }, []);

  const navigate = useCallback(
    (route: Route) => {
      if (route.tab === 'detective') setDetective(route);
      go(route.tab);
    },
    [go],
  );

  return (
    <ProfileProvider>
      <div className="min-h-dvh">
        <header className="sticky top-0 z-20 border-b border-line/70 bg-paper/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
            <Logo />
            <nav aria-label="Main" className="ml-auto flex items-center gap-1 rounded-full border border-line bg-card p-1 shadow-card">
              {TABS.map((t) => {
                const active = t.id === tab;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-label={t.label}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => go(t.id)}
                    className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                      active ? 'bg-ink text-white' : 'text-ink-soft hover:bg-paper'
                    }`}
                  >
                    <t.icon size={16} />
                    <span className="hidden sm:inline">{t.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 sm:pt-12">
          {/* X-Ray and Detective stay mounted (hidden) so switching tabs never loses work. */}
          <div hidden={tab !== 'xray'}>
            <XRayScreen navigate={navigate} />
          </div>
          <div hidden={tab !== 'detective'}>
            <DetectiveScreen key={detective.startedAt ?? 'picker'} route={detective} navigate={navigate} />
          </div>
          {tab === 'map' && <MapScreen navigate={navigate} />}
        </main>

        <footer className="border-t border-line/70">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted sm:px-6">
            <span className="flex items-center gap-1.5">
              <IconLock size={15} /> Private by design: your work never leaves this device.
            </span>
            <span>No account. No tracking. No AI services: every check is deterministic maths.</span>
          </div>
        </footer>
      </div>
    </ProfileProvider>
  );
}

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="film relative grid size-8 place-items-center overflow-hidden rounded-lg" aria-hidden>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--color-scan)" strokeWidth="3" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </span>
      <span className="whitespace-nowrap font-display text-base font-semibold tracking-tight sm:text-lg">
        Misconception <span className="text-accent">X-Ray</span>
      </span>
    </div>
  );
}
