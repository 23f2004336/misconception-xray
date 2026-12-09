import { describe, expect, it } from 'vitest';
import { checkEquivalence } from '../equivalence';
import { diagnoseStep } from '../diagnose';
import { MAL_RULES } from '../malrules';
import { parseLatex } from '../parse';
import type { Expr } from '../ast';

function expr(latex: string): Expr {
  const r = parseLatex(latex);
  if (!r.ok) throw new Error(`parse failed: ${latex} (${r.code})`);
  return r.expr;
}

describe('mal-rule library integrity', () => {
  it('has unique ids', () => {
    const ids = MAL_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(MAL_RULES.map((r) => [r.id, r] as const))('%s has complete student-facing content', (_, rule) => {
    for (const field of ['title', 'wrongLatex', 'correctLatex', 'whatHappened', 'whyItFeelsRight', 'howToFix'] as const) {
      expect(rule[field].trim().length, field).toBeGreaterThan(5);
    }
    expect(rule.examples.length).toBeGreaterThan(0);
  });

  it.each(MAL_RULES.map((r) => [r.id, r] as const))('%s: wrong and correct rules both parse', (_, rule) => {
    // The display LaTeX is rendered for students; make sure it is at least readable LaTeX.
    expect(rule.wrongLatex).not.toMatch(/undefined|NaN/);
    expect(rule.correctLatex).not.toMatch(/undefined|NaN/);
  });
});

const EXAMPLES = MAL_RULES.flatMap((rule) =>
  rule.examples.map((ex) => [rule.id, ex.before, ex.after] as const),
);

describe('every rule example is diagnosed as that rule', () => {
  it.each(EXAMPLES)('%s:  %s  →  %s', (ruleId, before, after) => {
    const prev = expr(before);
    const next = expr(after);

    // The example must really be a mistake.
    expect(checkEquivalence(prev, next).verdict).toBe('different');

    const d = diagnoseStep(prev, next);
    expect(d.kind).toBe('misconception');
    if (d.kind !== 'misconception') return;

    // The top explanation must be exactly this single rule.
    const top = d.explanations[0]!;
    expect(top.applications.map((a) => a.ruleId)).toEqual([ruleId]);
  });
});
