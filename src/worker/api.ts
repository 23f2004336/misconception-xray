/**
 * Everything the UI asks the maths engine to do. These functions run inside
 * a Web Worker (a background thread), so heavy work — parsing, searching
 * for mistakes, choosing questions — never makes the page stutter, and the
 * large LaTeX parser is not part of the first page load.
 *
 * Every result must be plain data (no functions), because it is copied
 * between threads. The tests check this with structuredClone.
 */
import { variables } from '../engine/ast';
import { findCoincidences, findCounterexample, proveRuleWrong, type Counterexample } from '../engine/counterexample';
import { analyzeWorking, type WorkingAnalysis } from '../engine/diagnose';
import {
  answerQuestion,
  detectiveStatus,
  nextQuestion,
  startFromSuspects,
  startFromTopic,
  type AnswerOutcome,
  type DetectiveState,
  type DetectiveStatus,
  type Evidence,
  type Question,
} from '../engine/detective';
import type { Assignment } from '../engine/evaluate';
import { RULES_BY_ID, type Topic } from '../engine/malrules';

export interface Proof {
  counterexample: Counterexample | null;
  /** Values where the wrong rule happens to give the right answer. */
  coincidences: Assignment[];
  /** Letters the student can play with on the sliders. */
  variables: string[];
}

export interface AnalyzeResult {
  analysis: WorkingAnalysis;
  /**
   * Proofs keyed by `${step}:${explanation}:${application}` for each named
   * mistake, and `${step}:step` for the whole step (used when no rule matches).
   */
  proofs: Record<string, Proof>;
  ms: number;
}

function proof(original: Parameters<typeof findCounterexample>[0], mistaken: Parameters<typeof findCounterexample>[1]): Proof {
  return {
    counterexample: findCounterexample(original, mistaken),
    coincidences: findCoincidences(original, mistaken),
    variables: [...new Set([...variables(original), ...variables(mistaken)])].sort(),
  };
}

export interface DetectiveView {
  state: DetectiveState;
  status: DetectiveStatus;
  question: Question | null;
}

function view(state: DetectiveState): DetectiveView {
  const status = detectiveStatus(state);
  const question = status.done ? null : nextQuestion(state);
  return { state, status: question || status.done ? status : { ...status, done: true, reason: 'nothing-left-to-ask' }, question };
}

export const engineApi = {
  /** Load the parser early so the first real request is fast. */
  ping(): true {
    analyzeWorking(['x+1', 'x+1']);
    return true;
  },

  analyze(steps: string[]): AnalyzeResult {
    const t0 = performance.now();
    const analysis = analyzeWorking(steps);
    const proofs: Record<string, Proof> = {};
    let previous = analysis.steps[0]?.parse.ok ? analysis.steps[0].parse.expr : null;
    for (const s of analysis.steps) {
      if (s.status === 'error' && previous && s.parse.ok) {
        proofs[`${s.index}:step`] = proof(previous, s.parse.expr);
        if (s.diagnosis?.kind === 'misconception') {
          s.diagnosis.explanations.forEach((e, ei) =>
            e.applications.forEach((a, ai) => (proofs[`${s.index}:${ei}:${ai}`] = proof(a.before, a.after))),
          );
        }
      }
      if (s.parse.ok) previous = s.parse.expr;
    }
    return { analysis, proofs, ms: performance.now() - t0 };
  },

  detectiveFromSuspects(suspects: string[], seed: number): DetectiveView {
    return view(startFromSuspects(suspects, { seed }));
  },

  detectiveFromTopic(topic: Topic | 'all', seed: number): DetectiveView {
    return view(startFromTopic(topic, { seed }));
  },

  detectiveAnswer(
    state: DetectiveState,
    question: Question,
    answerLatex: string,
  ): DetectiveView & { outcome: AnswerOutcome; evidence: Evidence[] } {
    const r = answerQuestion(state, question, answerLatex);
    if (r.outcome.kind === 'invalid' || r.outcome.kind === 'unchanged') {
      // No evidence: keep the same question on screen.
      return { state: r.state, status: detectiveStatus(r.state), question, outcome: r.outcome, evidence: [] };
    }
    return { ...view(r.state), outcome: r.outcome, evidence: r.evidence };
  },

  proveRule(ruleId: string) {
    const rule = RULES_BY_ID.get(ruleId);
    return rule ? proveRuleWrong(rule) : null;
  },
};

export type EngineApi = typeof engineApi;
