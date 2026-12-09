/**
 * LaTeX (from MathLive) -> our Expr tree.
 *
 * We use the CortexJS Compute Engine ONLY as a LaTeX reader. It is made by
 * the same team as MathLive, so it understands exactly the LaTeX MathLive
 * produces. We deliberately turn OFF most of its automatic simplification:
 * fully "canonical" parsing rewrites (x^2)^3 into x^6, which would erase the
 * very step a student wrote and make misconception detection impossible.
 */
import { ComputeEngine } from '@cortex-js/compute-engine';
import { add, div, mul, neg, num, pow, sqrt, v, type Expr } from './ast';

export type ParseErrorCode =
  | 'empty' // nothing typed
  | 'incomplete' // an empty box / placeholder is left in the input
  | 'invalid' // malformed maths, e.g. "x+"
  | 'equation' // contains =, <, > ... (not supported in this milestone)
  | 'unsupported'; // valid maths we don't handle yet (sin, complex numbers ...)

export type ParseResult =
  | { ok: true; expr: Expr; latex: string }
  | { ok: false; code: ParseErrorCode; message: string; latex: string };

let engine: ComputeEngine | null = null;
function getEngine(): ComputeEngine {
  // Creating the engine is relatively expensive; share one instance.
  engine ??= new ComputeEngine();
  return engine;
}

/**
 * Keep the student's structure, but:
 *  - InvisibleOperator: "2x" becomes an explicit multiplication
 *  - Flatten: drop parentheses that don't change meaning
 */
const PARSE_FORMS = ['InvisibleOperator', 'Flatten'] as const;

class ConvertError extends Error {
  constructor(
    public code: ParseErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Fix LaTeX quirks that would otherwise be silently misread. */
export function preprocessLatex(latex: string): string {
  const cleaned = latex
    .trim()
    // Decimal comma (used by much of the world): MathLive writes 1,5 as 1{,}5,
    // which the parser would otherwise read as 15.
    .replace(/(\d)\{,\}(\d)/g, '$1.$2');
  return explicitLetterTimesBracket(cleaned);
}

/**
 * The parser reads some "letter(...)" as a FUNCTION call: a(b+c) means "the
 * function a applied to b+c", while x(x+1) is read as multiplication. We
 * never support function notation, so for us a plain letter followed by a
 * bracket always means multiplication: a(b+c) -> a\cdot(b+c).
 * LaTeX commands (\sin, \left, \sqrt, ...) are skipped so they stay intact.
 */
function explicitLetterTimesBracket(latex: string): string {
  let out = '';
  let i = 0;
  while (i < latex.length) {
    const ch = latex[i]!;
    if (ch === '\\') {
      // Copy a whole command name (\left, \frac, ...) unchanged.
      let j = i + 1;
      while (j < latex.length && /[A-Za-z]/.test(latex[j]!)) j++;
      if (j === i + 1) j++; // escaped symbol such as \, or \{
      out += latex.slice(i, j);
      i = j;
      continue;
    }
    out += ch;
    i++;
    if (/[A-Za-z]/.test(ch)) {
      const rest = latex.slice(i);
      const m = /^\s*(\(|\\left\()/.exec(rest);
      if (m) out += '\\cdot ';
    }
  }
  return out;
}

export function parseLatex(rawLatex: string): ParseResult {
  const latex = preprocessLatex(rawLatex);
  const fail = (code: ParseErrorCode, message: string): ParseResult => ({ ok: false, code, message, latex });

  if (latex === '') return fail('empty', 'Nothing has been entered yet.');
  // An unfilled MathLive box silently disappears when parsed ("\placeholder{}+2" -> 2).
  if (latex.includes('\\placeholder')) return fail('incomplete', 'There is an empty box in your expression.');

  let json: unknown;
  try {
    const boxed = getEngine().parse(latex, { form: [...PARSE_FORMS] });
    json = boxed.json;
  } catch {
    return fail('invalid', 'This expression could not be read.');
  }

  try {
    return { ok: true, expr: convert(json), latex };
  } catch (err) {
    if (err instanceof ConvertError) return fail(err.code, err.message);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// MathJSON -> Expr
// ---------------------------------------------------------------------------

const VARIABLE_NAME = /^[A-Za-z](_[A-Za-z0-9]+)?$/;
const GREEK = new Set(['alpha', 'beta', 'gamma', 'theta', 'lambda', 'mu', 'phi', 'omega']);
const RELATIONS = new Set(['Equal', 'NotEqual', 'Less', 'LessEqual', 'Greater', 'GreaterEqual']);

function containsError(json: unknown): boolean {
  if (Array.isArray(json)) return json[0] === 'Error' || json.some(containsError);
  return false;
}

function convert(json: unknown): Expr {
  if (containsError(json)) throw new ConvertError('invalid', 'This expression is not complete or not well-formed.');
  return conv(json);
}

function conv(json: unknown): Expr {
  if (typeof json === 'number') {
    if (!Number.isFinite(json)) throw new ConvertError('unsupported', 'Infinite values are not supported.');
    return num(json);
  }

  if (typeof json === 'string') return convSymbol(json);

  if (json !== null && typeof json === 'object' && !Array.isArray(json)) {
    // Large or exact numbers can arrive as { num: "..." }.
    const n = (json as { num?: unknown }).num;
    if (typeof n === 'string' && Number.isFinite(Number(n))) return num(Number(n));
    throw new ConvertError('unsupported', 'This value is not supported.');
  }

  if (!Array.isArray(json) || typeof json[0] !== 'string') {
    throw new ConvertError('invalid', 'This expression could not be read.');
  }

  const [head, ...args] = json as [string, ...unknown[]];
  const arg = (i: number): Expr => {
    if (i >= args.length) throw new ConvertError('invalid', 'Something is missing in this expression.');
    return conv(args[i]);
  };

  if (RELATIONS.has(head)) {
    throw new ConvertError('equation', 'Equations and inequalities are not supported yet — enter an expression.');
  }

  switch (head) {
    case 'Delimiter':
      return arg(0);
    case 'Add':
      return add(...args.map(conv));
    case 'Subtract': {
      if (args.length === 1) return negate(arg(0));
      const [first, ...rest] = args.map(conv);
      return add(first!, ...rest.map(negate));
    }
    case 'Negate':
      return negate(arg(0));
    case 'Multiply':
      return mul(...args.map(conv));
    case 'Divide':
    case 'Rational':
      return div(arg(0), arg(1));
    case 'Power':
      return pow(arg(0), arg(1));
    case 'Square':
      return pow(arg(0), num(2));
    case 'Sqrt':
      return sqrt(arg(0));
    case 'Root':
      return { kind: 'root', arg: arg(0), index: arg(1) };
    case 'Abs':
      return { kind: 'abs', arg: arg(0) };
    case 'Exp':
      return pow({ kind: 'const', name: 'e' }, arg(0));
    case 'Complex':
      throw new ConvertError('unsupported', 'Complex numbers are not supported. Avoid using "i" as a variable.');
    case 'Sequence':
      throw new ConvertError('invalid', 'This looks like more than one expression.');
    default:
      throw new ConvertError('unsupported', `"${head}" is not supported yet.`);
  }
}

/** -5 becomes the number -5; anything else becomes neg(...). */
function negate(e: Expr): Expr {
  return e.kind === 'num' ? num(-e.value) : neg(e);
}

function convSymbol(name: string): Expr {
  switch (name) {
    case 'Pi':
      return { kind: 'const', name: 'pi' };
    case 'ExponentialE':
      return { kind: 'const', name: 'e' };
    case 'Nothing':
      throw new ConvertError('empty', 'Nothing has been entered yet.');
    case 'ImaginaryUnit':
      throw new ConvertError('unsupported', 'Complex numbers are not supported. Avoid using "i" as a variable.');
    case 'PositiveInfinity':
    case 'NegativeInfinity':
    case 'ComplexInfinity':
      throw new ConvertError('unsupported', 'Infinity is not supported.');
  }
  if (VARIABLE_NAME.test(name) || GREEK.has(name)) return v(name);
  throw new ConvertError('unsupported', `The symbol "${name}" is not supported.`);
}
