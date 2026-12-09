/**
 * Expr -> LaTeX, for displaying expressions (and rewritten parts of them)
 * back to the student with MathLive's static renderer.
 */
import type { Expr } from './ast';

const GREEK = new Set(['alpha', 'beta', 'gamma', 'theta', 'lambda', 'mu', 'phi', 'omega']);

// Binding strength: higher binds tighter.
function prec(e: Expr): number {
  switch (e.kind) {
    case 'add':
      return 1;
    case 'neg':
      return 2;
    case 'mul':
      return 3;
    case 'num':
      return e.value < 0 ? 2 : 9;
    default:
      return 9; // atoms, fractions, roots, powers render as single visual units
  }
}

function paren(s: string): string {
  return `\\left(${s}\\right)`;
}

function wrapIf(e: Expr, minPrec: number): string {
  const s = toLatex(e);
  return prec(e) < minPrec ? paren(s) : s;
}

function formatNumber(n: number): string {
  if (Number.isInteger(n)) return String(n);
  // Avoid long floating tails like 0.30000000000000004.
  return String(Number(n.toPrecision(12)));
}

export function toLatex(e: Expr): string {
  switch (e.kind) {
    case 'num':
      return formatNumber(e.value);
    case 'var':
      return GREEK.has(e.name) ? `\\${e.name}` : e.name;
    case 'const':
      return e.name === 'pi' ? '\\pi' : 'e';
    case 'add':
      return e.terms
        .map((t, i) => {
          if (i === 0) return wrapIf(t, 2);
          if (t.kind === 'neg') return `-${wrapIf(t.arg, 2)}`;
          if (t.kind === 'num' && t.value < 0) return `-${formatNumber(-t.value)}`;
          return `+${wrapIf(t, 2)}`;
        })
        .join('');
    case 'mul': {
      let out = '';
      e.factors.forEach((f, i) => {
        const s = i === 0 && f.kind === 'num' ? formatNumber(f.value) : wrapIf(f, 4);
        if (i === 0) {
          out = s;
          return;
        }
        const prev = e.factors[i - 1]!;
        // Juxtapose where it reads naturally (2x, 3(x+1), (x+1)(x-1)); otherwise use a dot.
        // Never put a digit straight after another factor: 3 times 4^2 must not read as "34^2".
        const startsWithDigit = /^[0-9.]/.test(s);
        const juxtapose =
          !startsWithDigit && f.kind !== 'div' && prev.kind !== 'div' && (prev.kind === 'num' || s.startsWith('\\left('));
        out += juxtapose ? s : `\\cdot ${s}`;
      });
      return out;
    }
    case 'neg':
      return `-${wrapIf(e.arg, 3)}`;
    case 'div':
      return `\\frac{${toLatex(e.num)}}{${toLatex(e.den)}}`;
    case 'pow': {
      const b = e.base;
      const atomic = b.kind === 'var' || b.kind === 'const' || (b.kind === 'num' && b.value >= 0);
      const base = atomic ? toLatex(b) : paren(toLatex(b));
      return `${base}^{${toLatex(e.exp)}}`;
    }
    case 'sqrt':
      return `\\sqrt{${toLatex(e.arg)}}`;
    case 'root':
      return `\\sqrt[${toLatex(e.index)}]{${toLatex(e.arg)}}`;
    case 'abs':
      return `\\left|${toLatex(e.arg)}\\right|`;
  }
}
