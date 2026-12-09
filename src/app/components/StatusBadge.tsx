/** Step status as icon + words (never colour alone). */
import type { StepStatus } from '../../engine/diagnose';
import { IconAlert, IconApprox, IconCheck, IconQuestion, IconX } from './Icons';

const STATUS: Record<Exclude<StepStatus, 'problem'>, { label: string; icon: typeof IconCheck; cls: string }> = {
  valid: { label: 'Correct', icon: IconCheck, cls: 'bg-good-soft text-good' },
  approximate: { label: 'Rounded', icon: IconApprox, cls: 'bg-good-soft text-good' },
  error: { label: 'Breaks here', icon: IconX, cls: 'bg-bad-soft text-bad-strong ring-1 ring-bad/25' },
  unverifiable: { label: "Can't check", icon: IconQuestion, cls: 'bg-paper text-muted' },
  'invalid-input': { label: "Can't read", icon: IconAlert, cls: 'bg-warn-soft text-warn' },
};

export function StatusBadge({ status, compact = false }: { status: Exclude<StepStatus, 'problem'>; compact?: boolean }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${s.cls}`}>
      <s.icon size={14} />
      <span className={compact ? 'hidden sm:inline' : ''}>{s.label}</span>
      {compact && <span className="sr-only sm:hidden">{s.label}</span>}
    </span>
  );
}
