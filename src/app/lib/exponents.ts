/**
 * MathLive's "smart superscript" jumps out of an exponent after one digit, so
 * typing x^10 produces x^1 followed by 0 (which means x·0). Students mean x^10.
 * A single-digit power followed straight away by another digit is never how
 * anyone writes a product, so we join the digits into one exponent.
 */
export function joinExponentDigits(latex: string): string {
  return latex.replace(/\^(\d)(\d+)/g, '^{$1$2}');
}
