/**
 * The mal-rule library: known WRONG rules that students apply.
 *
 * Each rule can reproduce the mistake on any matching part of an expression
 * (`rewrite`). The diagnoser replays every rule on the previous step and checks
 * whether the result equals what the student actually wrote. If it does, we
 * know not just THAT the step is wrong, but WHICH wrong belief produced it.
 *
 * Research background: "buggy rules" / "mal-rules" were studied in
 * intelligent tutoring systems from the late 1970s (Brown & Burton's BUGGY;
 * Sleeman's mal-rules for algebra). The specific misconceptions below are
 * widely documented in mathematics-education research.
 *
 * Every rule's `examples` are run as tests: the diagnoser must identify the
 * rule from each example. A rule cannot ship without passing.
 */
import { add, div, mul, num, pow, sqrt, type Expr } from './ast';
import {
  asPower,
  buildTerm,
  equals,
  factorsOf,
  isNegative,
  negate,
  plus,
  product,
  splitTerm,
  times,
  withoutSign,
} from './tree';

export type Topic = 'brackets' | 'exponents' | 'fractions' | 'roots' | 'signs' | 'terms';

export const TOPICS: Record<Topic, { label: string; description: string }> = {
  brackets: { label: 'Expanding brackets', description: 'Multiplying out and squaring brackets' },
  exponents: { label: 'Powers & exponents', description: 'Laws of indices' },
  fractions: { label: 'Fractions', description: 'Adding, simplifying and cancelling fractions' },
  roots: { label: 'Roots', description: 'Square roots and other roots' },
  signs: { label: 'Negative signs', description: 'Minus signs, brackets and negatives' },
  terms: { label: 'Collecting terms', description: 'Like terms and unlike terms' },
};

export interface MalRule {
  id: string;
  /** Short name of the misconception, shown as the headline. */
  title: string;
  topic: Topic;
  /** The false rule the student is (implicitly) using. */
  wrongLatex: string;
  /** The true rule. */
  correctLatex: string;
  /** What the student did, in plain words. */
  whatHappened: string;
  /** Why this mistake is natural — respectful, never blaming. */
  whyItFeelsRight: string;
  /** How to think about it correctly. */
  howToFix: string;
  /** Worked examples (LaTeX). Each is a regression test. */
  examples: { before: string; after: string }[];
  /** All the ways this mistake could rewrite THIS node (not its descendants). */
  rewrite(node: Expr): Expr[];
}

// ---------------------------------------------------------------------------
// Small helpers for writing rules
// ---------------------------------------------------------------------------

const isInt = (e: Expr, min = -Infinity): e is { kind: 'num'; value: number } =>
  e.kind === 'num' && Number.isInteger(e.value) && e.value >= min;

/** All index pairs i < j. */
function pairs<T>(xs: readonly T[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) out.push([i, j]);
  return out;
}

/** Replace items i and j of a list with a single merged item (placed at i). */
function mergePair(xs: readonly Expr[], i: number, j: number, merged: Expr): Expr[] {
  return xs.flatMap((x, k) => (k === i ? [merged] : k === j ? [] : [x]));
}

function sumOf(terms: Expr[]): Expr {
  if (terms.length === 0) return num(0);
  return add(...terms);
}

/** A fraction-like term: a/b, or -(a/b). */
function asFraction(t: Expr): { n: Expr; d: Expr; sign: 1 | -1 } | null {
  if (t.kind === 'div') return { n: t.num, d: t.den, sign: 1 };
  if (t.kind === 'neg' && t.arg.kind === 'div') return { n: t.arg.num, d: t.arg.den, sign: -1 };
  return null;
}

/** Apply f to a term's magnitude, keeping its sign outside: -t -> -f(t). */
function signOutside(t: Expr, f: (x: Expr) => Expr): Expr {
  return isNegative(t) ? negate(f(withoutSign(t))) : f(t);
}

// ---------------------------------------------------------------------------
// The library
// ---------------------------------------------------------------------------

export const MAL_RULES: MalRule[] = [
  {
    id: 'power-of-sum',
    title: 'Squaring each term of a bracket separately',
    topic: 'brackets',
    wrongLatex: '(a+b)^2 = a^2+b^2',
    correctLatex: '(a+b)^2 = a^2+2ab+b^2',
    whatHappened: 'You applied the power to each term inside the bracket separately.',
    whyItFeelsRight:
      'Powers DO spread over multiplication — (ab)² = a²b² — so it feels natural that they spread over addition too. But addition behaves differently.',
    howToFix:
      'Write the power out as repeated multiplication: (a+b)² = (a+b)(a+b). Then multiply every term by every term — the middle "2ab" appears.',
    examples: [
      { before: '(x+3)^2', after: 'x^2+9' },
      { before: '(x-5)^2', after: 'x^2-25' },
      { before: '(2x+1)^2', after: '4x^2+1' },
    ],
    rewrite(node) {
      if (node.kind !== 'pow' || node.base.kind !== 'add' || !isInt(node.exp, 2)) return [];
      const n = node.exp;
      const terms = node.base.terms;
      const out = [add(...terms.map((t) => pow(t, n)))]; // (x-5)^2 -> x^2 + (-5)^2
      if (terms.some(isNegative)) out.push(add(...terms.map((t) => signOutside(t, (x) => pow(x, n))))); // -> x^2 - 5^2
      return out;
    },
  },
  {
    id: 'root-of-sum',
    title: 'Taking the root of each term separately',
    topic: 'roots',
    wrongLatex: '\\sqrt{a+b} = \\sqrt{a}+\\sqrt{b}',
    correctLatex: '\\sqrt{a+b} \\text{ cannot be split up}',
    whatHappened: 'You took the square root of each term inside the root separately.',
    whyItFeelsRight:
      'Roots DO split over multiplication — √(ab) = √a·√b — so it seems they should split over addition as well.',
    howToFix: 'Check with numbers: √(9+16) = √25 = 5, but √9 + √16 = 3 + 4 = 7. A root of a sum must stay whole.',
    examples: [
      { before: '\\sqrt{x^2+16}', after: 'x+4' },
      { before: '\\sqrt{x+9}', after: '\\sqrt{x}+3' },
    ],
    rewrite(node) {
      if (node.kind === 'sqrt' && node.arg.kind === 'add') {
        return [add(...node.arg.terms.map((t) => signOutside(t, sqrt)))];
      }
      if (node.kind === 'root' && node.arg.kind === 'add') {
        const index = node.index;
        return [add(...node.arg.terms.map((t) => signOutside(t, (x) => ({ kind: 'root', arg: x, index }))))];
      }
      return [];
    },
  },
  {
    id: 'negate-first-term-only',
    title: 'The minus sign only changed the first term',
    topic: 'signs',
    wrongLatex: '-(a-b) = -a-b',
    correctLatex: '-(a-b) = -a+b',
    whatHappened: 'The minus sign in front of the bracket was applied to the first term only.',
    whyItFeelsRight:
      'When you remove a bracket, the first term is right next to the minus sign, so it is easy to change only that one.',
    howToFix:
      'A minus in front of a bracket means "multiply everything inside by −1". Every term inside changes sign: −(a − b) = −a + b.',
    examples: [
      { before: '-(x-4)', after: '-x-4' },
      { before: '3-(2x-5)', after: '3-2x-5' },
      { before: 'a-(b-c)', after: 'a-b-c' },
    ],
    rewrite(node) {
      if (node.kind !== 'neg' || node.arg.kind !== 'add') return [];
      const [first, ...rest] = node.arg.terms;
      return [add(negate(first!), ...rest)];
    },
  },
  {
    id: 'distribute-partially',
    title: 'Not multiplying every term in the bracket',
    topic: 'brackets',
    wrongLatex: 'a(b+c) = ab+c',
    correctLatex: 'a(b+c) = ab+ac',
    whatHappened: 'The number outside the bracket did not multiply every term inside it.',
    whyItFeelsRight:
      'The first term is closest to the multiplier, and a lone number at the end of a bracket is easy to skip — so it feels like only some terms are being multiplied.',
    howToFix: 'The multiplier reaches every term in the bracket. Draw an arrow from the outside number to EACH term.',
    examples: [
      { before: '2(x+4)', after: '2x+4' },
      { before: '3(x-2)+1', after: '3x-2+1' },
      { before: '2(x^2+2x+1)', after: '2x^2+4x+1' },
    ],
    rewrite(node) {
      if (node.kind !== 'mul') return [];
      const sums = node.factors.filter((f) => f.kind === 'add');
      if (sums.length !== 1) return [];
      const sum = sums[0]! as Extract<Expr, { kind: 'add' }>;
      const others = node.factors.filter((f) => f !== sum);
      const terms = sum.terms;
      const mult = (t: Expr): Expr => mul(...others, t);
      // Every term multiplied except one (for two terms this includes "first term only")...
      const out = terms.map((_, skip) => add(...terms.map((t, k) => (k === skip ? t : mult(t)))));
      // ...or, with three or more terms, only the first term multiplied.
      if (terms.length >= 3) out.push(add(mult(terms[0]!), ...terms.slice(1)));
      return out;
    },
  },
  {
    id: 'sign-error-distributing',
    title: 'Losing the negative when multiplying out',
    topic: 'signs',
    wrongLatex: '-a(b-c) = -ab-ac',
    correctLatex: '-a(b-c) = -ab+ac',
    whatHappened: 'The negative number outside the bracket changed the sign of the first term only.',
    whyItFeelsRight: 'You multiplied every term (good!) but kept the minus sign only for the first one.',
    howToFix: 'Multiply each term by the negative number, sign included: (−2)·(−3) = +6.',
    examples: [{ before: '-2(x-3)', after: '-2x-6' }],
    rewrite(node) {
      if (node.kind !== 'mul') return [];
      const sums = node.factors.filter((f) => f.kind === 'add');
      if (sums.length !== 1) return [];
      const sum = sums[0]! as Extract<Expr, { kind: 'add' }>;
      const others = node.factors.filter((f) => f !== sum);
      const coef = splitTerm(product(others));
      if (coef.coef >= 0) return [];
      const positive = buildTerm(-coef.coef, coef.part);
      const [first, ...rest] = sum.terms;
      return [add(mul(product(others), first!), ...rest.map((t) => mul(positive, t)))];
    },
  },
  {
    id: 'foil-firsts-lasts',
    title: 'Multiplying only the first terms and the last terms',
    topic: 'brackets',
    wrongLatex: '(a+b)(c+d) = ac+bd',
    correctLatex: '(a+b)(c+d) = ac+ad+bc+bd',
    whatHappened: 'You multiplied the first terms together and the last terms together, but missed the cross terms.',
    whyItFeelsRight: 'Pairing up terms "in order" looks tidy and symmetric.',
    howToFix: 'Each term in the first bracket must multiply each term in the second: that is 4 products, not 2. A grid helps.',
    examples: [{ before: '(x+2)(x+3)', after: 'x^2+6' }],
    rewrite(node) {
      if (node.kind !== 'mul' || node.factors.length !== 2) return [];
      const [p, q] = node.factors;
      if (p!.kind !== 'add' || q!.kind !== 'add' || p!.terms.length !== 2 || q!.terms.length !== 2) return [];
      return [add(mul(p!.terms[0]!, q!.terms[0]!), mul(p!.terms[1]!, q!.terms[1]!))];
    },
  },
  {
    id: 'add-fractions-across',
    title: 'Adding tops and adding bottoms',
    topic: 'fractions',
    wrongLatex: '\\frac{a}{b}+\\frac{c}{d} = \\frac{a+c}{b+d}',
    correctLatex: '\\frac{a}{b}+\\frac{c}{d} = \\frac{ad+bc}{bd}',
    whatHappened: 'You added the numerators together and the denominators together.',
    whyItFeelsRight:
      'Multiplying fractions works "straight across" (top×top, bottom×bottom), so adding straight across feels consistent.',
    howToFix: 'Fractions can only be added when they share a denominator. Rewrite both with a common denominator first.',
    examples: [
      { before: '\\frac{1}{x}+\\frac{1}{y}', after: '\\frac{2}{x+y}' },
      { before: '\\frac{1}{2}+\\frac{1}{3}', after: '\\frac{2}{5}' },
      { before: '\\frac{x}{3}+\\frac{2}{5}', after: '\\frac{x+2}{8}' },
    ],
    rewrite(node) {
      if (node.kind !== 'add') return [];
      const out: Expr[] = [];
      for (const [i, j] of pairs(node.terms)) {
        const f = asFraction(node.terms[i]!);
        const g = asFraction(node.terms[j]!);
        if (!f || !g) continue;
        const n = add(f.sign === 1 ? f.n : negate(f.n), g.sign === 1 ? g.n : negate(g.n));
        const d = add(f.sign === 1 ? f.d : negate(f.d), g.sign === 1 ? g.d : negate(g.d));
        out.push(sumOf(mergePair(node.terms, i, j, div(n, d))));
      }
      return out;
    },
  },
  {
    id: 'add-tops-multiply-bottoms',
    title: 'Adding tops but multiplying bottoms',
    topic: 'fractions',
    wrongLatex: '\\frac{a}{b}+\\frac{c}{d} = \\frac{a+c}{bd}',
    correctLatex: '\\frac{a}{b}+\\frac{c}{d} = \\frac{ad+bc}{bd}',
    whatHappened: 'You found a common denominator, but did not adjust the numerators to match it.',
    whyItFeelsRight: 'Multiplying the denominators is the right first move — the numerators just need the same treatment.',
    howToFix: 'When the bottom of a fraction is multiplied by something, its top must be multiplied by the same thing.',
    examples: [{ before: '\\frac{1}{2}+\\frac{1}{3}', after: '\\frac{2}{6}' }],
    rewrite(node) {
      if (node.kind !== 'add') return [];
      const out: Expr[] = [];
      for (const [i, j] of pairs(node.terms)) {
        const f = asFraction(node.terms[i]!);
        const g = asFraction(node.terms[j]!);
        if (!f || !g || equals(f.d, g.d)) continue;
        const n = add(f.sign === 1 ? f.n : negate(f.n), g.sign === 1 ? g.n : negate(g.n));
        out.push(sumOf(mergePair(node.terms, i, j, div(n, times(f.d, g.d)))));
      }
      return out;
    },
  },
  {
    id: 'multiply-exponents-in-product',
    title: 'Multiplying the powers instead of adding them',
    topic: 'exponents',
    wrongLatex: 'x^m \\cdot x^n = x^{mn}',
    correctLatex: 'x^m \\cdot x^n = x^{m+n}',
    whatHappened: 'When multiplying powers of the same base, you multiplied the exponents.',
    whyItFeelsRight: 'There is a multiplication sign in the question, so multiplying the exponents feels like the matching move.',
    howToFix: 'Count the factors: x²·x³ = (x·x)·(x·x·x) = x⁵. Exponents ADD when you multiply powers.',
    examples: [
      { before: 'x^2\\cdot x^3', after: 'x^6' },
      { before: '2x^3\\cdot 3x^4', after: '6x^{12}' },
    ],
    rewrite(node) {
      if (node.kind !== 'mul') return [];
      const out: Expr[] = [];
      for (const [i, j] of pairs(node.factors)) {
        const a = node.factors[i]!;
        const b = node.factors[j]!;
        if (a.kind !== 'pow' || b.kind !== 'pow' || !equals(a.base, b.base)) continue;
        out.push(product(mergePair(node.factors, i, j, pow(a.base, times(a.exp, b.exp)))));
      }
      return out;
    },
  },
  {
    id: 'add-exponents-power-of-power',
    title: 'Adding the powers instead of multiplying them',
    topic: 'exponents',
    wrongLatex: '(x^m)^n = x^{m+n}',
    correctLatex: '(x^m)^n = x^{mn}',
    whatHappened: 'For a power raised to another power, you added the exponents.',
    whyItFeelsRight: 'Adding exponents is correct for x^m·x^n, so it is easy to use the same move here.',
    howToFix: '(x²)³ means x²·x²·x² — three lots of 2, so 2×3 = 6. Exponents MULTIPLY for a power of a power.',
    examples: [{ before: '(x^2)^3', after: 'x^5' }],
    rewrite(node) {
      if (node.kind !== 'pow' || node.base.kind !== 'pow') return [];
      return [pow(node.base.base, plus(node.base.exp, node.exp))];
    },
  },
  {
    id: 'divide-exponents-in-quotient',
    title: 'Dividing the powers instead of subtracting them',
    topic: 'exponents',
    wrongLatex: '\\frac{x^m}{x^n} = x^{m/n}',
    correctLatex: '\\frac{x^m}{x^n} = x^{m-n}',
    whatHappened: 'When dividing powers of the same base, you divided the exponents.',
    whyItFeelsRight: 'There is a division in the question, so dividing the exponents looks like the matching move.',
    howToFix: 'Cancel factors: x⁶/x² = (x·x·x·x·x·x)/(x·x) = x⁴. Exponents SUBTRACT when you divide powers.',
    examples: [
      { before: '\\frac{x^6}{x^2}', after: 'x^3' },
      { before: '\\frac{6x^8}{2x^2}', after: '3x^4' },
    ],
    rewrite(node) {
      if (node.kind !== 'div') return [];
      const top = factorsOf(node.num);
      const bottom = factorsOf(node.den);
      const out: Expr[] = [];
      top.forEach((t, i) => {
        bottom.forEach((b, j) => {
          if (t.kind !== 'pow' || b.kind !== 'pow' || !equals(t.base, b.base)) return;
          const newTop = top.map((x, k) => (k === i ? pow(t.base, divide(t.exp, b.exp)) : x));
          const newBottom = bottom.filter((_, k) => k !== j);
          out.push(newBottom.length === 0 ? product(newTop) : div(product(newTop), product(newBottom)));
        });
      });
      return out;
    },
  },
  {
    id: 'power-of-product-partial',
    title: 'Applying the power to only part of a product',
    topic: 'exponents',
    wrongLatex: '(ab)^n = ab^n',
    correctLatex: '(ab)^n = a^n b^n',
    whatHappened: 'The power outside the bracket was applied to only one of the factors inside it.',
    whyItFeelsRight: 'In 2x³ the power belongs only to x, so (2x)³ can look like the same thing with extra brackets.',
    howToFix: 'Brackets mean the WHOLE product is raised to the power: (2x)³ = 2x·2x·2x = 8x³.',
    examples: [
      { before: '(2x)^3', after: '2x^3' },
      { before: '(3y)^2', after: '3y^2' },
    ],
    rewrite(node) {
      if (node.kind !== 'pow' || node.base.kind !== 'mul') return [];
      const fs = node.base.factors;
      const exp = node.exp;
      return fs.map((_, i) => product(fs.map((f, k) => (k === i ? pow(f, exp) : f))));
    },
  },
  {
    id: 'multiply-base-by-exponent',
    title: 'Multiplying by the power instead of repeated multiplication',
    topic: 'exponents',
    wrongLatex: 'x^n = n\\cdot x',
    correctLatex: 'x^n = \\underbrace{x\\cdot x\\cdots x}_{n\\text{ times}}',
    whatHappened: 'The power was treated as a multiplier: the base was multiplied BY the exponent.',
    whyItFeelsRight: 'Both are "repeated" operations, and 2² = 2·2 = 4 happens to give the same answer, which hides the mistake.',
    howToFix: 'A power means multiply the base by ITSELF that many times: 3⁴ = 3·3·3·3 = 81, not 3·4 = 12.',
    examples: [
      { before: '3^4', after: '12' },
      { before: 'x^3+1', after: '3x+1' },
    ],
    rewrite(node) {
      if (node.kind !== 'pow' || !isInt(node.exp, 2)) return [];
      return [times(node.exp, node.base)];
    },
  },
  {
    id: 'negative-exponent-negative',
    title: 'Thinking a negative power makes the answer negative',
    topic: 'exponents',
    wrongLatex: 'x^{-n} = -x^n',
    correctLatex: 'x^{-n} = \\frac{1}{x^n}',
    whatHappened: 'The negative exponent was turned into a negative number.',
    whyItFeelsRight: 'A minus sign usually means "negative", so a minus sign in the exponent seems to make the result negative.',
    howToFix: 'A negative exponent means "one over": x⁻² = 1/x². Follow the pattern x², x¹, x⁰, x⁻¹ — each step divides by x.',
    examples: [
      { before: 'x^{-3}', after: '-x^3' },
      { before: '2^{-2}', after: '-4' },
    ],
    rewrite(node) {
      if (node.kind !== 'pow' || !isNegative(node.exp)) return [];
      return [negate(pow(node.base, withoutSign(node.exp)))];
    },
  },
  {
    id: 'square-of-negative',
    title: 'Mixing up (−a)² and −a²',
    topic: 'signs',
    wrongLatex: '(-a)^2 = -a^2',
    correctLatex: '(-a)^2 = a^2 \\quad\\text{but}\\quad -a^2 = -(a^2)',
    whatHappened: 'The minus sign and the power were applied in the wrong order.',
    whyItFeelsRight: 'Both are written with a minus and a small 2, and the brackets are easy to overlook.',
    howToFix: 'Ask what the power is attached to. In (−3)² the bracket is squared: (−3)(−3) = 9. In −3² only the 3 is squared: −(3·3) = −9.',
    examples: [
      { before: '(-3)^2', after: '-9' },
      { before: '(-x)^2', after: '-x^2' },
      { before: '-3^2', after: '9' },
    ],
    rewrite(node) {
      if (node.kind === 'pow' && isNegative(node.base) && isInt(node.exp) && node.exp.value % 2 === 0) {
        return [negate(pow(withoutSign(node.base), node.exp))];
      }
      if (node.kind === 'neg' && node.arg.kind === 'pow' && isInt(node.arg.exp) && node.arg.exp.value % 2 === 0) {
        return [pow(negate(node.arg.base), node.arg.exp)];
      }
      return [];
    },
  },
  {
    id: 'zero-power',
    title: 'Thinking anything to the power 0 is 0',
    topic: 'exponents',
    wrongLatex: 'x^0 = 0',
    correctLatex: 'x^0 = 1',
    whatHappened: 'A power of zero was treated as giving zero (or as leaving the base unchanged).',
    whyItFeelsRight: 'Multiplying by 0 gives 0, so "zero times" seems like it should give 0 too.',
    howToFix: 'Follow the pattern: 2³ = 8, 2² = 4, 2¹ = 2 — each step halves — so 2⁰ = 1.',
    examples: [
      { before: '5x^0', after: '0' },
      { before: '3+x^0', after: '3' },
    ],
    rewrite(node) {
      if (node.kind !== 'pow' || !isInt(node.exp) || node.exp.value !== 0) return [];
      return [num(0), node.base];
    },
  },
  {
    id: 'add-powers-in-sum',
    title: 'Adding powers when adding terms',
    topic: 'terms',
    wrongLatex: 'x^2+x^3 = x^5',
    correctLatex: 'x^2+x^3 \\text{ cannot be simplified}',
    whatHappened: 'Two different powers were added by adding their exponents.',
    whyItFeelsRight: 'Adding exponents is correct for x²·x³ — but this is a sum, not a product.',
    howToFix: 'x² and x³ are different kinds of term (like squares and cubes), so they cannot be combined by adding.',
    examples: [
      { before: 'x^2+x^3', after: 'x^5' },
      { before: '2x^2+3x^3', after: '5x^5' },
    ],
    rewrite(node) {
      if (node.kind !== 'add') return [];
      const out: Expr[] = [];
      for (const [i, j] of pairs(node.terms)) {
        const a = splitTerm(node.terms[i]!);
        const b = splitTerm(node.terms[j]!);
        if (a.part === null || b.part === null) continue;
        const pa = asPower(a.part);
        const pb = asPower(b.part);
        if (!equals(pa.base, pb.base) || equals(pa.exp, pb.exp)) continue;
        const p = pow(pa.base, plus(pa.exp, pb.exp));
        out.push(sumOf(mergePair(node.terms, i, j, buildTerm(a.coef + b.coef, p))));
        out.push(sumOf(mergePair(node.terms, i, j, buildTerm(a.coef * b.coef, p))));
      }
      return out;
    },
  },
  {
    id: 'adding-like-terms-squares',
    title: 'Thinking x + x makes x²',
    topic: 'terms',
    wrongLatex: 'x+x = x^2',
    correctLatex: 'x+x = 2x',
    whatHappened: 'Adding a term to itself was treated as multiplying it by itself.',
    whyItFeelsRight: 'Both involve "two x\'s", and x² is a familiar way to write something with two x\'s.',
    howToFix: 'x + x is two lots of x, which is 2x. Only x · x is x².',
    examples: [
      { before: 'x+x', after: 'x^2' },
      { before: '3x+2x', after: '5x^2' },
    ],
    rewrite(node) {
      if (node.kind !== 'add') return [];
      const out: Expr[] = [];
      for (const [i, j] of pairs(node.terms)) {
        const a = splitTerm(node.terms[i]!);
        const b = splitTerm(node.terms[j]!);
        if (a.part === null || b.part === null || !equals(a.part, b.part)) continue;
        const sq = pow(a.part, num(2));
        out.push(sumOf(mergePair(node.terms, i, j, buildTerm(a.coef + b.coef, sq))));
        out.push(sumOf(mergePair(node.terms, i, j, buildTerm(a.coef * b.coef, sq))));
      }
      return out;
    },
  },
  {
    id: 'multiplying-like-terms-doubles',
    title: 'Thinking x · x makes 2x',
    topic: 'terms',
    wrongLatex: 'x\\cdot x = 2x',
    correctLatex: 'x\\cdot x = x^2',
    whatHappened: 'Multiplying a term by itself was treated as adding it to itself.',
    whyItFeelsRight: 'Both involve "two x\'s", and 2x is a familiar way to write that.',
    howToFix: 'x · x means x multiplied by itself, which is x². Only x + x is 2x.',
    examples: [{ before: 'x\\cdot x', after: '2x' }],
    rewrite(node) {
      if (node.kind !== 'mul') return [];
      const out: Expr[] = [];
      for (const [i, j] of pairs(node.factors)) {
        const a = node.factors[i]!;
        if (a.kind === 'num' || !equals(a, node.factors[j]!)) continue;
        out.push(product(mergePair(node.factors, i, j, mul(num(2), a))));
      }
      return out;
    },
  },
  {
    id: 'divide-partially',
    title: 'Dividing only one term of the numerator',
    topic: 'fractions',
    wrongLatex: '\\frac{a+b}{c} = \\frac{a}{c}+b',
    correctLatex: '\\frac{a+b}{c} = \\frac{a}{c}+\\frac{b}{c}',
    whatHappened: 'Only one term on top was divided by the denominator (often by "cancelling" it with part of that term).',
    whyItFeelsRight: 'Simplifying one term — like cancelling the 2 in 2x — looks like simplifying the whole fraction.',
    howToFix: 'The fraction bar is a bracket around the whole top: (2x + 4)/2 = 2x/2 + 4/2 = x + 2.',
    examples: [
      { before: '\\frac{2x+4}{2}', after: 'x+4' },
      { before: '\\frac{2x+3}{x}', after: '2+3' },
      { before: '\\frac{6+3x}{3}', after: '6+x' },
    ],
    rewrite(node) {
      if (node.kind !== 'div' || node.num.kind !== 'add') return [];
      const { terms } = node.num;
      const den = node.den;
      return terms.map((t, i) => {
        // Show the divided term simplified where it reads naturally: 2x/2 -> x, 2x/x -> 2.
        const fs = factorsOf(t);
        const at = fs.findIndex((f) => equals(f, den));
        const divided = fs.length > 1 && at >= 0 ? product(fs.filter((_, k) => k !== at)) : div(t, den);
        return add(...terms.map((u, k) => (k === i ? divided : u)));
      });
    },
  },
  {
    id: 'cancel-across-addition',
    title: 'Cancelling a term that is being added',
    topic: 'fractions',
    wrongLatex: '\\frac{x+a}{x} = a',
    correctLatex: '\\frac{x+a}{x} = 1+\\frac{a}{x}',
    whatHappened: 'Something was cancelled from a fraction even though it was part of a sum, not a factor.',
    whyItFeelsRight: 'Seeing the same thing on top and bottom strongly suggests cancelling — it works for products, after all.',
    howToFix: 'You can only cancel FACTORS (things multiplied). Test with numbers: (2+3)/2 = 2.5, not 3.',
    examples: [
      { before: '\\frac{x+5}{x}', after: '5' },
      { before: '\\frac{x+y}{x+z}', after: '\\frac{y}{z}' },
      { before: '\\frac{x}{x+5}', after: '\\frac{1}{5}' },
    ],
    rewrite(node) {
      if (node.kind !== 'div') return [];
      const out: Expr[] = [];
      const { num: top, den: bottom } = node;
      if (top.kind === 'add') {
        top.terms.forEach((t, i) => {
          // (x+5)/x -> 5. (Cancelling part of ONE term, e.g. (2x+3)/x -> 2+3, is 'divide-partially'.)
          if (equals(t, bottom)) out.push(sumOf(top.terms.filter((_, k) => k !== i)));
        });
      }
      if (bottom.kind === 'add') {
        bottom.terms.forEach((t, i) => {
          if (equals(t, top)) out.push(div(num(1), sumOf(bottom.terms.filter((_, k) => k !== i)))); // x/(x+5) -> 1/5
        });
      }
      if (top.kind === 'add' && bottom.kind === 'add') {
        top.terms.forEach((t, i) => {
          const j = bottom.terms.findIndex((b) => equals(b, t));
          if (j < 0) return;
          out.push(div(sumOf(top.terms.filter((_, k) => k !== i)), sumOf(bottom.terms.filter((_, k) => k !== j))));
        });
      }
      return out;
    },
  },
  {
    id: 'split-fraction-denominator',
    title: 'Splitting a fraction over a sum in the denominator',
    topic: 'fractions',
    wrongLatex: '\\frac{1}{a+b} = \\frac{1}{a}+\\frac{1}{b}',
    correctLatex: '\\frac{1}{a+b} \\text{ cannot be split}',
    whatHappened: 'A fraction was split into separate fractions using the terms of its denominator.',
    whyItFeelsRight: 'You CAN split a sum on top — (a+b)/c = a/c + b/c — so splitting a sum on the bottom looks equally valid.',
    howToFix: 'Check with numbers: 1/(1+1) = 1/2, but 1/1 + 1/1 = 2. Only the numerator can be split.',
    examples: [{ before: '\\frac{1}{a+b}', after: '\\frac{1}{a}+\\frac{1}{b}' }],
    rewrite(node) {
      if (node.kind !== 'div' || node.den.kind !== 'add') return [];
      const top = node.num;
      return [add(...node.den.terms.map((t) => signOutside(t, (x) => div(top, x))))];
    },
  },
  // Most general rule last: when a more specific misconception explains a step equally well, it wins.
  {
    id: 'combine-unlike-terms',
    title: 'Combining terms that are not alike',
    topic: 'terms',
    wrongLatex: '3x+2 = 5x',
    correctLatex: '3x+2 \\text{ cannot be simplified}',
    whatHappened: 'Two terms of different kinds were added together as if they were the same kind.',
    whyItFeelsRight: 'It feels like an answer should be a single neat term, so leaving "3x + 2" looks unfinished.',
    howToFix: 'Only like terms combine: 3 apples + 2 apples = 5 apples, but 3 apples + 2 pears stays as it is.',
    examples: [
      { before: '3x+2', after: '5x' },
      { before: '2x+3y', after: '5xy' },
      { before: '4x+3-x', after: '6x' },
    ],
    rewrite(node) {
      if (node.kind !== 'add') return [];
      const out: Expr[] = [];
      for (const [i, j] of pairs(node.terms)) {
        const a = splitTerm(node.terms[i]!);
        const b = splitTerm(node.terms[j]!);
        if (a.part === null && b.part === null) continue; // two numbers: that's fine
        if (a.part !== null && b.part !== null && equals(a.part, b.part)) continue; // like terms: fine
        const part = a.part === null ? b.part : b.part === null ? a.part : mul(a.part, b.part);
        out.push(sumOf(mergePair(node.terms, i, j, buildTerm(a.coef + b.coef, part))));
      }
      return out;
    },
  },
];

function divide(a: Expr, b: Expr): Expr {
  if (a.kind === 'num' && b.kind === 'num' && b.value !== 0) return num(a.value / b.value);
  return div(a, b);
}

export const RULES_BY_ID: ReadonlyMap<string, MalRule> = new Map(MAL_RULES.map((r) => [r.id, r]));

/** Lower index = considered first when several rules explain a step equally well. */
export const RULE_ORDER: ReadonlyMap<string, number> = new Map(MAL_RULES.map((r, i) => [r.id, i]));
