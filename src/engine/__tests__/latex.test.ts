import { describe, expect, it } from 'vitest';
import { toLatex } from '../latex';
import { parseLatex } from '../parse';
import { equals } from '../tree';

/** Printing then re-reading must give back exactly the same tree. */
describe('toLatex round-trip', () => {
  it.each([
    '(x+3)^2-2x',
    'x^2+9-2x',
    '-(x-4)',
    'a-(b-c)',
    '2(x+1)',
    '-2(x-3)',
    '(x+2)(x+3)',
    '(2x)^3',
    '(x^2)^3',
    'x^2\\cdot x^3',
    '\\frac{x^5}{x^2}',
    '\\frac{1}{x}+\\frac{1}{y}',
    '\\sqrt{x+9}',
    '\\sqrt[3]{x}',
    '(-a)^2',
    '-a^2',
    'x^{-2}',
    '\\frac{3}{4}x',
    '\\pi r^2',
    '2^{-1}',
    'xy',
    '3\\cdot4',
    '3\\cdot4^2', // must not print as "34^2"
    '2\\cdot2^3\\cdot3\\cdot2^4',
    'a(b+c)',
    '2^3x',
  ])('%s', (latex) => {
    const first = parseLatex(latex);
    if (!first.ok) throw new Error('parse failed');
    const printed = toLatex(first.expr);
    const second = parseLatex(printed);
    if (!second.ok) throw new Error(`re-parse failed for printed "${printed}"`);
    expect(equals(second.expr, first.expr), `printed as ${printed}`).toBe(true);
  });
});
