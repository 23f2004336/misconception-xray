import { describe, expect, it } from 'vitest';
import { engineApi } from '../api';

/** Results cross between threads, so they must survive structuredClone (no functions). */
const cloneable = (x: unknown) => expect(() => structuredClone(x)).not.toThrow();

describe('engine API (runs in the Web Worker)', () => {
  it('analyze returns a diagnosis with a proof for every named mistake', () => {
    const r = engineApi.analyze(['(x+3)^2-(x-1)', 'x^2+9-x-1', 'x^2-x+8']);
    cloneable(r);
    expect(r.analysis.firstErrorIndex).toBe(1);
    const d = r.analysis.steps[1]!.diagnosis!;
    if (d.kind !== 'misconception') throw new Error('expected misconception');
    d.explanations[0]!.applications.forEach((_, ai) => {
      const p = r.proofs[`1:0:${ai}`]!;
      expect(p.counterexample).not.toBeNull();
      expect(p.variables).toEqual(['x']);
    });
    expect(r.proofs['1:step']!.counterexample).not.toBeNull();
  });

  it('analyze gives a whole-step proof even when no rule explains the mistake', () => {
    const r = engineApi.analyze(['x+5', 'x+7']);
    expect(r.analysis.steps[1]!.diagnosis).toEqual({ kind: 'unrecognised' });
    expect(r.proofs['1:step']!.counterexample!.original.value).not.toBe(r.proofs['1:step']!.counterexample!.mistaken.value);
  });

  it('detective round trip is cloneable and keeps the question on unreadable input', () => {
    const start = engineApi.detectiveFromSuspects(['add-powers-in-sum', 'combine-unlike-terms'], 1);
    cloneable(start);
    expect(start.question).not.toBeNull();
    const bad = engineApi.detectiveAnswer(start.state, start.question!, 'x+');
    expect(bad.outcome.kind).toBe('invalid');
    expect(bad.question).toEqual(start.question);
    const good = engineApi.detectiveAnswer(start.state, start.question!, start.question!.answerLatex);
    cloneable(good);
    expect(good.outcome.kind).toBe('correct');
  });

  it('proveRule returns a cloneable proof', () => {
    const p = engineApi.proveRule('power-of-sum');
    cloneable(p);
    expect(p!.counterexample.original.value).not.toBe(p!.counterexample.mistaken.value);
  });
});
