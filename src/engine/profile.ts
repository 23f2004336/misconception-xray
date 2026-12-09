/**
 * The student's misconception profile: evidence collected over time.
 *
 * For each misconception we count two things:
 *   exhibited — times an answer showed the misconception
 *   avoided   — times the student had the chance to make it, and didn't
 *
 * Strength estimate (beginner-friendly version of a Beta distribution):
 *   strength = (exhibited + 1) / (exhibited + avoided + 3)
 * The "+1" and "+3" mean we start mildly optimistic (≈ 0.33 with no
 * evidence) and move with the evidence, never jumping to 0 or 1 from a
 * single answer. Pure functions only: storage is handled elsewhere.
 */
import type { StepDiagnosis } from './diagnose';
import type { Evidence } from './detective';
import { MAL_RULES, RULES_BY_ID, TOPICS, type Topic } from './malrules';

export interface RuleStats {
  exhibited: number;
  avoided: number;
  /** Timestamps (ms) of exhibited / avoided events, newest last — for progress over time. */
  events: { at: number; exhibited: boolean }[];
}

export interface Profile {
  version: 1;
  rules: Record<string, RuleStats>;
}

export type RuleStatus = 'untested' | 'misconception' | 'developing' | 'secure';

export function emptyProfile(): Profile {
  return { version: 1, rules: {} };
}

/** Add evidence (immutably). */
export function recordEvidence(profile: Profile, evidence: Evidence[], at: number): Profile {
  const rules = { ...profile.rules };
  for (const { ruleId, exhibited } of evidence) {
    if (!RULES_BY_ID.has(ruleId)) continue;
    const prev = rules[ruleId] ?? { exhibited: 0, avoided: 0, events: [] };
    rules[ruleId] = {
      exhibited: prev.exhibited + (exhibited ? 1 : 0),
      avoided: prev.avoided + (exhibited ? 0 : 1),
      events: [...prev.events, { at, exhibited }],
    };
  }
  return { ...profile, rules };
}

/**
 * Evidence from a Step X-Ray diagnosis. Only an UNAMBIGUOUS explanation counts:
 * if two misconceptions explain the step equally, we don't guess — that's a
 * job for Diagnostic Detective.
 */
export function evidenceFromDiagnosis(d: StepDiagnosis | undefined): Evidence[] {
  if (!d || d.kind !== 'misconception' || d.explanations.length !== 1) return [];
  return d.explanations[0]!.applications.map((a) => ({ ruleId: a.ruleId, exhibited: true }));
}

export function strength(s: RuleStats | undefined): number {
  const e = s?.exhibited ?? 0;
  const a = s?.avoided ?? 0;
  return (e + 1) / (e + a + 3);
}

export function ruleStatus(s: RuleStats | undefined): RuleStatus {
  if (!s || s.exhibited + s.avoided === 0) return 'untested';
  const p = strength(s);
  if (s.exhibited > 0 && p >= 0.5) return 'misconception';
  if (s.exhibited === 0 && s.avoided >= 2) return 'secure';
  if (p <= 0.25 && s.avoided >= 3) return 'secure';
  return 'developing';
}

export interface TopicSummary {
  topic: Topic;
  label: string;
  rules: { id: string; title: string; status: RuleStatus; strength: number; stats?: RuleStats }[];
  /**
   * 0–1: share of chances in this topic handled correctly (avoided / all), or
   * null if untested. Honest from the first answer: one correct answer is 100%,
   * not "0% secure".
   */
  mastery: number | null;
}

export function summarise(profile: Profile): TopicSummary[] {
  return (Object.keys(TOPICS) as Topic[]).map((topic) => {
    const rules = MAL_RULES.filter((r) => r.topic === topic).map((r) => {
      const stats = profile.rules[r.id];
      return { id: r.id, title: r.title, status: ruleStatus(stats), strength: strength(stats), ...(stats ? { stats } : {}) };
    });
    const avoided = rules.reduce((s, r) => s + (r.stats?.avoided ?? 0), 0);
    const exhibited = rules.reduce((s, r) => s + (r.stats?.exhibited ?? 0), 0);
    const mastery = avoided + exhibited === 0 ? null : avoided / (avoided + exhibited);
    return { topic, label: TOPICS[topic].label, rules, mastery };
  });
}
