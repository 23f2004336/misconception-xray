/**
 * One named misconception: what happened, why it feels right, how to fix it,
 * and a numeric proof. Used by Step X-Ray (with the student's own step) and
 * by the Detective's verdict (with the rule on its own).
 */
import type { ReactNode } from 'react';
import type { Expr } from '../../engine/ast';
import { RULES_BY_ID, TOPICS } from '../../engine/malrules';
import type { Proof } from '../../worker/api';
import { IconArrowRight, IconBulb, IconSearch, IconWrench } from './Icons';
import { MathStatic } from './Math';
import { ProveIt } from './ProveIt';

interface Props {
  ruleId: string;
  /** Badge text, e.g. "Misconception found". */
  badge?: string;
  /** e.g. "Mistake 1 of 2" when a step contains more than one. */
  counter?: string;
  /** The part of the student's step that went wrong. */
  inStep?: { beforeLatex: string; afterLatex: string };
  prove?: { original: Expr; mistaken: Expr; proof: Proof; originalLabel: string; mistakenLabel: string };
  /** Extra controls shown at the bottom (e.g. "Test yourself"). */
  footer?: ReactNode;
}

export function MisconceptionCard({ ruleId, badge = 'Misconception found', counter, inStep, prove, footer }: Props) {
  const rule = RULES_BY_ID.get(ruleId);
  if (!rule) return null;

  return (
    <article className="animate-fade-up overflow-hidden rounded-3xl border border-line bg-card shadow-lift">
      <header className="border-b border-line px-5 pb-5 pt-5 sm:px-7">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium">
          <span className="rounded-full bg-bad-soft px-2.5 py-1 text-bad-strong">{badge}</span>
          <span className="rounded-full bg-paper px-2.5 py-1 text-ink-soft">{TOPICS[rule.topic].label}</span>
          {counter && <span className="text-muted">{counter}</span>}
        </div>
        <h3 className="text-2xl font-semibold leading-tight sm:text-[1.75rem]">{rule.title}</h3>

        {inStep && (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-paper px-4 py-3">
            <span className="text-xs font-medium uppercase tracking-wide text-muted">In your step</span>
            <MathStatic latex={inStep.beforeLatex} className="text-ink" />
            <IconArrowRight size={18} className="text-muted" />
            <MathStatic latex={inStep.afterLatex} className="text-bad" />
          </div>
        )}
      </header>

      <div className="grid gap-px bg-line sm:grid-cols-3">
        <Section icon={IconSearch} title="What happened">
          {rule.whatHappened}
        </Section>
        <Section icon={IconBulb} title="Why it feels right">
          {rule.whyItFeelsRight}
        </Section>
        <Section icon={IconWrench} title="How to fix it">
          {rule.howToFix}
        </Section>
      </div>

      <div className="grid gap-3 border-t border-line px-5 py-4 sm:grid-cols-2 sm:px-7">
        <RuleLine tone="bad" label="The hidden rule (false)" latex={rule.wrongLatex.replace('=', '\\ne')} />
        <RuleLine tone="good" label="What is actually true" latex={rule.correctLatex} />
      </div>

      {prove && (
        <div className="border-t border-line px-5 py-5 sm:px-7">
          <ProveIt {...prove} />
        </div>
      )}

      {footer && <div className="flex flex-wrap items-center gap-3 border-t border-line bg-paper/50 px-5 py-4 sm:px-7">{footer}</div>}
    </article>
  );
}

function Section({ icon: Icon, title, children }: { icon: typeof IconSearch; title: string; children: ReactNode }) {
  return (
    <section className="bg-card px-5 py-4 sm:px-6">
      <h4 className="mb-1.5 flex items-center gap-2 font-sans text-sm font-semibold text-ink">
        <Icon size={17} className="text-accent" />
        {title}
      </h4>
      <p className="text-[0.95rem] leading-relaxed text-ink-soft">{children}</p>
    </section>
  );
}

function RuleLine({ tone, label, latex }: { tone: 'bad' | 'good'; label: string; latex: string }) {
  const bad = tone === 'bad';
  return (
    <div className={`rounded-xl px-3 py-2.5 ${bad ? 'bg-bad-soft' : 'bg-good-soft'}`}>
      <div className={`text-xs font-medium ${bad ? 'text-bad-strong' : 'text-good'}`}>{label}</div>
      <div className="mt-1 overflow-x-auto">
        <MathStatic latex={latex} />
      </div>
    </div>
  );
}
