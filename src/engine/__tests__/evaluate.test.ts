import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { parseLatex } from '../parse';

function valueOf(latex: string, env: Record<string, number> = {}): number {
  const r = parseLatex(latex);
  if (!r.ok) throw new Error(`parse failed: ${latex}`);
  return evaluate(r.expr, env);
}

describe('evaluate', () => {
  it.each([
    ['(x+3)^2-2x', { x: 2 }, 21],
    ['\\frac{1}{x+1}+\\frac{2}{x}', { x: 2 }, 1 / 3 + 1],
    ['\\sqrt{x+9}', { x: 7 }, 4],
    ['2x(x-1)', { x: 2 }, 4],
    ['x^{-2}', { x: 2 }, 0.25],
    ['-(x-4)', { x: 2 }, 2],
    ['(-a)^2', { a: 3 }, 9],
    ['-a^2', { a: 3 }, -9],
    ['x^{\\frac{1}{2}}', { x: 9 }, 3],
    ['\\sqrt[3]{x}', { x: -8 }, -2],
    ['a-b-c', { a: 10, b: 3, c: 2 }, 5],
    ['a-(b-c)', { a: 10, b: 3, c: 2 }, 9],
    ['\\frac{3}{4}', {}, 0.75],
    ['1{,}5x', { x: 2 }, 3],
  ])('%s at %j = %d', (latex, env, expected) => {
    expect(valueOf(latex, env)).toBeCloseTo(expected, 12);
  });

  it('returns NaN (skip) where the expression is undefined', () => {
    expect(valueOf('\\frac{1}{x}', { x: 0 })).toBeNaN();
    expect(valueOf('\\sqrt{x}', { x: -1 })).toBeNaN();
    expect(valueOf('x+y', { x: 1 })).toBeNaN(); // y missing
  });
});
