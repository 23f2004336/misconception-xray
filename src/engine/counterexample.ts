/**
 * "Prove it": concrete numbers that show a student's rule is false.
 *
 * Telling a student "that's wrong" invites them to trust us. Showing them
 * (3 + 4)² = 49 but 3² + 4² = 25 lets them SEE the contradiction for
 * themselves — using arithmetic they already trust.
 *
 * We search small, friendly numbers and pick the example that is easiest to
 * check by hand: whole-number inputs, whole-number results, values that are
 * clearly different, and no huge numbers.
 *
 * We also look for COINCIDENCES — values where the wrong rule happens to give
 * the right answer (e.g. (a+b)² = a²+b² when b = 0, or 2² = 2·2). These often
 * explain why a misconception survived: it "worked" on the examples the
 * student tried.
 */
import { variables, type Expr } from './ast';
import { compareAt, relDiff, substitute } from './compare';
import { evaluate, type Assignment } from './evaluate';
import { toLatex } from './latex';
import type { MalRule } from './malrules';
import { parseLatex } from './parse';

export { compareAt, substitute };

export interface EvaluatedSide {
  /** The expression in symbols. */
  latex: string;
  /** The same expression with the numbers substituted in. */
  substitutedLatex: string;
  value: number;
}

export interface Counterexample {
  values: Assignment;
  original: EvaluatedSide;
  mistaken: EvaluatedSide;
}

function side(e: Expr, values: Assignment): EvaluatedSide {
  return { latex: toLatex(e), substitutedLatex: toLatex(substitute(e, values)), value: evaluate(e, values) };
}

/** 0 = whole number, 1 = short decimal (≤ 2 places), 3 = messy. */
function messiness(v: number): number {
  if (Math.abs(v - Math.round(v)) < 1e-9) return 0;
  if (Math.abs(v * 100 - Math.round(v * 100)) < 1e-6) return 1;
  return 3;
}

/** Candidate values, friendliest first. Squares are included so roots come out whole. */
const COUNTEREXAMPLE_POOL = [2, 3, 4, 1, 5, 6, 9, 16, 10, -1, -2, -3, 0.5, 0];
/** For coincidences we deliberately include 0 and 1 first — that's where wrong rules "work". */
const COINCIDENCE_POOL = [0, 1, 2, 3, 4, 5, -1, -2];

const MAX_VARIABLES = 4;

/** 0 and 1 are "identity" values: they make many different rules look alike. */
const isTrivial = (v: number): boolean => v === 0 || v === 1;

/** Every combination of pool values for the given variables, with each value's rank. */
function* assignments(vars: string[], pool: readonly number[]): Generator<{ values: Assignment; rank: number }> {
  if (vars.length > MAX_VARIABLES) return;
  const idx = vars.map(() => 0);
  while (true) {
    const values: Record<string, number> = {};
    vars.forEach((v, i) => (values[v] = pool[idx[i]!]!));
    yield { values, rank: idx.reduce((s, i) => s + i, 0) };
    let k = vars.length - 1;
    while (k >= 0 && idx[k] === pool.length - 1) idx[k--] = 0;
    if (k < 0) return;
    idx[k]!++;
  }
}

/**
 * The friendliest values at which `original` and `mistaken` give different
 * results, or null if none is found (e.g. the expressions are equivalent).
 */
export function findCounterexample(original: Expr, mistaken: Expr): Counterexample | null {
  const vars = [...new Set([...variables(original), ...variables(mistaken)])].sort();
  let best: { score: number; values: Assignment } | null = null;

  for (const { values, rank } of assignments(vars, COUNTEREXAMPLE_POOL)) {
    const a = evaluate(original, values);
    const b = evaluate(mistaken, values);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const diff = relDiff(a, b);
    if (diff <= 1e-9) continue; // equal here: not a counterexample

    const inputs = Object.values(values);
    const repeats = inputs.length - new Set(inputs).size; // a = b hides structure
    const trivial = inputs.filter(isTrivial).length; // 0 and 1 hide structure too
    const big = Math.max(Math.abs(a), Math.abs(b));
    const score =
      rank +
      3 * repeats +
      4 * trivial +
      4 * (messiness(a) + messiness(b)) +
      (big > 200 ? 2 : 0) +
      (big > 10000 ? 6 : 0) +
      (diff < 0.05 ? 6 : 0); // barely different is not convincing

    if (!best || score < best.score) best = { score, values };
  }

  if (!best) return null;
  return { values: best.values, original: side(original, best.values), mistaken: side(mistaken, best.values) };
}

/**
 * Up to `limit` friendly points where the wrong rule happens to give the
 * correct answer — the reason the misconception can feel trustworthy.
 * Surprising coincidences come first (2² = 2·2 teaches more than "it works
 * when everything is 0"), then the simplest.
 */
export function findCoincidences(original: Expr, mistaken: Expr, limit = 3): Assignment[] {
  const vars = [...new Set([...variables(original), ...variables(mistaken)])].sort();
  const found: { values: Assignment; rank: number; trivial: number }[] = [];
  for (const candidate of assignments(vars, COINCIDENCE_POOL)) {
    if (compareAt(original, mistaken, candidate.values).equal) {
      found.push({ ...candidate, trivial: Object.values(candidate.values).filter(isTrivial).length });
    }
  }
  return found
    .sort((p, q) => p.trivial - q.trivial || p.rank - q.rank)
    .slice(0, limit)
    .map((p) => p.values);
}

// ---------------------------------------------------------------------------
// Rule-level proofs: using the general form, e.g. (a+b)^2 vs a^2+b^2
// ---------------------------------------------------------------------------

export interface RuleProof {
  /** Left side of the rule as the student believes it, e.g. (a+b)^2. */
  original: Expr;
  /** Right side, e.g. a^2+b^2. */
  mistaken: Expr;
  counterexample: Counterexample;
  coincidences: Assignment[];
}

/** Split a rule's display LaTeX "A = B" into two parsed sides. */
export function ruleSides(rule: MalRule): { original: Expr; mistaken: Expr } | null {
  const parts = rule.wrongLatex.split('=');
  if (parts.length !== 2) return null;
  const left = parseLatex(parts[0]!);
  const right = parseLatex(parts[1]!);
  if (!left.ok || !right.ok) return null;
  return { original: left.expr, mistaken: right.expr };
}

export function proveRuleWrong(rule: MalRule): RuleProof | null {
  const sides = ruleSides(rule);
  if (!sides) return null;
  const counterexample = findCounterexample(sides.original, sides.mistaken);
  if (!counterexample) return null;
  return { ...sides, counterexample, coincidences: findCoincidences(sides.original, sides.mistaken) };
}
