import { describe, expect, it } from 'vitest';
import { parseLatex } from '../../../engine/parse';
import { checkEquivalence } from '../../../engine/equivalence';
import { joinExponentDigits } from '../exponents';

describe('joinExponentDigits', () => {
  it.each([
    ['x^10', 'x^{10}'],
    ['2x^12+x^3', '2x^{12}+x^3'],
    ['x^123', 'x^{123}'],
    ['y^24\\cdot x^10', 'y^{24}\\cdot x^{10}'],
  ])('%s -> %s', (input, expected) => {
    expect(joinExponentDigits(input)).toBe(expected);
  });

  it.each(['x^2+3', 'x^{10}', '3x^2', 'x^2y', '\\frac{x^2}{3}', 'x^{2}3'])('leaves %s alone', (input) => {
    expect(joinExponentDigits(input)).toBe(input);
  });

  it('turns the misread x^1·0 back into x^10', () => {
    const fixed = parseLatex(joinExponentDigits('x^10'));
    const intended = parseLatex('x^{10}');
    if (!fixed.ok || !intended.ok) throw new Error('parse failed');
    expect(checkEquivalence(fixed.expr, intended.expr).verdict).toBe('equivalent');
  });
});
