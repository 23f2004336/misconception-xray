/**
 * Are two expressions mathematically the same?
 *
 * Method: "random identity testing". We substitute the same random numbers
 * into both expressions many times. If they always agree, they are (for the
 * school algebra we handle) the same expression. A classic result — the
 * Schwartz–Zippel lemma — says two *different* polynomials almost never agree
 * at a randomly chosen point, so agreement at many points is overwhelming
 * evidence of equality. Differences show up immediately.
 *
 * Safety rules, because wrongly telling a student that correct work is wrong
 * is the worst failure this product can have:
 *  1. We sample POSITIVE values only (0.5 – 4.5). This matches school-algebra
 *     conventions (√(x²) = x, x/x = 1) so those steps are accepted.
 *  2. Points where either side is undefined are skipped, never counted against.
 *  3. "different" requires several clear disagreements; anything doubtful is
 *     "unknown", which the app must never present as a mistake.
 *  4. Small relative differences everywhere (e.g. 0.33x vs x/3) are reported
 *     as "approximate" — rounding, not a misconception.
 */
import { variables, type Expr } from './ast';
import { evaluate, type Assignment } from './evaluate';
import { mulberry32 } from './random';

export type Verdict = 'equivalent' | 'approximate' | 'different' | 'unknown';

export interface EquivalenceResult {
  verdict: Verdict;
  /** Points where both sides were defined and compared. */
  checkedPoints: number;
  /** Points where the two sides disagreed. */
  mismatches: number;
  /** A concrete point where they disagree (present when verdict is 'different'). */
  witness?: { at: Assignment; left: number; right: number };
}

export interface EquivalenceOptions {
  samples?: number;
  seed?: number;
}

const SAMPLE_MIN = 0.5;
const SAMPLE_MAX = 4.5;
const EXACT_TOLERANCE = 1e-9; // relative: floating-point noise only
const APPROX_TOLERANCE = 5e-3; // relative: within 0.5% → rounding
const MIN_POINTS_FOR_EQUIVALENT = 6;
const MIN_MISMATCHES_FOR_DIFFERENT = 3;

function relativeDiff(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
}

export function checkEquivalence(a: Expr, b: Expr, opts: EquivalenceOptions = {}): EquivalenceResult {
  const samples = opts.samples ?? 24;
  const rand = mulberry32(opts.seed ?? 20261209);
  const vars = [...new Set([...variables(a), ...variables(b)])].sort();

  // No variables: a single exact comparison is enough.
  const rounds = vars.length === 0 ? 1 : samples;

  let checked = 0;
  let mismatches = 0;
  let approxOnly = true;
  let witness: EquivalenceResult['witness'];

  for (let i = 0; i < rounds; i++) {
    const at: Record<string, number> = {};
    for (const name of vars) at[name] = SAMPLE_MIN + rand() * (SAMPLE_MAX - SAMPLE_MIN);

    const left = evaluate(a, at);
    const right = evaluate(b, at);
    if (!Number.isFinite(left) || !Number.isFinite(right)) continue; // undefined here: skip

    checked++;
    const diff = relativeDiff(left, right);
    if (diff > EXACT_TOLERANCE) {
      mismatches++;
      if (diff > APPROX_TOLERANCE) approxOnly = false;
      witness ??= { at, left, right };
    }
  }

  const result = (verdict: Verdict): EquivalenceResult => ({
    verdict,
    checkedPoints: checked,
    mismatches,
    ...(verdict === 'different' && witness ? { witness } : {}),
  });

  if (vars.length === 0) {
    if (checked === 0) return result('unknown');
    if (mismatches === 0) return result('equivalent');
    return result(approxOnly ? 'approximate' : 'different');
  }

  if (mismatches === 0) return result(checked >= MIN_POINTS_FOR_EQUIVALENT ? 'equivalent' : 'unknown');
  if (mismatches >= MIN_MISMATCHES_FOR_DIFFERENT) return result(approxOnly ? 'approximate' : 'different');
  return result('unknown');
}
