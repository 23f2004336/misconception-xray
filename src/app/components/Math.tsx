import { convertLatexToMarkup } from 'mathlive';
import { useEffect, useMemo, useRef } from 'react';
import { joinExponentDigits } from '../lib/exponents';
import { MathfieldElement } from '../lib/mathlive';

/** Read-only maths, rendered with MathLive's static renderer. */
export function MathStatic({ latex, className = '' }: { latex: string; className?: string }) {
  // MathLive escapes text content when converting, so student input can't inject HTML.
  const html = useMemo(() => convertLatexToMarkup(latex), [latex]);
  // data-latex keeps the source maths available (used by the automated demo capture).
  return <span className={`math-static ${className}`} data-latex={latex} dangerouslySetInnerHTML={{ __html: html }} />;
}

interface MathFieldProps {
  value: string;
  onChange: (latex: string) => void;
  onEnter?: () => void;
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}

/**
 * An editable maths input (MathLive's <math-field>), wrapped for React.
 * The element is created once and kept in sync with `value`.
 */
export function MathField({ value, onChange, onEnter, label, placeholder, autoFocus, className = '' }: MathFieldProps) {
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<MathfieldElement | null>(null);
  const onChangeRef = useRef(onChange);
  const onEnterRef = useRef(onEnter);
  onChangeRef.current = onChange;
  onEnterRef.current = onEnter;

  useEffect(() => {
    const el = new MathfieldElement();
    el.setAttribute('aria-label', label);
    if (placeholder) el.setAttribute('placeholder', placeholder);
    el.mathVirtualKeyboardPolicy = 'auto';
    el.smartFence = true;
    el.value = value;
    el.addEventListener('input', () => {
      // Typing at the end of x^10 would otherwise give x^1 then 0 (see joinExponentDigits).
      const fixed = joinExponentDigits(el.value);
      if (fixed !== el.value && el.position === el.lastOffset) {
        el.value = fixed;
        el.position = el.lastOffset;
      }
      onChangeRef.current(el.value);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && onEnterRef.current) {
        e.preventDefault();
        onEnterRef.current();
      }
    });
    host.current!.append(el);
    field.current = el;
    if (autoFocus) setTimeout(() => el.focus(), 0);
    return () => {
      el.remove();
      field.current = null;
    };
    // Created once; later prop changes are synced below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = field.current;
    if (el && el.value !== value) el.value = value;
  }, [value]);

  useEffect(() => {
    field.current?.setAttribute('aria-label', label);
  }, [label]);

  return <div ref={host} className={className} />;
}

/** Focus the math field inside a container (used to move between step rows). */
export function focusMathFieldIn(container: Element | null): void {
  // Deferred: when called from a key handler, MathLive would otherwise keep focus on the current field.
  const el = container?.querySelector('math-field') as HTMLElement | null;
  if (el) setTimeout(() => el.focus(), 0);
}
