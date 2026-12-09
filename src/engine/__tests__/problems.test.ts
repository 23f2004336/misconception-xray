import { describe, expect, it } from 'vitest';
import { buildQuestion } from '../detective';
import { checkEquivalence } from '../equivalence';
import { MAL_RULES } from '../malrules';
import { parseLatex } from '../parse';
import { TEMPLATES } from '../problems';
import { makeRng } from '../random';
import { equals } from '../tree';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('question templates are mathematically correct', () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))('%s: answer equals problem for 40 random seeds', (_, t) => {
    for (const seed of SEEDS) {
      const { problem, answer } = t.make(makeRng(seed));
      const p = parseLatex(problem);
      const a = parseLatex(answer);
      expect(p.ok, problem).toBe(true);
      expect(a.ok, answer).toBe(true);
      if (!p.ok || !a.ok) return;
      expect(checkEquivalence(p.expr, a.expr).verdict, `${problem} = ${answer}`).toBe('equivalent');
      // The answer is a real simplification, not the problem copied back.
      expect(equals(p.expr, a.expr), `${problem} vs ${answer}`).toBe(false);
    }
  });

  it.each(TEMPLATES.map((t) => [t.id, t] as const))('%s: reveals its target misconceptions', (_, t) => {
    const built = SEEDS.slice(0, 10).map((s) => buildQuestion(t, s));
    const ok = built.filter((q) => q !== null);
    expect(ok.length, 'most seeds should produce a usable question').toBeGreaterThanOrEqual(7);
    for (const q of ok) for (const target of t.targets) expect(q!.visibleRules).toContain(target);
  });

  it('every misconception in the library can be investigated by at least one template', () => {
    const covered = new Set(TEMPLATES.flatMap((t) => t.targets));
    for (const rule of MAL_RULES) expect(covered.has(rule.id), rule.id).toBe(true);
  });
});
