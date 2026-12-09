import { describe, expect, it } from 'vitest';
import { checkEquivalence } from '../equivalence';
import { parseLatex } from '../parse';

function verdict(a: string, b: string) {
  const pa = parseLatex(a);
  const pb = parseLatex(b);
  if (!pa.ok || !pb.ok) throw new Error(`parse failed: ${a} | ${b}`);
  return checkEquivalence(pa.expr, pb.expr);
}

/**
 * CORRECT steps. Flagging any of these would tell a student that correct work
 * is wrong — the failure we must never make.
 */
const CORRECT_STEPS: [string, string][] = [
  ['(x+3)^2', 'x^2+6x+9'],
  ['(x+3)^2-2x', 'x^2+4x+9'],
  ['x^2+9-2x', 'x^2-2x+9'],
  ['-(x-4)', '4-x'],
  ['-(x-4)', '-x+4'],
  ['x^2\\cdot x^3', 'x^5'],
  ['(x^2)^3', 'x^6'],
  ['\\frac{x^5}{x^2}', 'x^3'],
  ['(2x)^3', '8x^3'],
  ['\\frac{1}{x}+\\frac{1}{y}', '\\frac{x+y}{xy}'],
  ['\\frac{x^2-9}{x-3}', 'x+3'], // undefined at x = 3, still the same expression
  ['\\sqrt{x^2}', 'x'], // school convention: variables under roots are positive
  ['\\sqrt{4x^2}', '2x'],
  ['x^{-2}', '\\frac{1}{x^2}'],
  ['x^{\\frac{1}{2}}', '\\sqrt{x}'],
  ['\\sqrt{x}\\sqrt{y}', '\\sqrt{xy}'],
  ['2(x+1)-3', '2x-1'],
  ['x^0', '1'],
  ['(a+b)(a-b)', 'a^2-b^2'],
  ['a-(b-c)', 'a-b+c'],
  ['\\frac{3}{4}x', '0.75x'],
  ['1{,}5x', '\\frac{3}{2}x'],
  ['\\frac{x}{x}', '1'],
  ['2x+3x', '5x'],
  ['3x+2', '2+3x'],
  ['(x+1)^{10}', '(1+x)^{10}'],
  ['\\pi r^2', 'r^2\\pi'],
  ['\\frac{6}{8}', '\\frac{3}{4}'],
];

/** Classic student misconceptions. Each must be detected as different. */
const MISCONCEPTIONS: [string, string, string][] = [
  ['(x+3)^2', 'x^2+9', 'squaring each term of a sum'],
  ['(a+b)^2', 'a^2+b^2', 'squaring each term of a sum'],
  ['\\sqrt{x+9}', '\\sqrt{x}+3', 'square root of each term'],
  ['-(x-4)', '-x-4', 'negative applied to first term only'],
  ['2(x+1)', '2x+1', 'distributing to first term only'],
  ['\\frac{1}{x}+\\frac{1}{y}', '\\frac{2}{x+y}', 'adding numerators and denominators'],
  ['\\frac{a}{b}+\\frac{c}{d}', '\\frac{a+c}{b+d}', 'adding numerators and denominators'],
  ['x^2\\cdot x^3', 'x^6', 'multiplying exponents instead of adding'],
  ['(x^2)^3', 'x^5', 'adding exponents instead of multiplying'],
  ['\\frac{x^6}{x^2}', 'x^3', 'dividing exponents instead of subtracting'],
  ['(2x)^3', '2x^3', 'power applied to one factor only'],
  ['\\frac{x+5}{x}', '5', 'cancelling across addition'],
  ['x^{-2}', '-x^2', 'negative exponent means negative'],
  ['(-a)^2', '-a^2', 'sign lost when squaring a negative'],
  ['x^0', '0', 'anything to the power 0 is 0'],
  ['3x+2', '5x', 'combining unlike terms'],
  ['\\frac{1}{a+b}', '\\frac{1}{a}+\\frac{1}{b}', 'splitting a fraction over a sum in the denominator'],
  ['a-(b-c)', 'a-b-c', 'subtracting a bracket without flipping inner sign'],
];

describe('checkEquivalence — never flags correct work', () => {
  it.each(CORRECT_STEPS)('%s  ≡  %s', (a, b) => {
    expect(verdict(a, b).verdict).toBe('equivalent');
  });
});

describe('checkEquivalence — catches classic misconceptions', () => {
  it.each(MISCONCEPTIONS)('%s  ≠  %s  (%s)', (a, b) => {
    const r = verdict(a, b);
    expect(r.verdict).toBe('different');
    expect(r.witness).toBeDefined();
  });
});

describe('checkEquivalence — safety behaviour', () => {
  it('is not fooled by expressions that agree at "easy" points like 0, 1 and 2', () => {
    expect(verdict('x^2', 'x').verdict).toBe('different'); // equal at 0 and 1
    expect(verdict('2x', 'x^2').verdict).toBe('different'); // equal at 0 and 2
  });

  it('treats a rounded decimal as approximate, not as a mistake', () => {
    expect(verdict('\\frac{x}{3}', '0.333x').verdict).toBe('approximate');
  });

  it('returns unknown (never "different") when it cannot evaluate enough points', () => {
    // √(-x) is undefined for every positive x we sample.
    expect(verdict('\\sqrt{-x}', '\\sqrt{-x}+1').verdict).toBe('unknown');
  });

  it('compares constant expressions exactly', () => {
    expect(verdict('2+3', '5').verdict).toBe('equivalent');
    expect(verdict('2+3', '6').verdict).toBe('different');
  });

  it('is deterministic: the same input always gives the same result', () => {
    const first = verdict('(x+1)^2', 'x^2+1');
    const second = verdict('(x+1)^2', 'x^2+1');
    expect(second).toEqual(first);
  });
});
