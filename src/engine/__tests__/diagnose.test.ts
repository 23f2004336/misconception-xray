import { describe, expect, it } from 'vitest';
import { analyzeWorking, type WorkingAnalysis } from '../diagnose';

function topRules(a: WorkingAnalysis, index: number): string[] {
  const d = a.steps[index]?.diagnosis;
  if (!d || d.kind !== 'misconception') return [];
  return d.explanations[0]!.applications.map((x) => x.ruleId).sort();
}

/**
 * Golden workings: full multi-step solutions as a student would type them,
 * with the expected first broken step and the expected misconception(s).
 */
const BUGGY_WORKINGS: { steps: string[]; errorAt: number; rules: string[] }[] = [
  { steps: ['(x+3)^2-2x', 'x^2+9-2x', 'x^2-2x+9'], errorAt: 1, rules: ['power-of-sum'] },
  { steps: ['3-(2x-5)', '3-2x-5', '-2x-2'], errorAt: 1, rules: ['negate-first-term-only'] },
  { steps: ['2(x+4)-3', '2x+4-3', '2x+1'], errorAt: 1, rules: ['distribute-partially'] },
  { steps: ['\\frac{x^6}{x^2}', 'x^3'], errorAt: 1, rules: ['divide-exponents-in-quotient'] },
  { steps: ['\\frac{1}{x}+\\frac{1}{y}', '\\frac{2}{x+y}'], errorAt: 1, rules: ['add-fractions-across'] },
  { steps: ['(2x)^3', '2x^3'], errorAt: 1, rules: ['power-of-product-partial'] },
  { steps: ['\\sqrt{x^2+16}', 'x+4'], errorAt: 1, rules: ['root-of-sum'] },
  { steps: ['(x^2)^3\\cdot x', 'x^5\\cdot x', 'x^6'], errorAt: 1, rules: ['add-exponents-power-of-power'] },
  { steps: ['x^{-3}', '-x^3'], errorAt: 1, rules: ['negative-exponent-negative'] },
  { steps: ['(x+2)(x+3)', 'x^2+6'], errorAt: 1, rules: ['foil-firsts-lasts'] },
  { steps: ['4x+3', '7x'], errorAt: 1, rules: ['combine-unlike-terms'] },
  { steps: ['x+x', 'x^2'], errorAt: 1, rules: ['adding-like-terms-squares'] },
  { steps: ['\\frac{2x+4}{2}', 'x+4'], errorAt: 1, rules: ['divide-partially'] },
  { steps: ['\\frac{x+5}{x}', '5'], errorAt: 1, rules: ['cancel-across-addition'] },
  { steps: ['-2(x-3)', '-2x-6'], errorAt: 1, rules: ['sign-error-distributing'] },
  // A correct first step, then the mistake.
  { steps: ['2(x+1)^2', '2(x^2+2x+1)', '2x^2+4x+1'], errorAt: 2, rules: ['distribute-partially'] },
  // The same mistake made twice in one step (depth 2).
  { steps: ['(x+1)^2+(y+2)^2', 'x^2+1+y^2+4'], errorAt: 1, rules: ['power-of-sum', 'power-of-sum'] },
  // Two different mistakes in one step (depth 2).
  { steps: ['(x+3)^2-(x-1)', 'x^2+9-x-1'], errorAt: 1, rules: ['negate-first-term-only', 'power-of-sum'] },
  // A mistake hidden inside a step that also does correct simplification.
  { steps: ['(x+3)^2+2x+1', 'x^2+2x+10'], errorAt: 1, rules: ['power-of-sum'] },
];

describe('analyzeWorking — finds the broken step and the misconception', () => {
  it.each(BUGGY_WORKINGS.map((w) => [w.steps.join('  →  '), w] as const))('%s', (_, w) => {
    const a = analyzeWorking(w.steps);
    expect(a.firstErrorIndex).toBe(w.errorAt);
    expect(a.steps[w.errorAt]!.status).toBe('error');
    expect(topRules(a, w.errorAt)).toEqual([...w.rules].sort());
    expect(a.finalAnswerCorrect).toBe(false);
  });

  it('marks steps after the error as valid if they follow from it (error carried forward)', () => {
    const a = analyzeWorking(['(x+3)^2-2x', 'x^2+9-2x', 'x^2-2x+9']);
    expect(a.steps.map((s) => s.status)).toEqual(['problem', 'error', 'valid']);
  });

  it('locates an error even when no rule explains it', () => {
    const a = analyzeWorking(['x+5', 'x+7']); // arithmetic slip
    expect(a.firstErrorIndex).toBe(1);
    expect(a.steps[1]!.diagnosis).toEqual({ kind: 'unrecognised' });
  });

  it('keeps competing explanations when a step is ambiguous (for Diagnostic Detective)', () => {
    // 2x² + 3x³ → 5x⁵: "added the powers" OR "combined unlike terms" — same value.
    const a = analyzeWorking(['2x^2+3x^3', '5x^5']);
    const d = a.steps[1]!.diagnosis;
    if (d?.kind !== 'misconception') throw new Error('expected misconception');
    const ids = d.explanations.map((e) => e.applications.map((x) => x.ruleId).join('+'));
    expect(ids[0]).toBe('add-powers-in-sum'); // looks most like what the student wrote
    expect(ids).toContain('combine-unlike-terms');
  });

  it('stays responsive on a large step with an unexplained mistake (worst case: full depth-2 search)', () => {
    const start = performance.now();
    const a = analyzeWorking(['(x+1)^2+(x+2)^2+\\frac{x^3}{x}-3(x-4)', 'x^2+17']);
    const ms = performance.now() - start;
    expect(a.steps[1]!.status).toBe('error');
    console.log(`worst-case diagnosis: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1500);
  });

  it('reports what part of the step went wrong', () => {
    const a = analyzeWorking(['(x+3)^2-2x', 'x^2+9-2x']);
    const d = a.steps[1]!.diagnosis;
    if (d?.kind !== 'misconception') throw new Error('expected misconception');
    const app = d.explanations[0]!.applications[0]!;
    expect(app.beforeLatex).toBe('\\left(x+3\\right)^{2}');
    expect(app.afterLatex).toBe('x^{2}+3^{2}');
  });
});

/**
 * Correct workings — including unusual but valid steps. NONE may be flagged.
 * This is the most important test in the project.
 */
const CORRECT_WORKINGS: string[][] = [
  ['(x+3)^2-2x', 'x^2+6x+9-2x', 'x^2+4x+9'],
  ['\\frac{x^2-9}{x-3}', '\\frac{(x-3)(x+3)}{x-3}', 'x+3'],
  ['3-(2x-5)', '3-2x+5', '8-2x'],
  ['(2x)^3', '8x^3'],
  ['\\frac{1}{x}+\\frac{1}{y}', '\\frac{y}{xy}+\\frac{x}{xy}', '\\frac{x+y}{xy}'],
  ['(x^2)^3\\cdot x', 'x^6\\cdot x', 'x^7'],
  ['x^{-3}', '\\frac{1}{x^3}'],
  ['\\sqrt{4x^2}', '2x'],
  ['2(x+1)^2', '2(x^2+2x+1)', '2x^2+4x+2'],
  ['(x+2)(x+3)', 'x^2+3x+2x+6', 'x^2+5x+6'],
  ['\\frac{2x+4}{2}', 'x+2'],
  ['-2(x-3)', '-2x+6'],
  ['x+x', '2x'],
  ['(a+b)^2', 'a^2+2ab+b^2'],
  ['\\frac{x}{3}', '0.333x'], // rounding: approximate, not an error
  ['5x^0', '5'],
  ['(-3)^2', '9'],
];

describe('analyzeWorking — never flags correct work', () => {
  it.each(CORRECT_WORKINGS.map((w) => [w.join('  →  '), w] as const))('%s', (_, steps) => {
    const a = analyzeWorking(steps);
    expect(a.firstErrorIndex).toBeNull();
    for (const s of a.steps) expect(s.status).not.toBe('error');
    expect(a.finalAnswerCorrect).toBe(true);
  });
});

describe('analyzeWorking — input problems', () => {
  it('reports unreadable steps without blaming the student’s maths', () => {
    const a = analyzeWorking(['(x+1)^2', 'x^2+', 'x^2+2x+1']);
    expect(a.steps.map((s) => s.status)).toEqual(['problem', 'invalid-input', 'valid']);
    expect(a.firstErrorIndex).toBeNull();
  });
});
