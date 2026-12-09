import { describe, expect, it } from 'vitest';
import { toText } from '../ast';
import { parseLatex } from '../parse';

function text(latex: string): string {
  const r = parseLatex(latex);
  if (!r.ok) throw new Error(`Expected "${latex}" to parse, got ${r.code}: ${r.message}`);
  return toText(r.expr);
}

describe('parseLatex — keeps the structure the student wrote', () => {
  it.each([
    ['(x^2)^3', '(x^2)^3'], // NOT simplified to x^6
    ['x^2\\cdot x^3', 'x^2·x^3'], // NOT simplified to x^5
    ['\\frac{x^5}{x^2}', 'x^5/x^2'],
    ['(2x)^3', '(2·x)^3'],
    ['3x+2x', '3·x + 2·x'], // NOT reordered or combined
    ['-(x-4)', '-(x - 4)'],
    ['a-(b-c)', 'a - (b - c)'],
    ['a-b-c', 'a - b - c'],
    ['2(x+1)', '2·(x + 1)'],
    ['-2(x-3)', '-2·(x - 3)'],
    ['(-a)^2', '(-a)^2'],
    ['-x^2', '-x^2'],
    ['\\sqrt{x+9}', '√(x + 9)'],
    ['xy', 'x·y'],
    ['x^2+9-2x', 'x^2 + 9 - 2·x'],
  ])('%s  →  %s', (latex, expected) => {
    expect(text(latex)).toBe(expected);
  });

  it('reads "letter(bracket)" as multiplication, never as a function call', () => {
    expect(text('a(b+c)')).toBe('a·(b + c)');
    expect(text('k(x+1)')).toBe('k·(x + 1)');
    expect(text('ab(c+d)')).toBe('a·b·(c + d)');
    expect(text('2a\\left(b-c\\right)')).toBe('2·a·(b - c)');
    expect(text('x^2(x+1)')).toBe('x^2·(x + 1)');
    expect(text('\\pi(r+1)')).toBe('π·(r + 1)');
  });

  it('leaves LaTeX commands alone when inserting multiplication', () => {
    const r = parseLatex('\\sin(x)');
    expect(r.ok).toBe(false); // still "unsupported", not mangled into s·i·n
    if (!r.ok) expect(r.code).toBe('unsupported');
  });

  it('reads constants π and e', () => {
    expect(text('\\pi r^2')).toBe('π·r^2');
    expect(text('e^x')).toBe('e^x');
  });

  it('reads decimal commas as decimals (1,5 is one-and-a-half, not 15)', () => {
    expect(text('1{,}5x')).toBe('1.5·x');
  });

  it('reads fractions and decimals', () => {
    expect(text('\\frac{3}{4}x')).toBe('(3/4)·x');
    expect(text('0.5x')).toBe('0.5·x');
  });
});

describe('parseLatex — rejects input it cannot safely understand', () => {
  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['\\placeholder{}+2', 'incomplete'], // would otherwise silently become "2"
    ['x+', 'invalid'],
    ['\\frac{x}{}', 'invalid'],
    ['\\cdot', 'invalid'],
    ['x=3', 'equation'],
    ['x<3', 'equation'],
    ['\\sin x', 'unsupported'],
    ['i+1', 'unsupported'],
  ])('"%s" → %s', (latex, code) => {
    const r = parseLatex(latex);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe(code);
  });
});
