import { describe, expect, it } from 'vitest';
import { frequentMisconceptions, overview, progressSeries, ruleTrend, strengths } from '../insights';
import { emptyProfile, recordEvidence, type Profile } from '../profile';

/** Build a profile from a timeline of (rule, exhibited) events. */
function profileFrom(events: [string, boolean][]): Profile {
  return events.reduce((p, [ruleId, exhibited], i) => recordEvidence(p, [{ ruleId, exhibited }], i + 1), emptyProfile());
}

describe('ruleTrend', () => {
  it('new → needs-practice → improving', () => {
    expect(ruleTrend(undefined)).toBe('new');
    const p1 = profileFrom([['power-of-sum', true]]);
    expect(ruleTrend(p1.rules['power-of-sum'])).toBe('needs-practice');
    const p2 = profileFrom([['power-of-sum', true], ['power-of-sum', false], ['power-of-sum', false]]);
    expect(ruleTrend(p2.rules['power-of-sum'])).toBe('improving');
  });

  it('is steady for a concept that was never a problem', () => {
    const p = profileFrom([['zero-power', false], ['zero-power', false]]);
    expect(ruleTrend(p.rules['zero-power'])).toBe('steady');
  });
});

describe('map lists', () => {
  const p = profileFrom([
    ['power-of-sum', true],
    ['power-of-sum', true],
    ['negate-first-term-only', true],
    ['negate-first-term-only', false],
    ['zero-power', false],
    ['zero-power', false],
  ]);

  it('frequent misconceptions are sorted strongest first and exclude secure ones', () => {
    expect(frequentMisconceptions(p).map((r) => r.id)).toEqual(['power-of-sum', 'negate-first-term-only']);
  });

  it('strengths are the secure concepts', () => {
    expect(strengths(p).map((r) => r.id)).toEqual(['zero-power']);
  });

  it('overview counts opportunities, misconceptions and concepts overcome', () => {
    expect(overview(p)).toEqual({ opportunities: 6, misconceptionsSeen: 2, secure: 1, overcome: 0 });
    const learned = profileFrom([['power-of-sum', true], ...Array.from({ length: 4 }, () => ['power-of-sum', false] as [string, boolean])]);
    expect(overview(learned).overcome).toBe(1);
  });
});

describe('progressSeries', () => {
  it('rises as the student stops making a misconception', () => {
    const p = profileFrom([
      ['power-of-sum', true],
      ['power-of-sum', true],
      ['power-of-sum', false],
      ['power-of-sum', false],
      ['power-of-sum', false],
      ['power-of-sum', false],
    ]);
    const series = progressSeries(p, 4);
    expect(series.map((s) => s.accuracy)).toEqual([0, 0, 1 / 3, 0.5, 0.75, 1]);
    expect(series.map((s) => s.index)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('is empty for a new student', () => {
    expect(progressSeries(emptyProfile())).toEqual([]);
  });
});
