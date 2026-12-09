/**
 * "Prove it": numbers that show the step is wrong, plus sliders so the
 * student can test any values themselves. Runs on the UI thread using only
 * the lightweight evaluator (no parser), so the sliders respond instantly.
 */
import { useMemo, useState } from 'react';
import type { Expr } from '../../engine/ast';
import { compareAt, substitute } from '../../engine/compare';
import { toLatex } from '../../engine/latex';
import type { Proof } from '../../worker/api';
import { assignmentLatex, formatValue } from '../lib/format';
import { IconCheck, IconX } from './Icons';
import { MathStatic } from './Math';

interface Props {
  original: Expr;
  mistaken: Expr;
  proof: Proof;
  /** Labels for the two sides, e.g. "Correct" / "What you wrote". */
  originalLabel?: string;
  mistakenLabel?: string;
}

const MIN = -20;
const MAX = 20;

export function ProveIt({ original, mistaken, proof, originalLabel = 'Before', mistakenLabel = 'What you wrote' }: Props) {
  const start = proof.counterexample?.values ?? Object.fromEntries(proof.variables.map((v) => [v, 2]));
  const [values, setValues] = useState<Record<string, number>>(() => clampAll(start));

  const live = useMemo(() => {
    const c = compareAt(original, mistaken, values);
    return {
      ...c,
      originalSub: toLatex(substitute(original, values)),
      mistakenSub: toLatex(substitute(mistaken, values)),
    };
  }, [original, mistaken, values]);

  const ce = proof.counterexample;

  return (
    <div className="rounded-2xl border border-line bg-paper/60 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h4 className="font-display text-lg font-semibold">Prove it with numbers</h4>
        {ce && (
          <p className="text-sm text-muted">
            Try <MathStatic latex={assignmentLatex(ce.values)} />: the two sides give{' '}
            <b className="text-ink">{formatValue(ce.original.value)}</b> and{' '}
            <b className="text-bad">{formatValue(ce.mistaken.value)}</b>.
          </p>
        )}
      </div>

      {proof.variables.length > 0 && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          {proof.variables.map((v) => (
            <label key={v} className="flex items-center gap-3">
              <span className="w-14 shrink-0 text-sm">
                <MathStatic latex={`${v} = ${formatValue(values[v] ?? 0)}`} />
              </span>
              <input
                type="range"
                className="slider w-full"
                min={MIN}
                max={MAX}
                step={0.5}
                value={values[v] ?? 0}
                aria-label={`Value of ${v}`}
                onChange={(e) => setValues((old) => ({ ...old, [v]: Number(e.target.value) }))}
              />
            </label>
          ))}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <Side label={originalLabel} latex={live.originalSub} value={live.original} tone="ink" />
        <Side label={mistakenLabel} latex={live.mistakenSub} value={live.mistaken} tone={live.equal ? 'ink' : 'bad'} />
      </div>

      <p
        className={`mt-3 flex items-start gap-2 text-sm ${live.equal ? 'text-warn' : live.defined ? 'text-bad-strong' : 'text-muted'}`}
        aria-live="polite"
      >
        {live.equal ? (
          <>
            <IconCheck size={18} className="mt-px shrink-0" />
            <span>
              <b>Equal here, by coincidence.</b> One value that works doesn't make a rule true. Move a slider to see it break.
            </span>
          </>
        ) : live.defined ? (
          <>
            <IconX size={18} className="mt-px shrink-0" />
            <span>
              <b>Different values</b>, so the two sides are not equal.
            </span>
          </>
        ) : (
          <span>One side is undefined for these values (for example, dividing by zero). Try other values.</span>
        )}
      </p>

      {proof.coincidences.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-sm text-muted">
          <span>Why it can fool you: it happens to work when</span>
          {proof.coincidences.map((c, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setValues(clampAll({ ...values, ...c }))}
              className="rounded-full border border-line-strong bg-card px-2.5 py-0.5 text-ink transition-colors hover:border-accent hover:text-accent"
            >
              <MathStatic latex={assignmentLatex(c)} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Side({ label, latex, value, tone }: { label: string; latex: string; value: number; tone: 'ink' | 'bad' }) {
  return (
    <div className={`rounded-xl border bg-card px-3 py-2.5 ${tone === 'bad' ? 'border-bad/40' : 'border-line'}`}>
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 overflow-x-auto">
        <MathStatic latex={latex} />
        <span className="text-muted">=</span>
        <span className={`font-semibold tabular-nums ${tone === 'bad' ? 'text-bad' : 'text-ink'}`}>{formatValue(value)}</span>
      </div>
    </div>
  );
}

function clampAll(values: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Math.max(MIN, Math.min(MAX, v))]));
}
