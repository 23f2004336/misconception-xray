/**
 * Evaluate an expression with numbers substituted for its variables.
 *
 * Returns NaN when the expression is undefined at that point (division by
 * zero, square root of a negative, missing variable). Callers treat NaN as
 * "skip this point", never as evidence that a student is wrong.
 */
import type { Expr } from './ast';

export type Assignment = Readonly<Record<string, number>>;

export function evaluate(e: Expr, env: Assignment): number {
  switch (e.kind) {
    case 'num':
      return e.value;
    case 'var': {
      const x = env[e.name];
      return x === undefined ? NaN : x;
    }
    case 'const':
      return e.name === 'pi' ? Math.PI : Math.E;
    case 'add': {
      let s = 0;
      for (const t of e.terms) s += evaluate(t, env);
      return s;
    }
    case 'mul': {
      let p = 1;
      for (const f of e.factors) p *= evaluate(f, env);
      return p;
    }
    case 'neg':
      return -evaluate(e.arg, env);
    case 'div': {
      const d = evaluate(e.den, env);
      return d === 0 ? NaN : evaluate(e.num, env) / d;
    }
    case 'pow':
      return power(evaluate(e.base, env), evaluate(e.exp, env));
    case 'sqrt': {
      const x = evaluate(e.arg, env);
      return x < 0 ? NaN : Math.sqrt(x);
    }
    case 'root':
      return nthRoot(evaluate(e.arg, env), evaluate(e.index, env));
    case 'abs':
      return Math.abs(evaluate(e.arg, env));
  }
}

function power(base: number, exp: number): number {
  if (base === 0 && exp < 0) return NaN; // 1/0
  if (base === 0 && exp === 0) return NaN; // 0^0 is ambiguous in school maths: skip the point
  return Math.pow(base, exp); // negative base with fractional exponent -> NaN (skipped)
}

function nthRoot(x: number, n: number): number {
  if (!Number.isInteger(n) || n <= 0) return NaN;
  if (x >= 0) return Math.pow(x, 1 / n);
  // Odd roots of negatives are real: cube root of -8 is -2.
  return n % 2 === 1 ? -Math.pow(-x, 1 / n) : NaN;
}
