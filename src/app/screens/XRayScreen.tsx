/**
 * Step X-Ray: the student types their working; we find the exact step where
 * it breaks, name the misconception behind it, and prove it with numbers.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Expr } from '../../engine/ast';
import type { StepReport, StepStatus } from '../../engine/diagnose';
import { RULES_BY_ID } from '../../engine/malrules';
import type { AnalyzeResult } from '../../worker/api';
import { engine } from '../../worker/client';
import { evidenceFromDiagnosis } from '../../engine/profile';
import { IconBeaker, IconScan, IconUndo } from '../components/Icons';
import type { Navigate } from '../lib/nav';
import { useProfile } from '../lib/profile';
import { MathStatic } from '../components/Math';
import { MisconceptionCard } from '../components/MisconceptionCard';
import { ProveIt } from '../components/ProveIt';
import { StatusBadge } from '../components/StatusBadge';
import { WorkingEditor, type Row } from '../components/WorkingEditor';

const EXAMPLES: { label: string; steps: string[] }[] = [
  { label: 'Brackets & signs', steps: ['(x+3)^2-(x-1)', 'x^2+9-x-1', 'x^2-x+8'] },
  { label: 'Fractions', steps: ['\\frac{1}{2}+\\frac{1}{3}', '\\frac{2}{5}'] },
  { label: 'Powers', steps: ['2x^3\\cdot 3x^4', '6x^{12}'] },
  { label: 'All correct', steps: ['(x+2)(x+3)', 'x^2+3x+2x+6', 'x^2+5x+6'] },
];

let nextRowId = 1;
const rowsFrom = (steps: string[]): Row[] => steps.map((latex) => ({ id: nextRowId++, latex }));

export function XRayScreen({ navigate }: { navigate: Navigate }) {
  const { record } = useProfile();
  const lastSaved = useRef('');
  const [rows, setRows] = useState<Row[]>(() => rowsFrom(EXAMPLES[0]!.steps));
  const [focusId, setFocusId] = useState<number | null>(null);
  const [result, setResult] = useState<{ data: AnalyzeResult; rowIds: number[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const requestId = useRef(0);
  const resultsRef = useRef<HTMLDivElement>(null);

  const scan = useCallback(
    async (opts: { reveal: boolean }) => {
      // Empty lines (other than the problem) are skipped, but we remember which row each step came from.
      const used = rows.filter((r, i) => i === 0 || r.latex.trim() !== '');
      const id = ++requestId.current;
      setBusy(true);
      setError(null);
      try {
        const data = await engine.analyze(used.map((r) => r.latex));
        if (id !== requestId.current) return; // a newer scan has started
        setResult({ data, rowIds: used.map((r) => r.id) });
        if (opts.reveal) {
          // An explicit scan counts as evidence for the Misconception Map (once per distinct piece of working).
          const latex = used.map((r) => r.latex);
          const signature = JSON.stringify(latex);
          if (signature !== lastSaved.current && data.analysis.steps.length > 1) {
            lastSaved.current = signature;
            const evidence = data.analysis.steps.flatMap((s) => evidenceFromDiagnosis(s.diagnosis));
            void record(evidence, {
              at: Date.now(),
              kind: 'xray',
              latex,
              ruleIds: [...new Set(evidence.map((e) => e.ruleId))],
              correct: data.analysis.finalAnswerCorrect,
            });
          }
          setScanKey((k) => k + 1);
          requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        }
      } catch (e) {
        if (id === requestId.current) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (id === requestId.current) setBusy(false);
      }
    },
    [rows, record],
  );

  // After the first scan, keep the results in step with edits (debounced).
  const hasResult = result !== null;
  useEffect(() => {
    if (!hasResult) return;
    const t = setTimeout(() => void scan({ reveal: false }), 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const loadExample = (steps: string[]) => {
    requestId.current++; // drop any scan in flight
    setRows(rowsFrom(steps));
    setResult(null);
    setError(null);
    setBusy(false);
  };

  const addRow = (afterId: number) => {
    const row = { id: nextRowId++, latex: '' };
    setRows((old) => {
      const i = old.findIndex((r) => r.id === afterId);
      return [...old.slice(0, i + 1), row, ...old.slice(i + 1)];
    });
    setFocusId(row.id);
  };

  const statuses = new Map<number, StepStatus>();
  result?.data.analysis.steps.forEach((s, i) => statuses.set(result.rowIds[i]!, s.status));

  return (
    <div className="space-y-8">
      <section className="animate-fade-up">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-accent">Step X-Ray</p>
        <h1 className="max-w-3xl text-4xl font-semibold leading-[1.08] sm:text-5xl">
          Don't just find the mistake. <span className="italic text-ink-soft">Understand the mind behind it.</span>
        </h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-soft">
          Type a problem and your working, line by line. We pinpoint the exact step that breaks, name the belief that caused it,
          and prove it with numbers you can play with.
        </p>
      </section>

      <section aria-label="Your working" className="overflow-hidden rounded-3xl border border-line bg-card shadow-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <span className="mr-1 text-sm text-muted">Try an example:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => loadExample(ex.steps)}
              className="rounded-full border border-line bg-paper px-3 py-1 text-sm text-ink-soft transition-colors hover:border-accent hover:text-accent"
            >
              {ex.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => loadExample(['', ''])}
            className="ml-auto flex items-center gap-1 rounded-full px-2.5 py-1 text-sm text-muted transition-colors hover:text-ink"
          >
            <IconUndo size={15} /> Clear
          </button>
        </div>

        <WorkingEditor
          rows={rows}
          statuses={statuses}
          focusId={focusId}
          onChange={setRows}
          onAddRow={addRow}
          onSubmit={() => void scan({ reveal: true })}
        />

        <div className="flex flex-wrap items-center gap-3 border-t border-line bg-paper/50 px-4 py-4 sm:px-5">
          <button
            type="button"
            onClick={() => void scan({ reveal: true })}
            disabled={busy && !hasResult}
            className="group flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white shadow-card transition hover:bg-film-2 active:scale-[0.98] disabled:opacity-60"
          >
            <IconScan size={18} className="text-scan" />
            {busy && !hasResult ? 'Scanning…' : 'X-Ray my working'}
          </button>
          <span className="text-sm text-muted">Press Enter for a new line. Everything is checked on your device.</span>
        </div>
      </section>

      <div ref={resultsRef} className="scroll-mt-24">
        {error && (
          <p role="alert" className="rounded-2xl border border-bad/30 bg-bad-soft px-4 py-3 text-bad-strong">
            Something went wrong while checking: {error}
          </p>
        )}
        {result && <Results key={scanKey} result={result.data} navigate={navigate} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Results({ result, navigate }: { result: AnalyzeResult; navigate: Navigate }) {
  const { analysis, proofs } = result;
  const steps = analysis.steps;
  const errorStep = analysis.firstErrorIndex === null ? null : steps[analysis.firstErrorIndex]!;
  const unreadable = steps.find((s) => s.status === 'invalid-input');
  const unchecked = steps.filter((s) => s.status === 'unverifiable');

  return (
    <div className="space-y-6">
      <Summary analysis={analysis} errorStep={errorStep} unreadable={unreadable} uncheckedCount={unchecked.length} />

      {steps.length > 1 && (
        <ol className="grid gap-2" aria-label="Every step">
          {steps.map((s) => (
            <StepLine key={s.index} step={s} />
          ))}
        </ol>
      )}

      {errorStep && (
        <Diagnosis step={errorStep} previous={previousExpr(steps, errorStep.index)} proofs={proofs} navigate={navigate} />
      )}
    </div>
  );
}

/** The last readable step before `index` (what the student's step should equal). */
function previousExpr(steps: StepReport[], index: number): Expr | null {
  for (let i = index - 1; i >= 0; i--) {
    const p = steps[i]!.parse;
    if (p.ok) return p.expr;
  }
  return null;
}

function Summary({
  analysis,
  errorStep,
  unreadable,
  uncheckedCount,
}: {
  analysis: AnalyzeResult['analysis'];
  errorStep: StepReport | null;
  unreadable: StepReport | undefined;
  uncheckedCount: number;
}) {
  let eyebrow: string;
  let title: React.ReactNode;
  let body: string;
  if (analysis.steps.length < 2) {
    eyebrow = 'Nothing to check yet';
    title = 'Add at least one line of working.';
    body = 'Type the problem on the first line and your steps below it.';
  } else if (errorStep) {
    const d = errorStep.diagnosis;
    const names =
      d?.kind === 'misconception'
        ? [...new Set(d.explanations[0]!.applications.map((a) => RULES_BY_ID.get(a.ruleId)?.title ?? a.ruleId))]
        : [];
    eyebrow = `Scan complete · first break at step ${errorStep.index}`;
    title = (
      <>
        Your reasoning breaks at <span className="text-scan">step {errorStep.index}</span>.
      </>
    );
    body =
      names.length > 0
        ? `Likely cause: ${names.join(' + ')}.`
        : 'This step changes the value of the expression, but it doesn’t match a misconception we know yet.';
  } else if (unreadable) {
    eyebrow = 'Scan incomplete';
    title = `We couldn't read step ${unreadable.index}.`;
    body = unreadable.parse.ok ? '' : unreadable.parse.message;
  } else if (uncheckedCount > 0) {
    eyebrow = 'Scan complete';
    title = 'No mistakes found.';
    body = `We couldn't verify ${uncheckedCount === 1 ? 'one step' : `${uncheckedCount} steps`}, so we're not calling ${
      uncheckedCount === 1 ? 'it' : 'them'
    } wrong. We only flag what we can prove.`;
  } else {
    eyebrow = 'Scan complete';
    title = 'Every step checks out.';
    body = analysis.finalAnswerCorrect ? 'Your final answer is equal to the original problem.' : '';
  }

  return (
    <section
      aria-live="polite"
      className="film animate-fade-up relative overflow-hidden rounded-3xl px-5 py-6 text-white shadow-lift sm:px-8 sm:py-8"
    >
      <span className="scanline animate-scan-once" aria-hidden />
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-scan/90">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-semibold leading-tight sm:text-4xl">{title}</h2>
      {body && <p className="mt-2 max-w-2xl text-white/75">{body}</p>}
    </section>
  );
}

const LINE_NOTE: Partial<Record<StepStatus, string>> = {
  valid: 'Follows from the line before',
  approximate: 'Follows, allowing for rounding',
  unverifiable: 'Not something we can check yet, so not marked wrong',
};

function StepLine({ step }: { step: StepReport }) {
  const error = step.status === 'error';
  return (
    <li
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border px-4 py-3 ${
        error ? 'border-bad/40 bg-bad-soft' : 'border-line bg-card'
      }`}
    >
      <span className="w-16 shrink-0 text-xs font-semibold uppercase tracking-wide text-muted">
        {step.index === 0 ? 'Problem' : `Step ${step.index}`}
      </span>
      <span className="min-w-0 flex-1 overflow-x-auto">
        {step.parse.ok ? <MathStatic latex={step.latex} /> : <span className="text-muted">{step.latex || '(empty)'}</span>}
      </span>
      {step.status !== 'problem' && (
        <span className="flex items-center gap-2">
          {step.status === 'invalid-input' && !step.parse.ok ? (
            <span className="text-sm text-warn">{step.parse.message}</span>
          ) : (
            LINE_NOTE[step.status] && <span className="hidden text-sm text-muted md:inline">{LINE_NOTE[step.status]}</span>
          )}
          <StatusBadge status={step.status} />
        </span>
      )}
    </li>
  );
}

function Diagnosis({
  step,
  previous,
  proofs,
  navigate,
}: {
  step: StepReport;
  previous: Expr | null;
  proofs: AnalyzeResult['proofs'];
  navigate: Navigate;
}) {
  const [choice, setChoice] = useState(0);
  const d = step.diagnosis;

  if (d?.kind === 'misconception') {
    const explanations = d.explanations;
    const chosen = explanations[Math.min(choice, explanations.length - 1)]!;
    const ci = explanations.indexOf(chosen);
    return (
      <section className="space-y-4" aria-label={`Step X-Ray of step ${step.index}`}>
        {explanations.length > 1 && (
          <div className="rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-ink-soft">
            <p>
              <b className="text-ink">{explanations.length} different misconceptions give exactly what you wrote</b>, so we
              can't be sure which one you used. Here they are:
            </p>
            <div className="mt-2 flex flex-wrap gap-2" role="tablist">
              {explanations.map((e, i) => (
                <button
                  key={i}
                  type="button"
                  role="tab"
                  aria-selected={i === ci}
                  onClick={() => setChoice(i)}
                  className={`rounded-full px-3 py-1 font-medium transition-colors ${
                    i === ci ? 'bg-ink text-white' : 'border border-line-strong bg-card text-ink-soft hover:border-ink'
                  }`}
                >
                  {e.applications.map((a) => RULES_BY_ID.get(a.ruleId)?.title ?? a.ruleId).join(' + ')}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                navigate({
                  tab: 'detective',
                  suspects: [...new Set(explanations.flatMap((e) => e.applications.map((a) => a.ruleId)))],
                  startedAt: Date.now(),
                })
              }
              className="mt-3 flex items-center gap-2 rounded-full bg-ink px-4 py-2 font-medium text-white transition hover:bg-film-2"
            >
              <IconBeaker size={16} className="text-scan" /> Find out which one with the Detective
            </button>
          </div>
        )}
        {chosen.applications.map((a, ai) => {
          const proof = proofs[`${step.index}:${ci}:${ai}`];
          return (
            <MisconceptionCard
              key={`${ci}:${ai}`}
              ruleId={a.ruleId}
              inStep={{
                beforeLatex: a.beforeLatex,
                // When one mistake explains the whole step, show exactly what the student wrote
                // (e.g. 6x^{12}) rather than the engine's equivalent form (2x^{12}·3).
                afterLatex: a.path.length === 0 && chosen.applications.length === 1 ? step.latex : a.afterLatex,
              }}
              prove={
                proof && { original: a.before, mistaken: a.after, proof, originalLabel: 'Before the step', mistakenLabel: 'After your step' }
              }
              counter={chosen.applications.length > 1 ? `Mistake ${ai + 1} of ${chosen.applications.length} in this step` : undefined}
              footer={
                <>
                  <button
                    type="button"
                    onClick={() => navigate({ tab: 'detective', suspects: [a.ruleId], startedAt: Date.now() })}
                    className="flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-white transition hover:bg-film-2"
                  >
                    <IconBeaker size={16} className="text-scan" /> Was it a one-off? Test yourself
                  </button>
                  <span className="text-sm text-muted">A few quick questions to see if this is a habit or a slip.</span>
                </>
              }
            />
          );
        })}
      </section>
    );
  }

  // The step is wrong, but no known misconception explains it: still prove it.
  const proof = proofs[`${step.index}:step`];
  return (
    <section className="animate-fade-up rounded-3xl border border-line bg-card p-5 shadow-lift sm:p-7">
      <span className="rounded-full bg-bad-soft px-2.5 py-1 text-xs font-medium text-bad-strong">Value changed</span>
      <h3 className="mt-2 text-2xl font-semibold">Step {step.index} isn't equal to the line before it</h3>
      <p className="mt-2 max-w-2xl text-ink-soft">
        We're sure this step changes the answer, but it doesn't match any of the misconceptions we know, so we won't guess
        the reason. Check this step carefully: the numbers below show it can't be right.
      </p>
      {proof && previous && step.parse.ok && (
        <div className="mt-5">
          <ProveIt original={previous} mistaken={step.parse.expr} proof={proof} originalLabel="Line before" mistakenLabel="Your step" />
        </div>
      )}
    </section>
  );
}
