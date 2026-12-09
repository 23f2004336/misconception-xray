/**
 * Question templates for Diagnostic Detective.
 *
 * Each template makes a short problem plus its correct answer, with random
 * friendly numbers. Templates only need the CORRECT answer: the wrong answers
 * each misconception would produce are computed automatically by replaying
 * the mal-rules (see detective.ts), so they can never drift out of sync.
 *
 * Every template is tested over many random seeds: its answer must be
 * mathematically equal to its problem.
 */
import type { Rng } from './random';

export type Instruction = 'Expand' | 'Simplify' | 'Work out';

export interface ProblemTemplate {
  id: string;
  instruction: Instruction;
  /** Mal-rules this template is designed to reveal. */
  targets: string[];
  make(r: Rng): { problem: string; answer: string };
}

/** Two different whole numbers from a range. */
function twoDistinct(r: Rng, min: number, max: number): [number, number] {
  const a = r.int(min, max);
  let b = r.int(min, max);
  while (b === a) b = r.int(min, max);
  return [a, b];
}

const PYTHAGOREAN: [number, number, number][] = [
  [3, 4, 5],
  [6, 8, 10],
  [5, 12, 13],
  [8, 15, 17],
  [9, 12, 15],
];

export const TEMPLATES: ProblemTemplate[] = [
  // --- Brackets -------------------------------------------------------------
  {
    id: 'square-sum',
    instruction: 'Expand',
    targets: ['power-of-sum'],
    make: (r) => {
      const a = r.int(2, 7);
      return { problem: `(x+${a})^2`, answer: `x^2+${2 * a}x+${a * a}` };
    },
  },
  {
    id: 'square-difference',
    instruction: 'Expand',
    targets: ['power-of-sum'],
    make: (r) => {
      const a = r.int(2, 7);
      return { problem: `(x-${a})^2`, answer: `x^2-${2 * a}x+${a * a}` };
    },
  },
  {
    id: 'square-with-coefficient',
    instruction: 'Expand',
    targets: ['power-of-sum'],
    make: (r) => {
      const a = r.int(2, 4);
      const b = r.int(1, 5);
      return { problem: `(${a}x+${b})^2`, answer: `${a * a}x^2+${2 * a * b}x+${b * b}` };
    },
  },
  {
    id: 'multiply-bracket',
    instruction: 'Expand',
    targets: ['distribute-partially'],
    make: (r) => {
      const a = r.int(2, 6);
      const b = r.int(2, 9);
      return { problem: `${a}(x+${b})`, answer: `${a}x+${a * b}` };
    },
  },
  {
    id: 'multiply-long-bracket',
    instruction: 'Expand',
    targets: ['distribute-partially'],
    make: (r) => {
      const a = r.int(2, 5);
      const b = r.int(2, 6);
      const c = r.int(2, 9);
      return { problem: `${a}(x^2+${b}x+${c})`, answer: `${a}x^2+${a * b}x+${a * c}` };
    },
  },
  {
    id: 'negative-multiplier',
    instruction: 'Expand',
    targets: ['sign-error-distributing', 'distribute-partially'],
    make: (r) => {
      const a = r.int(2, 6);
      const b = r.int(2, 9);
      return { problem: `-${a}(x-${b})`, answer: `-${a}x+${a * b}` };
    },
  },
  {
    id: 'double-bracket',
    instruction: 'Expand',
    targets: ['foil-firsts-lasts'],
    make: (r) => {
      const [a, b] = twoDistinct(r, 2, 6);
      return { problem: `(x+${a})(x+${b})`, answer: `x^2+${a + b}x+${a * b}` };
    },
  },
  // --- Signs ----------------------------------------------------------------
  {
    id: 'subtract-bracket',
    instruction: 'Simplify',
    targets: ['negate-first-term-only'],
    make: (r) => {
      const a = r.int(2, 9);
      const b = r.int(2, 5);
      const c = r.int(2, 9);
      return { problem: `${a}-(${b}x-${c})`, answer: `${a + c}-${b}x` };
    },
  },
  {
    id: 'subtract-bracket-with-x',
    instruction: 'Simplify',
    targets: ['negate-first-term-only'],
    make: (r) => {
      const b = r.int(3, 7);
      const c = r.int(2, 9);
      return { problem: `${b}x-(x+${c})`, answer: `${b - 1}x-${c}` };
    },
  },
  {
    id: 'square-negative-number',
    instruction: 'Work out',
    targets: ['square-of-negative'],
    make: (r) => {
      const a = r.int(2, 9);
      return { problem: `(-${a})^2`, answer: `${a * a}` };
    },
  },
  {
    id: 'negative-of-square',
    instruction: 'Work out',
    targets: ['square-of-negative'],
    make: (r) => {
      const a = r.int(2, 9);
      return { problem: `-${a}^2`, answer: `-${a * a}` };
    },
  },
  // --- Fractions ------------------------------------------------------------
  {
    id: 'add-unit-fractions',
    instruction: 'Work out',
    targets: ['add-fractions-across', 'add-tops-multiply-bottoms'],
    make: (r) => {
      const [a, b] = twoDistinct(r, 2, 7);
      return { problem: `\\frac{1}{${a}}+\\frac{1}{${b}}`, answer: `\\frac{${a + b}}{${a * b}}` };
    },
  },
  {
    id: 'add-fractions',
    instruction: 'Work out',
    targets: ['add-fractions-across', 'add-tops-multiply-bottoms'],
    make: (r) => {
      const [a, b] = twoDistinct(r, 2, 6);
      const p = r.int(2, 4);
      const q = r.int(1, 4);
      return { problem: `\\frac{${p}}{${a}}+\\frac{${q}}{${b}}`, answer: `\\frac{${p * b + q * a}}{${a * b}}` };
    },
  },
  {
    id: 'divide-sum',
    instruction: 'Simplify',
    targets: ['divide-partially'],
    make: (r) => {
      const a = r.int(2, 5);
      const k = r.int(2, 5);
      return { problem: `\\frac{${a}x+${a * k}}{${a}}`, answer: `x+${k}` };
    },
  },
  {
    id: 'divide-numeric-sum',
    instruction: 'Work out',
    targets: ['cancel-across-addition', 'divide-partially'],
    make: (r) => {
      const a = r.int(2, 5);
      const k = r.int(2, 4);
      return { problem: `\\frac{${a}+${a * k}}{${a}}`, answer: `${1 + k}` };
    },
  },
  {
    id: 'cancel-variable',
    instruction: 'Simplify',
    targets: ['cancel-across-addition'],
    make: (r) => {
      const a = r.int(2, 9);
      return { problem: `\\frac{x+${a}}{x}`, answer: `1+\\frac{${a}}{x}` };
    },
  },
  {
    id: 'fraction-over-sum',
    instruction: 'Work out',
    targets: ['split-fraction-denominator'],
    make: (r) => {
      const [a, b] = twoDistinct(r, 2, 5);
      return { problem: `\\frac{1}{${a}+${b}}`, answer: `\\frac{1}{${a + b}}` };
    },
  },
  // --- Roots ----------------------------------------------------------------
  {
    id: 'root-of-sum',
    instruction: 'Work out',
    targets: ['root-of-sum'],
    make: (r) => {
      // Pythagorean triples, so the correct answer is a whole number too: √(9+16) = 5.
      const [p, q, h] = r.pick(PYTHAGOREAN);
      return { problem: `\\sqrt{${p * p}+${q * q}}`, answer: `${h}` };
    },
  },
  // --- Exponents ------------------------------------------------------------
  {
    id: 'multiply-powers',
    instruction: 'Simplify',
    targets: ['multiply-exponents-in-product'],
    make: (r) => {
      const [m, n] = twoDistinct(r, 2, 5);
      return { problem: `x^{${m}}\\cdot x^{${n}}`, answer: `x^{${m + n}}` };
    },
  },
  {
    id: 'power-of-power',
    instruction: 'Simplify',
    targets: ['add-exponents-power-of-power'],
    make: (r) => {
      const [m, n] = twoDistinct(r, 2, 5);
      return { problem: `(x^{${m}})^{${n}}`, answer: `x^{${m * n}}` };
    },
  },
  {
    id: 'divide-powers',
    instruction: 'Simplify',
    targets: ['divide-exponents-in-quotient'],
    make: (r) => {
      const n = r.int(2, 3);
      const k = r.int(3, 4);
      return { problem: `\\frac{x^{${n * k}}}{x^{${n}}}`, answer: `x^{${n * k - n}}` };
    },
  },
  {
    id: 'power-of-product',
    instruction: 'Simplify',
    targets: ['power-of-product-partial'],
    make: (r) => {
      const a = r.int(2, 5);
      const n = r.int(2, 3);
      return { problem: `(${a}x)^{${n}}`, answer: `${a ** n}x^{${n}}` };
    },
  },
  {
    id: 'number-power',
    instruction: 'Work out',
    targets: ['multiply-base-by-exponent'],
    make: (r) => {
      const a = r.int(3, 6);
      const n = r.int(2, 4);
      return { problem: `${a}^{${n}}`, answer: `${a ** n}` };
    },
  },
  {
    id: 'negative-power',
    instruction: 'Work out',
    targets: ['negative-exponent-negative'],
    make: (r) => {
      const a = r.int(2, 5);
      const n = r.int(1, 3);
      return { problem: `${a}^{-${n}}`, answer: `\\frac{1}{${a ** n}}` };
    },
  },
  {
    id: 'zero-power',
    instruction: 'Simplify',
    targets: ['zero-power'],
    make: (r) => {
      const a = r.int(2, 9);
      return { problem: `${a}x^0`, answer: `${a}` };
    },
  },
  {
    id: 'sum-of-powers',
    instruction: 'Work out',
    targets: ['add-powers-in-sum'],
    make: (r) => {
      const a = r.int(2, 3);
      const [m, n] = twoDistinct(r, 1, 3);
      return { problem: `${a}^{${m}}+${a}^{${n}}`, answer: `${a ** m + a ** n}` };
    },
  },
  // --- Collecting terms -----------------------------------------------------
  {
    id: 'add-like-terms',
    instruction: 'Simplify',
    targets: ['adding-like-terms-squares'],
    make: (r) => {
      const [a, b] = twoDistinct(r, 2, 7);
      return { problem: `${a}x+${b}x`, answer: `${a + b}x` };
    },
  },
  {
    id: 'multiply-like-terms',
    instruction: 'Simplify',
    targets: ['multiplying-like-terms-doubles'],
    make: (r) => {
      const a = r.int(2, 5);
      return { problem: `${a}x\\cdot x`, answer: `${a}x^2` };
    },
  },
  {
    id: 'collect-terms',
    instruction: 'Simplify',
    targets: ['combine-unlike-terms'],
    make: (r) => {
      const [a, c] = twoDistinct(r, 2, 6);
      const b = r.int(2, 9);
      return { problem: `${a}x+${b}+${c}x`, answer: `${a + c}x+${b}` };
    },
  },
  {
    id: 'collect-powers',
    instruction: 'Simplify',
    targets: ['add-powers-in-sum', 'combine-unlike-terms'],
    make: (r) => {
      const [a, b] = twoDistinct(r, 2, 5);
      return { problem: `${a}x^2+${b}x^3+x^2`, answer: `${a + 1}x^2+${b}x^3` };
    },
  },
];

export const TEMPLATES_BY_ID: ReadonlyMap<string, ProblemTemplate> = new Map(TEMPLATES.map((t) => [t.id, t]));
