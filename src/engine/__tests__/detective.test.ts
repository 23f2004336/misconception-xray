import { describe, expect, it } from 'vitest';
import {
  answerQuestion,
  buildQuestion,
  classifyAnswer,
  detectiveStatus,
  expectedInformationGain,
  nextQuestion,
  NONE,
  outcomeLikelihoods,
  startFromSuspects,
  startFromTopic,
  type DetectiveState,
  type Question,
} from '../detective';
import { MAL_RULES, RULES_BY_ID } from '../malrules';
import { TEMPLATES_BY_ID } from '../problems';
import { mulberry32 } from '../random';

/**
 * A simulated student who holds `misconception` (or none). When the question
 * lets the misconception show, they give its predicted wrong answer;
 * otherwise they answer correctly. `slip` adds random careless mistakes.
 */
function simulatedAnswer(q: Question, misconception: string, slip = 0, rand = Math.random): string {
  if (slip > 0 && rand() < slip) {
    const options = [q.answerLatex, ...q.predicted.map((p) => p.latex), '7x+1'];
    return options[Math.floor(rand() * options.length)]!;
  }
  const mine = q.predicted.find((p) => p.ruleIds.includes(misconception));
  return mine ? mine.latex : q.answerLatex;
}

function investigate(state: DetectiveState, misconception: string, slip = 0, seed = 1) {
  const rand = mulberry32(seed);
  let s = state;
  for (let i = 0; i < 20 && !detectiveStatus(s).done; i++) {
    const q = nextQuestion(s);
    if (!q) break;
    s = answerQuestion(s, q, simulatedAnswer(q, misconception, slip, rand)).state;
  }
  return { status: detectiveStatus(s), questions: s.history.length };
}

describe('probability model', () => {
  const q = buildQuestion(TEMPLATES_BY_ID.get('square-sum')!, 1)!;

  it('likelihoods are proper probability distributions', () => {
    for (const h of [NONE, ...MAL_RULES.map((r) => r.id)]) {
      const l = outcomeLikelihoods(q, h);
      expect(l.reduce((s, p) => s + p, 0)).toBeCloseTo(1, 9);
      for (const p of l) expect(p).toBeGreaterThan(0);
    }
  });

  it('a question that separates the suspects has high information gain; one that cannot has none', () => {
    const beliefs = { 'power-of-sum': 0.5, 'zero-power': 0.5 };
    expect(expectedInformationGain(q, beliefs)).toBeGreaterThan(0.3);
    const irrelevant = buildQuestion(TEMPLATES_BY_ID.get('negative-power')!, 1)!;
    expect(expectedInformationGain(irrelevant, { 'power-of-sum': 0.5, 'zero-power': 0.5 })).toBeLessThan(0.01);
  });
});

describe('classifyAnswer', () => {
  const q = buildQuestion(TEMPLATES_BY_ID.get('square-sum')!, 1)!; // (x+a)^2

  it('recognises correct answers in any equivalent form', () => {
    expect(classifyAnswer(q, q.answerLatex).kind).toBe('correct');
  });

  it('recognises a predicted misconception answer', () => {
    const wrong = q.predicted.find((p) => p.ruleIds.includes('power-of-sum'))!;
    const out = classifyAnswer(q, wrong.latex);
    expect(out.kind).toBe('predicted');
  });

  it('gives no evidence for an unchanged problem or unreadable input', () => {
    expect(classifyAnswer(q, q.problemLatex).kind).toBe('unchanged');
    expect(classifyAnswer(q, 'x+').kind).toBe('invalid');
    // Words typed into the field must not count as a (wrong) answer.
    const words = classifyAnswer(q, 'xpower5');
    expect(words.kind).toBe('invalid');
    if (words.kind === 'invalid') expect(words.message).toMatch(/isn't|aren't/);
    const s = startFromTopic('brackets');
    const r = answerQuestion(s, q, q.problemLatex);
    expect(r.state.beliefs).toEqual(s.beliefs);
    expect(r.evidence).toEqual([]);
  });
});

describe('Diagnostic Detective — resolving an ambiguous step', () => {
  // Step X-Ray found two equally good explanations for 2x² + 3x³ → 5x⁵.
  const suspects = ['add-powers-in-sum', 'combine-unlike-terms'];

  it.each(suspects)('identifies the real misconception (%s) within 3 questions', (truth) => {
    const { status, questions } = investigate(startFromSuspects(suspects), truth);
    expect(status.leader).toBe(truth);
    expect(status.confidence).toBeGreaterThanOrEqual(0.9);
    expect(questions).toBeLessThanOrEqual(3);
  });

  it('its first question actually tells the two suspects apart', () => {
    const s = startFromSuspects(suspects);
    const q = nextQuestion(s)!;
    const a = q.predicted.find((p) => p.ruleIds.includes(suspects[0]!));
    const b = q.predicted.find((p) => p.ruleIds.includes(suspects[1]!));
    // At least one suspect shows here, and they don't predict the same answer.
    expect(a !== undefined || b !== undefined).toBe(true);
    expect(a).not.toBe(b);
  });

  it('concludes "just a slip" when the student answers everything correctly', () => {
    const { status } = investigate(startFromSuspects(suspects), NONE);
    expect(status.leader).toBe(NONE);
  });
});

describe('Diagnostic Detective — screening a whole topic', () => {
  const topics = [...new Set(MAL_RULES.map((r) => r.topic))];

  it.each(MAL_RULES.map((r) => [r.id, r.topic] as const))('finds %s when screening its topic', (truth, topic) => {
    const { status, questions } = investigate(startFromTopic(topic), truth);
    expect(status.leader, `after ${questions} questions`).toBe(truth);
    expect(status.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it.each(topics)('a student with no misconceptions in %s is cleared', (topic) => {
    const { status } = investigate(startFromTopic(topic), NONE);
    expect(status.leader).toBe(NONE);
  });
});

describe('Diagnostic Detective — evaluation with careless students (10% random slips)', () => {
  it('identifies the right misconception in most investigations', () => {
    let correct = 0;
    let total = 0;
    let questions = 0;
    for (const rule of MAL_RULES) {
      for (let seed = 1; seed <= 5; seed++) {
        const r = investigate(startFromTopic(rule.topic, { seed }), rule.id, 0.1, seed);
        total++;
        questions += r.questions;
        if (r.status.leader === rule.id) correct++;
      }
    }
    const accuracy = correct / total;
    console.log(
      `Detective accuracy with 10% slips: ${(accuracy * 100).toFixed(1)}% (${correct}/${total}), ` +
        `average ${(questions / total).toFixed(1)} questions`,
    );
    expect(accuracy).toBeGreaterThanOrEqual(0.8);
  });
});

describe('Diagnostic Detective — evidence for the profile', () => {
  it('records exhibited and avoided misconceptions', () => {
    const q = buildQuestion(TEMPLATES_BY_ID.get('square-sum')!, 1)!;
    const s = startFromTopic('brackets');
    const wrong = q.predicted.find((p) => p.ruleIds.includes('power-of-sum'))!;
    expect(answerQuestion(s, q, wrong.latex).evidence).toContainEqual({ ruleId: 'power-of-sum', exhibited: true });
    expect(answerQuestion(s, q, q.answerLatex).evidence).toContainEqual({ ruleId: 'power-of-sum', exhibited: false });
  });

  it('only uses real rule ids', () => {
    const q = buildQuestion(TEMPLATES_BY_ID.get('double-bracket')!, 3)!;
    for (const id of q.visibleRules) expect(RULES_BY_ID.has(id)).toBe(true);
  });
});
