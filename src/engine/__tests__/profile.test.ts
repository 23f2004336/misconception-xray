import { describe, expect, it } from 'vitest';
import { analyzeWorking } from '../diagnose';
import { emptyProfile, evidenceFromDiagnosis, recordEvidence, ruleStatus, strength, summarise } from '../profile';

describe('profile', () => {
  it('starts untested and mildly optimistic', () => {
    expect(ruleStatus(undefined)).toBe('untested');
    expect(strength(undefined)).toBeCloseTo(1 / 3);
  });

  it('moves with evidence but never jumps to certainty from one answer', () => {
    const p = recordEvidence(emptyProfile(), [{ ruleId: 'power-of-sum', exhibited: true }], 1);
    expect(strength(p.rules['power-of-sum'])).toBeCloseTo(0.5);
    expect(ruleStatus(p.rules['power-of-sum'])).toBe('misconception');
  });

  it('shows improvement: a misconception becomes secure after repeated correct answers', () => {
    let p = recordEvidence(emptyProfile(), [{ ruleId: 'power-of-sum', exhibited: true }], 1);
    for (let t = 2; t <= 6; t++) p = recordEvidence(p, [{ ruleId: 'power-of-sum', exhibited: false }], t);
    expect(ruleStatus(p.rules['power-of-sum'])).toBe('secure');
    expect(p.rules['power-of-sum']!.events).toHaveLength(6);
  });

  it('is immutable', () => {
    const before = emptyProfile();
    recordEvidence(before, [{ ruleId: 'power-of-sum', exhibited: true }], 1);
    expect(before.rules).toEqual({});
  });

  it('ignores unknown rule ids', () => {
    expect(recordEvidence(emptyProfile(), [{ ruleId: 'nope', exhibited: true }], 1).rules).toEqual({});
  });

  it('takes evidence from an unambiguous Step X-Ray diagnosis only', () => {
    const clear = analyzeWorking(['(x+3)^2', 'x^2+9']).steps[1]!.diagnosis;
    expect(evidenceFromDiagnosis(clear)).toEqual([{ ruleId: 'power-of-sum', exhibited: true }]);
    const ambiguous = analyzeWorking(['2x^2+3x^3', '5x^5']).steps[1]!.diagnosis;
    expect(evidenceFromDiagnosis(ambiguous)).toEqual([]);
  });

  it('summarises by topic', () => {
    const p = recordEvidence(emptyProfile(), [
      { ruleId: 'power-of-sum', exhibited: true },
      { ruleId: 'foil-firsts-lasts', exhibited: false },
      { ruleId: 'foil-firsts-lasts', exhibited: false },
    ], 1);
    const brackets = summarise(p).find((t) => t.topic === 'brackets')!;
    expect(brackets.rules.find((r) => r.id === 'power-of-sum')!.status).toBe('misconception');
    expect(brackets.rules.find((r) => r.id === 'foil-firsts-lasts')!.status).toBe('secure');
    expect(brackets.mastery).toBeCloseTo(2 / 3); // 2 of 3 chances handled correctly
    // One correct answer in a topic reads as 100%, never "0% secure".
    const one = recordEvidence(emptyProfile(), [{ ruleId: 'zero-power', exhibited: false }], 1);
    expect(summarise(one).find((t) => t.topic === 'exponents')!.mastery).toBe(1);
    expect(summarise(p).find((t) => t.topic === 'roots')!.mastery).toBeNull();
  });
});
