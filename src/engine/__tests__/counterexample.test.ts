import { describe, expect, it } from 'vitest';
import type { Expr } from '../ast';
import { compareAt, findCoincidences, findCounterexample, proveRuleWrong, type Counterexample } from '../counterexample';
import { diagnoseStep } from '../diagnose';
import { evaluate } from '../evaluate';
import { MAL_RULES } from '../malrules';
import { parseLatex } from '../parse';

function expr(latex: string): Expr {
  const r = parseLatex(latex);
  if (!r.ok) throw new Error(`parse failed: ${latex} (${r.code})`);
  return r.expr;
}

const isWhole = (v: number) => Math.abs(v - Math.round(v)) < 1e-9;

/**
 * What we SHOW the student must be true: re-reading the displayed
 * "(3+4)^2" and computing it must give exactly the value we display.
 */
function expectSelfConsistent(c: Counterexample): void {
  for (const s of [c.original, c.mistaken]) {
    const shown = expr(s.substitutedLatex);
    expect(evaluate(shown, {}), s.substitutedLatex).toBeCloseTo(s.value, 9);
  }
  expect(Math.abs(c.original.value - c.mistaken.value)).toBeGreaterThan(1e-9);
}

describe('proveRuleWrong — every misconception in the library can be disproved with numbers', () => {
  it.each(MAL_RULES.map((r) => [r.id, r] as const))('%s', (_, rule) => {
    const proof = proveRuleWrong(rule);
    expect(proof, `wrongLatex "${rule.wrongLatex}" must be "A = B" with both sides readable`).not.toBeNull();
    const c = proof!.counterexample;
    expectSelfConsistent(c);
    // Friendly inputs: whole numbers a student can substitute by hand.
    for (const v of Object.values(c.values)) expect(isWhole(v), `input ${v}`).toBe(true);
  });
});

describe('findCounterexample — chooses examples that are easy to check by hand', () => {
  it('(x+3)^2 vs x^2+3^2: whole numbers, clearly different', () => {
    const c = findCounterexample(expr('(x+3)^2'), expr('x^2+3^2'))!;
    expectSelfConsistent(c);
    expect(isWhole(c.original.value) && isWhole(c.mistaken.value)).toBe(true);
  });

  it('roots come out whole: picks a perfect square for √(x+9) vs √x + 3', () => {
    const c = findCounterexample(expr('\\sqrt{x+9}'), expr('\\sqrt{x}+3'))!;
    expectSelfConsistent(c);
    expect(c.values).toEqual({ x: 16 }); // √25 = 5, but √16 + 3 = 7
    expect([c.original.value, c.mistaken.value]).toEqual([5, 7]);
  });

  it('uses different values for different letters (a = b would hide the structure)', () => {
    const c = findCounterexample(expr('(a+b)^2'), expr('a^2+b^2'))!;
    expect(c.values.a).not.toBe(c.values.b);
  });

  it('works for expressions with no variables (3^4 vs 3·4)', () => {
    const c = findCounterexample(expr('3^4'), expr('12'))!;
    expect([c.original.value, c.mistaken.value]).toEqual([81, 12]);
  });

  it('returns null when the expressions are actually equal', () => {
    expect(findCounterexample(expr('(x+3)^2'), expr('x^2+6x+9'))).toBeNull();
    expect(findCounterexample(expr('2(x+1)'), expr('2x+2'))).toBeNull();
  });

  it('is deterministic', () => {
    const a = findCounterexample(expr('\\frac{1}{a+b}'), expr('\\frac{1}{a}+\\frac{1}{b}'));
    const b = findCounterexample(expr('\\frac{1}{a+b}'), expr('\\frac{1}{a}+\\frac{1}{b}'));
    expect(a).toEqual(b);
  });
});

describe('findCoincidences — when the wrong rule happens to work', () => {
  it('(a+b)^2 = a^2+b^2 "works" when a or b is 0', () => {
    const points = findCoincidences(expr('(a+b)^2'), expr('a^2+b^2'));
    expect(points.length).toBeGreaterThan(0);
    for (const p of points) expect(p.a === 0 || p.b === 0).toBe(true);
  });

  it('x^n = n·x "works" for 2² = 2·2 — and that surprising case is shown first', () => {
    const points = findCoincidences(expr('x^n'), expr('nx'));
    expect(points[0]).toEqual({ n: 2, x: 2 });
  });

  it('avoids 0 and 1 in counterexamples when a clearer choice exists', () => {
    const c = findCounterexample(expr('x^{-n}'), expr('-x^n'))!;
    expect(c.values.x).not.toBe(1);
    expect(c.values.x).not.toBe(0);
  });

  it('finds none for a rule that never works on friendly numbers', () => {
    expect(findCoincidences(expr('x^{-2}'), expr('-x^2'))).toEqual([]);
  });
});

describe('compareAt — powers the interactive sliders', () => {
  it('evaluates both sides at any chosen values', () => {
    expect(compareAt(expr('(x+3)^2'), expr('x^2+9'), { x: 1 })).toEqual({
      original: 16,
      mistaken: 10,
      defined: true,
      equal: false,
    });
    expect(compareAt(expr('(x+3)^2'), expr('x^2+9'), { x: 0 }).equal).toBe(true);
  });

  it('reports undefined points honestly (e.g. division by zero)', () => {
    expect(compareAt(expr('\\frac{1}{x}'), expr('x'), { x: 0 }).defined).toBe(false);
  });
});

/** Every mistake the diagnoser names must come with a numeric proof. */
const EXAMPLES = MAL_RULES.flatMap((rule) => rule.examples.map((ex) => [rule.id, ex.before, ex.after] as const));

describe('every diagnosed mistake can be proven with numbers', () => {
  it.each(EXAMPLES)('%s:  %s  →  %s', (_, before, after) => {
    const d = diagnoseStep(expr(before), expr(after));
    if (d.kind !== 'misconception') throw new Error('expected a diagnosis');
    for (const app of d.explanations[0]!.applications) {
      const c = findCounterexample(app.before, app.after);
      expect(c, `${app.beforeLatex} vs ${app.afterLatex}`).not.toBeNull();
      expectSelfConsistent(c!);
    }
  });
});
