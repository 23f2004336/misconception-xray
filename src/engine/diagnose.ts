/**
 * The diagnoser: finds WHERE a student's working breaks and WHY.
 *
 * 1. Locate: compare each step with the previous one (equivalence check).
 *    The first non-equivalent step is where the reasoning broke. This works
 *    even for mistakes we have no rule for.
 * 2. Explain: replay every mal-rule at every position of the previous step.
 *    If a replayed mistake produces something equal to what the student
 *    wrote, that mal-rule explains the step. Because we compare VALUES (not
 *    text), correct simplifications done in the same step don't hide it.
 *    If one mistake isn't enough, we try two (depth 2).
 *
 * Safety: rules are only ever consulted for steps already proven different,
 * so correct work can never be labelled with a misconception.
 */
import type { Expr } from './ast';
import { checkEquivalence, type Verdict } from './equivalence';
import { toLatex } from './latex';
import { MAL_RULES, RULE_ORDER } from './malrules';
import { parseLatex, type ParseResult } from './parse';
import { positions, replaceAt, type Path } from './tree';

export interface RuleApplication {
  ruleId: string;
  /** Where in the previous step the mistake happened. */
  path: Path;
  /** The part of the previous step that was mis-handled... */
  before: Expr;
  /** ...and what the mistake turned it into. */
  after: Expr;
  beforeLatex: string;
  afterLatex: string;
}

/** One or two mistakes that, together, exactly explain the student's step. */
export interface Explanation {
  applications: RuleApplication[];
  /** What the previous step looks like with these mistakes applied. */
  resultLatex: string;
  /** 0–1: how closely that result LOOKS like what the student wrote (used to rank ties). */
  resemblance: number;
}

export type StepDiagnosis =
  | { kind: 'misconception'; explanations: Explanation[] }
  | { kind: 'unrecognised' };

export interface DiagnoseOptions {
  /** Try combinations of two mistakes if no single one explains the step. */
  maxDepth?: 1 | 2;
  /** Safety cap on equivalence checks for one step (keeps the UI responsive). */
  maxChecks?: number;
}

interface Candidate {
  result: Expr;
  applications: RuleApplication[];
}

function* singleRewrites(expr: Expr): Generator<Candidate> {
  for (const { path, node } of positions(expr)) {
    for (const rule of MAL_RULES) {
      for (const after of rule.rewrite(node)) {
        yield {
          result: replaceAt(expr, path, after),
          applications: [
            { ruleId: rule.id, path, before: node, after, beforeLatex: toLatex(node), afterLatex: toLatex(after) },
          ],
        };
      }
    }
  }
}

function explanationKey(e: Pick<Explanation, 'applications'>): string {
  return e.applications
    .map((a) => a.ruleId)
    .sort()
    .join('+');
}

/**
 * How similar two LaTeX strings look (Dice coefficient on character pairs).
 * Several mistakes can produce the same VALUE; the one whose result looks
 * most like what the student actually wrote is the most plausible story.
 * e.g. for (2x+3)/x → "2+3", "cancelled the x's" gives "2+3" exactly, while
 * "combined 2x+3 into 5x" gives "5x/x" — same value, far less resemblance.
 */
export function resemblance(a: string, b: string): number {
  const norm = (s: string) => s.replace(/\\left|\\right|\\cdot|\s|[{}]/g, '');
  const grams = (s: string): Map<string, number> => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      m.set(g, (m.get(g) ?? 0) + 1);
    }
    return m;
  };
  const x = norm(a);
  const y = norm(b);
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const gx = grams(x);
  const gy = grams(y);
  let overlap = 0;
  for (const [g, n] of gx) overlap += Math.min(n, gy.get(g) ?? 0);
  return (2 * overlap) / (x.length - 1 + (y.length - 1));
}

function sortExplanations(list: Explanation[]): Explanation[] {
  const score = (e: Explanation): number[] => [
    e.applications.length, // fewer mistakes = simpler explanation
    -Math.round(e.resemblance * 100), // looks more like what the student wrote
    ...e.applications.map((a) => RULE_ORDER.get(a.ruleId) ?? 999).sort((x, y) => x - y), // specific rules first
  ];
  return list.sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    for (let i = 0; i < Math.max(sa.length, sb.length); i++) {
      const d = (sa[i] ?? 0) - (sb[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  });
}

/**
 * Explain a step already known to be wrong. `prev` → `next` must NOT be
 * equivalent; callers should check that first (analyzeWorking does).
 */
export function diagnoseStep(prev: Expr, next: Expr, opts: DiagnoseOptions = {}): StepDiagnosis {
  const maxDepth = opts.maxDepth ?? 2;
  let budget = opts.maxChecks ?? 4000;
  const found = new Map<string, Explanation>();
  const nextLatex = toLatex(next);

  const matches = (candidate: Expr): boolean => {
    budget--;
    return checkEquivalence(candidate, next).verdict === 'equivalent';
  };

  /** Keep the best-resembling version of each distinct explanation. */
  const record = (c: Candidate): void => {
    const resultLatex = toLatex(c.result);
    const e: Explanation = { applications: c.applications, resultLatex, resemblance: resemblance(resultLatex, nextLatex) };
    const key = explanationKey(e);
    const existing = found.get(key);
    if (!existing || e.resemblance > existing.resemblance) found.set(key, e);
  };

  const depth1: Candidate[] = [];
  for (const c of singleRewrites(prev)) {
    if (budget <= 0) break;
    depth1.push(c);
    if (matches(c.result)) record(c);
  }

  if (found.size === 0 && maxDepth >= 2) {
    outer: for (const first of depth1) {
      for (const second of singleRewrites(first.result)) {
        if (budget <= 0) break outer;
        if (matches(second.result)) {
          record({ result: second.result, applications: [...first.applications, ...second.applications] });
        }
      }
    }
  }

  if (found.size === 0) return { kind: 'unrecognised' };
  return { kind: 'misconception', explanations: sortExplanations([...found.values()]) };
}

// ---------------------------------------------------------------------------
// Whole-working analysis
// ---------------------------------------------------------------------------

export type StepStatus =
  | 'problem' // step 0: the question itself
  | 'valid' // follows correctly from the previous step
  | 'approximate' // follows, but with rounding
  | 'error' // does NOT follow from the previous step
  | 'unverifiable' // we could not decide — never presented as a mistake
  | 'invalid-input'; // could not be read

export interface StepReport {
  index: number;
  latex: string;
  parse: ParseResult;
  status: StepStatus;
  /** For 'error' steps: which misconception (if any) explains it. */
  diagnosis?: StepDiagnosis;
  /** Verdict against the original problem (is this still the same expression?). */
  matchesProblem?: Verdict;
}

export interface WorkingAnalysis {
  steps: StepReport[];
  /** Index of the first step that breaks the reasoning, or null if none does. */
  firstErrorIndex: number | null;
  /** Is the last readable step still equal to the original problem? */
  finalAnswerCorrect: boolean | null;
}

/**
 * Analyse a full working: steps[0] is the problem, the rest are the student's
 * lines. Each step is judged against the previous readable step, so an early
 * mistake is reported once, and later steps that follow correctly from it are
 * still recognised as valid reasoning ("error carried forward").
 */
export function analyzeWorking(stepsLatex: string[], opts: DiagnoseOptions = {}): WorkingAnalysis {
  const steps: StepReport[] = [];
  let problem: Expr | null = null;
  let previous: Expr | null = null;
  let firstErrorIndex: number | null = null;

  stepsLatex.forEach((latex, index) => {
    const parse = parseLatex(latex);
    if (!parse.ok) {
      steps.push({ index, latex, parse, status: 'invalid-input' });
      return;
    }
    const expr = parse.expr;

    if (index === 0) {
      problem = expr;
      previous = expr;
      steps.push({ index, latex, parse, status: 'problem' });
      return;
    }

    const matchesProblem = problem ? checkEquivalence(problem, expr).verdict : undefined;
    if (!previous) {
      previous = expr;
      steps.push({ index, latex, parse, status: 'unverifiable', matchesProblem });
      return;
    }

    const verdict = checkEquivalence(previous, expr).verdict;
    const report: StepReport = { index, latex, parse, status: 'valid', matchesProblem };
    switch (verdict) {
      case 'equivalent':
        report.status = 'valid';
        break;
      case 'approximate':
        report.status = 'approximate';
        break;
      case 'unknown':
        report.status = 'unverifiable';
        break;
      case 'different':
        report.status = 'error';
        report.diagnosis = diagnoseStep(previous, expr, opts);
        firstErrorIndex ??= index;
        break;
    }
    steps.push(report);
    previous = expr;
  });

  const lastReadable = [...steps].reverse().find((s) => s.parse.ok && s.index > 0);
  const finalAnswerCorrect =
    lastReadable?.matchesProblem === undefined
      ? null
      : lastReadable.matchesProblem === 'equivalent' || lastReadable.matchesProblem === 'approximate'
        ? true
        : lastReadable.matchesProblem === 'different'
          ? false
          : null;

  return { steps, firstErrorIndex, finalAnswerCorrect };
}
