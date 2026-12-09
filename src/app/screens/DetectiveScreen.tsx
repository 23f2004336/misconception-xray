/**
 * Diagnostic Detective: a few short questions, each chosen to tell competing
 * explanations apart, until one misconception (or "just a slip") is clear.
 * All reasoning runs in the engine worker; this screen only shows it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { variables } from '../../engine/ast';
import type { AnswerOutcome, Question } from '../../engine/detective';
import { RULES_BY_ID, TOPICS, type Topic } from '../../engine/malrules';
import { summarise } from '../../engine/profile';
import type { DetectiveView } from '../../worker/api';
import { engine } from '../../worker/client';
import { IconArrowRight, IconBeaker, IconCheck, IconMap, IconQuestion, IconX } from '../components/Icons';
import { MathField, MathStatic } from '../components/Math';
import { MisconceptionCard } from '../components/MisconceptionCard';
import type { Navigate, Route } from '../lib/nav';
import { useProfile } from '../lib/profile';

/** Same id the engine uses for "no misconception". (Not imported: the detective module pulls in the parser.) */
const NONE = 'none';

const label = (id: string) => (id === NONE ? 'No misconception (just a slip)' : (RULES_BY_ID.get(id)?.title ?? id));

interface Feedback {
  question: Question;
  answerLatex: string;
  outcome: AnswerOutcome;
}

type DetectiveRoute = Extract<Route, { tab: 'detective' }>;

export function DetectiveScreen({ route, navigate }: { route: DetectiveRoute; navigate: Navigate }) {
  const [view, setView] = useState<DetectiveView | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  useEffect(() => {
    if (!route.suspects && !route.topic) return;
    const seed = Math.floor(Math.random() * 2 ** 31);
    const start = route.suspects ? engine.detectiveFromSuspects(route.suspects, seed) : engine.detectiveFromTopic(route.topic!, seed);
    let cancelled = false;
    start.then(
      (v) => !cancelled && setView(v),
      (e: unknown) => !cancelled && setStartError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      cancelled = true;
    };
  }, [route.suspects, route.topic]);

  if (!route.suspects && !route.topic) return <TopicPicker navigate={navigate} />;
  if (startError) return <p role="alert" className="text-bad-strong">Could not start the investigation: {startError}</p>;
  if (!view) return <Loading />;
  return <Investigation initial={view} route={route} navigate={navigate} />;
}

// ---------------------------------------------------------------------------

function TopicPicker({ navigate }: { navigate: Navigate }) {
  const { profile } = useProfile();
  const summaries = useMemo(() => new Map(summarise(profile).map((s) => [s.topic, s])), [profile]);

  return (
    <div className="space-y-8">
      <section className="animate-fade-up">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-accent">Diagnostic Detective</p>
        <h1 className="max-w-3xl text-4xl font-semibold leading-[1.08] sm:text-5xl">
          Is it a habit, or just a slip? <span className="italic text-ink-soft">Let's find out.</span>
        </h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-soft">
          Pick a topic. Each question is chosen so that different misconceptions would give different answers, so every
          answer narrows it down. Usually three or four questions are enough.
        </p>
      </section>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(Object.keys(TOPICS) as Topic[]).map((topic, i) => {
          const s = summaries.get(topic);
          const count = s?.rules.length ?? 0;
          return (
            <li key={topic} className="animate-fade-up" style={{ animationDelay: `${i * 40}ms` }}>
              <button
                type="button"
                onClick={() => navigate({ tab: 'detective', topic, startedAt: Date.now() })}
                className="group flex h-full w-full flex-col rounded-3xl border border-line bg-card p-5 text-left shadow-card transition hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-lift"
              >
                <span className="font-display text-xl font-semibold">{TOPICS[topic].label}</span>
                <span className="mt-1 text-sm text-ink-soft">{TOPICS[topic].description}</span>
                <span className="mt-4 flex items-center justify-between text-sm">
                  <span className="text-muted">
                    {count} misconception{count === 1 ? '' : 's'} ·{' '}
                    {s?.mastery == null ? 'not tested yet' : `${Math.round(s.mastery * 100)}% handled correctly`}
                  </span>
                  <IconArrowRight size={18} className="text-accent transition-transform group-hover:translate-x-1" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Loading() {
  return (
    <div className="film relative grid h-64 place-items-center overflow-hidden rounded-3xl text-white/80">
      <span className="scanline animate-scan" aria-hidden />
      <p>Preparing your first question…</p>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Investigation({ initial, route, navigate }: { initial: DetectiveView; route: DetectiveRoute; navigate: Navigate }) {
  const { record } = useProfile();
  const [view, setView] = useState(initial);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);

  const { state, status, question } = view;
  const answered = state.history.filter((h) => h.outcome.kind !== 'invalid' && h.outcome.kind !== 'unchanged').length;
  const finished = status.done || !question;

  const submit = useCallback(async () => {
    if (!question || submitting.current || answer.trim() === '') return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const r = await engine.detectiveAnswer(state, question, answer);
      setFeedback({ question, answerLatex: answer, outcome: r.outcome });
      setView(r);
      if (r.evidence.length > 0) {
        void record(r.evidence, {
          at: Date.now(),
          kind: 'detective',
          latex: [question.problemLatex, answer],
          ruleIds: r.evidence.filter((e) => e.exhibited).map((e) => e.ruleId),
          correct: r.outcome.kind === 'correct',
        });
      }
      // Keep the typed answer if we couldn't read it, so the student can fix it.
      if (r.outcome.kind !== 'invalid' && r.outcome.kind !== 'unchanged') setAnswer('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }, [question, answer, state, record]);

  const title = route.topic ? TOPICS[route.topic].label : 'Your suspected misconceptions';

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-accent">Diagnostic Detective</p>
          <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">{title}</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate({ tab: 'detective' })}
          className="rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-ink-soft transition-colors hover:border-ink"
        >
          Choose another topic
        </button>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          {feedback && <FeedbackNote key={`feedback-${state.history.length}`} feedback={feedback} />}

          {!finished && question && (
            <section
              key={`question-${state.history.length}`}
              className="animate-fade-up overflow-hidden rounded-3xl border border-line bg-card shadow-lift"
              aria-label="Question"
            >
              <div className="border-b border-line px-5 py-5 sm:px-7">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Question {answered + 1} <span className="font-normal normal-case">· at most {state.maxQuestions}</span>
                </p>
                <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-2xl">
                  <span className="font-display font-semibold">{question.instruction}:</span>
                  <MathStatic latex={question.problemLatex} className="text-[1.15em]" />
                </div>
              </div>
              <div className="px-5 py-4 sm:px-7">
                <label className="text-sm font-medium text-ink-soft">Your answer</label>
                <div className="mt-1 rounded-2xl border border-line-strong bg-paper/60 px-3 transition-colors focus-within:border-accent focus-within:bg-card">
                  <MathField value={answer} onChange={setAnswer} onEnter={() => void submit()} label="Your answer" autoFocus />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={busy || answer.trim() === ''}
                    className="flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white shadow-card transition hover:bg-film-2 disabled:opacity-50"
                  >
                    Check <IconArrowRight size={16} />
                  </button>
                  <span className="text-sm text-muted">Work it out on paper if you like, then type the simplified answer.</span>
                </div>
                {error && (
                  <p role="alert" className="mt-3 text-sm text-bad-strong">
                    Something went wrong: {error}
                  </p>
                )}
              </div>
            </section>
          )}

          {finished && <Verdict view={view} navigate={navigate} answered={answered} />}
        </div>

        <CaseBoard beliefs={state.beliefs} answered={answered} />
      </div>
    </div>
  );
}

function FeedbackNote({ feedback }: { feedback: Feedback }) {
  const { question, answerLatex, outcome } = feedback;
  const correctAnswer = (
    <>
      The answer is <MathStatic latex={question.answerLatex} />.
    </>
  );
  let tone: 'good' | 'bad' | 'neutral' = 'neutral';
  let icon = <IconQuestion size={18} />;
  let body: React.ReactNode;
  switch (outcome.kind) {
    case 'correct':
      tone = 'good';
      icon = <IconCheck size={18} />;
      body = (
        <>
          <b>Correct.</b> <MathStatic latex={answerLatex} /> is right.
        </>
      );
      break;
    case 'predicted':
      tone = 'bad';
      icon = <IconX size={18} />;
      body = (
        <>
          <b>Not quite.</b> {correctAnswer} Your answer is exactly what{' '}
          {outcome.ruleIds.length === 1 ? 'this belief' : 'these beliefs'} would produce:{' '}
          <i>{outcome.ruleIds.map(label).join(' / ')}</i>. That's a clue.
        </>
      );
      break;
    case 'other':
      tone = 'bad';
      icon = <IconX size={18} />;
      body = (
        <>
          <b>Not quite.</b> {correctAnswer} Your answer doesn't match a pattern we know, so it points more towards a slip than
          a misconception.
        </>
      );
      break;
    case 'unchanged':
      body = (
        <>
          That's the question written back. Please {question.instruction.toLowerCase()} it, then check again.
        </>
      );
      break;
    case 'invalid':
      body = <>We couldn't read that answer: {outcome.message} Please check it and try again.</>;
      break;
  }
  const cls = tone === 'good' ? 'border-good/30 bg-good-soft text-good' : tone === 'bad' ? 'border-bad/30 bg-bad-soft text-bad-strong' : 'border-warn/30 bg-warn-soft text-warn';
  return (
    <div role="status" className={`animate-fade-up flex items-start gap-3 rounded-2xl border px-4 py-3 ${cls}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <p className="text-ink-soft [&_b]:text-ink">{body}</p>
    </div>
  );
}

/** Live probabilities: how the evidence is shifting. */
function CaseBoard({ beliefs, answered }: { beliefs: Record<string, number>; answered: number }) {
  const ranked = Object.entries(beliefs)
    .map(([id, p]) => ({ id, p }))
    .sort((a, b) => b.p - a.p);
  const shown = ranked.slice(0, 5);
  const rest = ranked.slice(5).reduce((s, r) => s + r.p, 0);

  return (
    <aside className="film h-fit rounded-3xl p-5 text-white shadow-lift lg:sticky lg:top-24" aria-label="Case board">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-scan/90">Case board</p>
      <p className="mt-1 text-sm text-white/70">
        {answered === 0 ? 'Before any answers: our starting suspicions.' : `After ${answered} answer${answered === 1 ? '' : 's'}.`}
      </p>
      <ul className="mt-4 space-y-3">
        {shown.map(({ id, p }, i) => (
          <li key={id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className={i === 0 ? 'font-medium text-white' : 'text-white/75'}>{label(id)}</span>
              <span className="tabular-nums text-white/80">{Math.round(p * 100)}%</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-[width] duration-700 ease-out ${i === 0 ? 'bg-scan' : 'bg-white/40'}`}
                style={{ width: `${Math.max(1, p * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      {rest > 0.005 && <p className="mt-3 text-xs text-white/60">Other possibilities: {Math.round(rest * 100)}% combined</p>}
    </aside>
  );
}

function Verdict({ view, navigate, answered }: { view: DetectiveView; navigate: Navigate; answered: number }) {
  const { status, state } = view;
  const correct = state.history.filter((h) => h.outcome.kind === 'correct').length;
  const confident = status.reason === 'confident';
  const leaderIsRule = status.leader !== NONE;
  const [proof, setProof] = useState<Awaited<ReturnType<typeof engine.proveRule>> | null>(null);

  useEffect(() => {
    if (!confident || !leaderIsRule) return;
    let cancelled = false;
    engine.proveRule(status.leader).then((p) => !cancelled && setProof(p), () => {});
    return () => {
      cancelled = true;
    };
  }, [confident, leaderIsRule, status.leader]);

  let eyebrow: string;
  let title: string;
  let body: string;
  if (confident && !leaderIsRule) {
    eyebrow = `Case closed · ${Math.round(status.confidence * 100)}% confident`;
    title = 'No hidden misconception.';
    body = `You answered ${correct} of ${answered} correctly. Any earlier mistake looks like a one-off slip, not a belief.`;
  } else if (confident) {
    eyebrow = `Case closed · ${Math.round(status.confidence * 100)}% confident`;
    title = label(status.leader);
    body = `Your answers fit this misconception much better than anything else. Here's what's going on, and how to fix it.`;
  } else {
    eyebrow = 'Not conclusive yet';
    title = 'We can’t be sure yet.';
    body = `After ${answered} questions no single explanation stands out. The most likely is "${label(status.leader)}" (${Math.round(
      status.confidence * 100,
    )}%). We won't call it until the evidence is clear.`;
  }

  return (
    <div className="space-y-4">
      <section className="film animate-fade-up relative overflow-hidden rounded-3xl px-5 py-6 text-white shadow-lift sm:px-8 sm:py-8">
        <span className="scanline animate-scan-once" aria-hidden />
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-scan/90">{eyebrow}</p>
        <h2 className="mt-2 text-3xl font-semibold leading-tight sm:text-4xl">{title}</h2>
        <p className="mt-2 max-w-2xl text-white/75">{body}</p>
      </section>

      {confident && leaderIsRule && (
        <MisconceptionCard
          ruleId={status.leader}
          badge="Detective's verdict"
          prove={
            proof
              ? {
                  original: proof.original,
                  mistaken: proof.mistaken,
                  proof: {
                    counterexample: proof.counterexample,
                    coincidences: proof.coincidences,
                    variables: [...new Set([...variables(proof.original), ...variables(proof.mistaken)])].sort(),
                  },
                  originalLabel: 'The true expression',
                  mistakenLabel: 'What the false rule gives',
                }
              : undefined
          }
        />
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate({ tab: 'map' })}
          className="flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white shadow-card transition hover:bg-film-2"
        >
          <IconMap size={17} /> See my map
        </button>
        <button
          type="button"
          onClick={() => navigate({ tab: 'detective' })}
          className="flex items-center gap-2 rounded-full border border-line bg-card px-5 py-2.5 font-medium text-ink-soft transition-colors hover:border-ink"
        >
          <IconBeaker size={17} /> Investigate another topic
        </button>
      </div>

      <History history={state.history} />
    </div>
  );
}

function History({ history }: { history: DetectiveView['state']['history'] }) {
  const answered = history.filter((h) => h.outcome.kind !== 'invalid' && h.outcome.kind !== 'unchanged');
  if (answered.length === 0) return null;
  return (
    <details className="rounded-2xl border border-line bg-card px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium text-ink-soft">Your answers ({answered.length})</summary>
      <ol className="mt-3 divide-y divide-line">
        {answered.map((h, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
            <span className="w-6 text-muted">{i + 1}.</span>
            <span className="min-w-0 flex-1">
              {h.question.instruction}: <MathStatic latex={h.question.problemLatex} />
            </span>
            <span className={h.outcome.kind === 'correct' ? 'text-good' : 'text-bad'}>
              <MathStatic latex={h.answerLatex} />
            </span>
            {h.outcome.kind === 'correct' ? (
              <span className="text-good">
                <IconCheck size={16} />
                <span className="sr-only">correct</span>
              </span>
            ) : (
              <span className="text-bad">
                <IconX size={16} />
                <span className="sr-only">incorrect</span>
              </span>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}
