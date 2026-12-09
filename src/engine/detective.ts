/**
 * Diagnostic Detective.
 *
 * Keeps a probability for each suspected misconception (plus "no
 * misconception — it was a slip"), and asks the follow-up question that is
 * expected to tell the suspects apart best.
 *
 * How it works, in plain terms:
 *  1. PREDICT. For a candidate question we simulate a student holding each
 *     misconception, by replaying that mal-rule on the question. This tells us
 *     in advance which wrong answer each misconception would produce.
 *  2. CHOOSE. A question is useful if different suspects predict DIFFERENT
 *     answers. We measure this with expected information gain (in bits) — how
 *     much uncertainty the answer is expected to remove — and ask the best one.
 *     (Like a good game of 20 Questions, or a doctor ordering the test that
 *     best separates the remaining diagnoses.)
 *  3. UPDATE. Bayes' rule: suspects whose prediction matched the answer become
 *     more likely; the others less. Careless slips are allowed for, so a
 *     single answer never "convicts" a student.
 *
 * Simplifying assumption (stated honestly): within one investigation we look
 * for the ONE misconception that best explains the student's answers.
 */
import { variables, type Expr } from './ast';
import { checkEquivalence } from './equivalence';
import { toLatex } from './latex';
import { MAL_RULES, RULES_BY_ID, type Topic } from './malrules';
import { parseLatex } from './parse';
import { TEMPLATES, type Instruction, type ProblemTemplate } from './problems';
import { makeRng } from './random';
import { equals, positions, replaceAt } from './tree';

export const NONE = 'none';

/** A wrong answer that one or more misconceptions predict for a question. */
export interface PredictedAnswer {
  ruleIds: string[];
  expr: Expr;
  latex: string;
}

export interface Question {
  templateId: string;
  instruction: Instruction;
  problemLatex: string;
  problem: Expr;
  answerLatex: string;
  /** Distinct wrong answers, each with the misconceptions that predict it. */
  predicted: PredictedAnswer[];
  /** Misconceptions that would produce a visibly wrong answer here. */
  visibleRules: string[];
}

export type AnswerOutcome =
  | { kind: 'correct' }
  | { kind: 'predicted'; index: number; ruleIds: string[] }
  | { kind: 'other' }
  | { kind: 'unchanged' } // the problem copied back: no evidence, ask to simplify
  | { kind: 'invalid'; message: string }; // unreadable input: no evidence

export interface Evidence {
  ruleId: string;
  /** true: the answer showed this misconception; false: the student avoided it. */
  exhibited: boolean;
}

export interface DetectiveState {
  /** Probability of each hypothesis (rule ids and NONE). Sums to 1. */
  beliefs: Record<string, number>;
  history: { question: Question; answerLatex: string; outcome: AnswerOutcome }[];
  seed: number;
  maxQuestions: number;
}

export interface DetectiveStatus {
  done: boolean;
  leader: string;
  confidence: number;
  reason?: 'confident' | 'question-limit' | 'nothing-left-to-ask';
}

// ---------------------------------------------------------------------------
// Model parameters (deliberately simple and explainable)
// ---------------------------------------------------------------------------

/** A student who holds misconception r, on a question where r shows: */
const P_SHOWS_MISCONCEPTION = 0.75; // gives r's wrong answer
const P_CORRECT_ANYWAY = 0.15; // gets it right anyway
/** A student without the misconception: */
const P_CORRECT = 0.85;
/** Chance of landing on a particular predicted wrong answer by accident. */
const P_ACCIDENTAL_MATCH = 0.02;

const CONFIDENT = 0.9;
const MIN_USEFUL_GAIN = 0.02; // bits

// ---------------------------------------------------------------------------
// Building questions: predict each misconception's answer by replaying rules
// ---------------------------------------------------------------------------

export function buildQuestion(template: ProblemTemplate, seed: number): Question | null {
  const { problem: problemLatex, answer: answerLatex } = template.make(makeRng(seed));
  const parsed = parseLatex(problemLatex);
  if (!parsed.ok) return null;
  const problem = parsed.expr;

  const predicted: PredictedAnswer[] = [];
  for (const { path, node } of positions(problem)) {
    for (const rule of MAL_RULES) {
      for (const after of rule.rewrite(node)) {
        const wrong = replaceAt(problem, path, after);
        if (checkEquivalence(wrong, problem).verdict !== 'different') continue; // invisible here
        const same = predicted.find((p) => checkEquivalence(p.expr, wrong).verdict === 'equivalent');
        if (same) {
          if (!same.ruleIds.includes(rule.id)) same.ruleIds.push(rule.id);
        } else {
          predicted.push({ ruleIds: [rule.id], expr: wrong, latex: toLatex(wrong) });
        }
      }
    }
  }
  const visibleRules = [...new Set(predicted.flatMap((p) => p.ruleIds))];
  // A template must actually reveal what it was designed for with these numbers.
  if (!template.targets.every((t) => visibleRules.includes(t))) return null;

  return { templateId: template.id, instruction: template.instruction, problemLatex, problem, answerLatex, predicted, visibleRules };
}

// ---------------------------------------------------------------------------
// Probability model
// ---------------------------------------------------------------------------

/**
 * P(outcome | hypothesis) for every outcome of a question.
 * Outcomes: [correct, predicted[0], ..., predicted[k-1], other].
 */
export function outcomeLikelihoods(q: Question, hypothesis: string): number[] {
  const k = q.predicted.length;
  const showing = q.predicted.map((p) => p.ruleIds.includes(hypothesis));
  const n = showing.filter(Boolean).length;
  const probs: number[] = [];
  if (hypothesis === NONE || n === 0) {
    probs.push(P_CORRECT);
    for (let i = 0; i < k; i++) probs.push(P_ACCIDENTAL_MATCH);
  } else {
    probs.push(P_CORRECT_ANYWAY);
    for (let i = 0; i < k; i++) probs.push(showing[i] ? P_SHOWS_MISCONCEPTION / n : P_ACCIDENTAL_MATCH);
  }
  const used = probs.reduce((s, p) => s + p, 0);
  probs.push(Math.max(0.03, 1 - used)); // "other": an answer nobody predicted
  const total = probs.reduce((s, p) => s + p, 0);
  return probs.map((p) => p / total);
}

function entropy(dist: number[]): number {
  return -dist.reduce((s, p) => (p > 0 ? s + p * Math.log2(p) : s), 0);
}

function normalise(beliefs: Record<string, number>): Record<string, number> {
  const total = Object.values(beliefs).reduce((s, p) => s + p, 0);
  return Object.fromEntries(Object.entries(beliefs).map(([h, p]) => [h, p / total]));
}

/** Expected reduction in uncertainty (bits) from asking this question. */
export function expectedInformationGain(q: Question, beliefs: Record<string, number>): number {
  const hyps = Object.keys(beliefs);
  const likelihood = hyps.map((h) => outcomeLikelihoods(q, h));
  const outcomes = q.predicted.length + 2;
  const before = entropy(hyps.map((h) => beliefs[h]!));
  let after = 0;
  for (let o = 0; o < outcomes; o++) {
    const joint = hyps.map((h, i) => beliefs[h]! * likelihood[i]![o]!);
    const pOutcome = joint.reduce((s, p) => s + p, 0);
    if (pOutcome > 0) after += pOutcome * entropy(joint.map((p) => p / pOutcome));
  }
  return before - after;
}

function outcomeIndex(q: Question, outcome: AnswerOutcome): number | null {
  if (outcome.kind === 'correct') return 0;
  if (outcome.kind === 'predicted') return 1 + outcome.index;
  if (outcome.kind === 'other') return q.predicted.length + 1;
  return null; // unchanged / invalid carry no evidence
}

// ---------------------------------------------------------------------------
// Starting an investigation
// ---------------------------------------------------------------------------

export interface StartOptions {
  seed?: number;
  maxQuestions?: number;
}

/**
 * Start from suspects — e.g. the competing explanations the Step X-Ray found
 * for one wrong step. Related misconceptions get a little probability too, in
 * case the real cause is a neighbour of the suspects.
 */
export function startFromSuspects(suspects: string[], opts: StartOptions = {}): DetectiveState {
  const topics = new Set(suspects.map((s) => RULES_BY_ID.get(s)?.topic));
  const related = MAL_RULES.filter((r) => topics.has(r.topic) && !suspects.includes(r.id)).map((r) => r.id);
  const beliefs: Record<string, number> = { [NONE]: 0.1 };
  for (const s of suspects) beliefs[s] = 0.75 / suspects.length;
  const rest = related.length ? 0.15 / related.length : 0;
  for (const r of related) beliefs[r] = rest;
  return fresh(normalise(beliefs), opts);
}

/** Start a screening for one topic (or all topics). */
export function startFromTopic(topic: Topic | 'all', opts: StartOptions = {}): DetectiveState {
  const rules = MAL_RULES.filter((r) => topic === 'all' || r.topic === topic);
  const beliefs: Record<string, number> = { [NONE]: 0.3 };
  for (const r of rules) beliefs[r.id] = 0.7 / rules.length;
  return fresh(beliefs, opts);
}

function fresh(beliefs: Record<string, number>, opts: StartOptions): DetectiveState {
  return { beliefs, history: [], seed: opts.seed ?? 1, maxQuestions: opts.maxQuestions ?? 8 };
}

// ---------------------------------------------------------------------------
// Asking and answering
// ---------------------------------------------------------------------------

const CANDIDATES_PER_TEMPLATE = 2;

/** The most informative next question, or null if nothing useful is left to ask. */
export function nextQuestion(state: DetectiveState): Question | null {
  const alive = new Set(Object.entries(state.beliefs).filter(([h, p]) => h !== NONE && p >= 0.02).map(([h]) => h));
  const asked = new Set(state.history.map((h) => h.question.problemLatex));
  const askedTemplates = state.history.map((h) => h.question.templateId);
  const templates = TEMPLATES.filter((t) => t.targets.some((id) => alive.has(id)));

  let best: { q: Question; gain: number } | null = null;
  templates.forEach((template, ti) => {
    for (let c = 0; c < CANDIDATES_PER_TEMPLATE; c++) {
      const seed = state.seed * 7919 + state.history.length * 104729 + ti * 31 + c;
      const q = buildQuestion(template, seed);
      if (!q || asked.has(q.problemLatex)) continue;
      // Gently prefer variety: repeating the same kind of question is less engaging.
      const repeatPenalty = askedTemplates.includes(template.id) ? 0.9 : 1;
      const gain = expectedInformationGain(q, state.beliefs) * repeatPenalty;
      if (!best || gain > best.gain) best = { q, gain };
    }
  });
  const chosen = best as { q: Question; gain: number } | null;
  return chosen && chosen.gain >= MIN_USEFUL_GAIN ? chosen.q : null;
}

/** Classify a student's answer to a question. */
export function classifyAnswer(q: Question, answerLatex: string): AnswerOutcome {
  const parsed = parseLatex(answerLatex);
  if (!parsed.ok) return { kind: 'invalid', message: parsed.message };
  const answer = parsed.expr;
  // Letters that aren't in the question are almost always typing problems
  // (e.g. "x raise to 5" read as x·r·a·i·s·e·...). Treating them as a real wrong
  // answer would add false evidence, so we ask again instead.
  const allowed = new Set(variables(q.problem));
  const stray = variables(answer).filter((v) => !allowed.has(v));
  if (stray.length > 0) {
    return {
      kind: 'invalid',
      message: `Your answer uses ${stray.length === 1 ? 'a letter' : 'letters'} that ${stray.length === 1 ? "isn't" : "aren't"} in the question (${stray.join(', ')}). Use the maths keys, e.g. ^ for a power.`,
    };
  }
  const vsProblem = checkEquivalence(q.problem, answer).verdict;
  if (vsProblem === 'equivalent' || vsProblem === 'approximate') {
    return equals(answer, q.problem) ? { kind: 'unchanged' } : { kind: 'correct' };
  }
  const index = q.predicted.findIndex((p) => checkEquivalence(p.expr, answer).verdict === 'equivalent');
  if (index >= 0) return { kind: 'predicted', index, ruleIds: q.predicted[index]!.ruleIds };
  return { kind: 'other' };
}

/** Bayes update from one answer. Returns the new state and profile evidence. */
export function answerQuestion(
  state: DetectiveState,
  q: Question,
  answerLatex: string,
): { state: DetectiveState; outcome: AnswerOutcome; evidence: Evidence[] } {
  const outcome = classifyAnswer(q, answerLatex);
  const o = outcomeIndex(q, outcome);
  if (o === null) return { state, outcome, evidence: [] }; // no evidence: ask again

  const updated: Record<string, number> = {};
  for (const [h, p] of Object.entries(state.beliefs)) updated[h] = p * outcomeLikelihoods(q, h)[o]!;

  const evidence: Evidence[] =
    outcome.kind === 'correct'
      ? q.visibleRules.map((ruleId) => ({ ruleId, exhibited: false }))
      : outcome.kind === 'predicted'
        ? outcome.ruleIds.map((ruleId) => ({ ruleId, exhibited: true }))
        : [];

  return {
    state: { ...state, beliefs: normalise(updated), history: [...state.history, { question: q, answerLatex, outcome }] },
    outcome,
    evidence,
  };
}

export function detectiveStatus(state: DetectiveState): DetectiveStatus {
  const [leader, confidence] = Object.entries(state.beliefs).sort((a, b) => b[1] - a[1])[0]!;
  const answered = state.history.filter((h) => outcomeIndex(h.question, h.outcome) !== null).length;
  if (confidence >= CONFIDENT && answered > 0) return { done: true, leader, confidence, reason: 'confident' };
  if (answered >= state.maxQuestions) return { done: true, leader, confidence, reason: 'question-limit' };
  return { done: false, leader, confidence };
}

/** Beliefs as a sorted list, for display. */
export function rankedBeliefs(state: DetectiveState): { id: string; probability: number }[] {
  return Object.entries(state.beliefs)
    .map(([id, probability]) => ({ id, probability }))
    .sort((a, b) => b.probability - a.probability);
}
