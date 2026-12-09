/**
 * The Personal Misconception Map, as data: what to show the student about
 * their own thinking. (Rendering lives in the UI; this stays pure and tested.)
 */
import { MAL_RULES, RULES_BY_ID, type Topic } from './malrules';
import { ruleStatus, strength, type Profile, type RuleStats, type RuleStatus } from './profile';

export type Trend = 'new' | 'needs-practice' | 'improving' | 'steady';

export interface RuleInsight {
  id: string;
  title: string;
  topic: Topic;
  status: RuleStatus;
  strength: number;
  exhibited: number;
  avoided: number;
  trend: Trend;
}

export interface Overview {
  /** Every recorded chance to make a misconception (answers and checked steps). */
  opportunities: number;
  /** Misconceptions seen at least once. */
  misconceptionsSeen: number;
  /** Misconceptions currently marked secure. */
  secure: number;
  /** Misconceptions once shown and now secure: real learning. */
  overcome: number;
}

/**
 * - new:            no evidence yet
 * - needs-practice: the most recent answer showed the misconception
 * - improving:      shown before, but the last two chances were handled correctly
 * - steady:         anything else
 */
export function ruleTrend(stats: RuleStats | undefined): Trend {
  const events = stats?.events ?? [];
  if (events.length === 0) return 'new';
  if (events[events.length - 1]!.exhibited) return 'needs-practice';
  const lastTwo = events.slice(-2);
  if (stats!.exhibited > 0 && lastTwo.length === 2 && lastTwo.every((e) => !e.exhibited)) return 'improving';
  return 'steady';
}

function insight(profile: Profile, id: string): RuleInsight {
  const rule = RULES_BY_ID.get(id)!;
  const stats = profile.rules[id];
  return {
    id,
    title: rule.title,
    topic: rule.topic,
    status: ruleStatus(stats),
    strength: strength(stats),
    exhibited: stats?.exhibited ?? 0,
    avoided: stats?.avoided ?? 0,
    trend: ruleTrend(stats),
  };
}

export function allInsights(profile: Profile): RuleInsight[] {
  return MAL_RULES.map((r) => insight(profile, r.id));
}

/** Misconceptions to work on, strongest first. */
export function frequentMisconceptions(profile: Profile, limit = 5): RuleInsight[] {
  return allInsights(profile)
    .filter((r) => r.exhibited > 0 && r.status !== 'secure')
    .sort((a, b) => b.strength - a.strength || b.exhibited - a.exhibited)
    .slice(0, limit);
}

/** Concepts the student handles correctly. */
export function strengths(profile: Profile): RuleInsight[] {
  return allInsights(profile)
    .filter((r) => r.status === 'secure')
    .sort((a, b) => b.avoided - a.avoided);
}

export function overview(profile: Profile): Overview {
  const all = allInsights(profile);
  return {
    opportunities: all.reduce((s, r) => s + r.exhibited + r.avoided, 0),
    misconceptionsSeen: all.filter((r) => r.exhibited > 0).length,
    secure: all.filter((r) => r.status === 'secure').length,
    overcome: all.filter((r) => r.exhibited > 0 && r.status === 'secure').length,
  };
}

export interface ProgressPoint {
  /** 1-based position in the student's history. */
  index: number;
  at: number;
  /** Share of the last `window` chances handled correctly (0–1). */
  accuracy: number;
}

/**
 * Learning progress over time: a rolling share of "chances to make a
 * misconception" that were handled correctly.
 */
export function progressSeries(profile: Profile, window = 8): ProgressPoint[] {
  const events = Object.values(profile.rules)
    .flatMap((s) => s.events)
    .sort((a, b) => a.at - b.at);
  return events.map((_, i) => {
    const recent = events.slice(Math.max(0, i + 1 - window), i + 1);
    return { index: i + 1, at: events[i]!.at, accuracy: recent.filter((e) => !e.exhibited).length / recent.length };
  });
}
