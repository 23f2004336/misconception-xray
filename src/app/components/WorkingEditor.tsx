/**
 * The student's working: the problem, then one line per step.
 * Enter moves to the next line (or adds one).
 */
import type { StepStatus } from '../../engine/diagnose';
import { IconPlus, IconTrash } from './Icons';
import { focusMathFieldIn, MathField } from './Math';
import { StatusBadge } from './StatusBadge';

export interface Row {
  id: number;
  latex: string;
}

interface Props {
  rows: Row[];
  /** Status of each row after a scan (by row id). */
  statuses: Map<number, StepStatus>;
  focusId: number | null;
  onChange: (rows: Row[]) => void;
  onAddRow: (afterId: number) => void;
  onSubmit: () => void;
}

export function WorkingEditor({ rows, statuses, focusId, onChange, onAddRow, onSubmit }: Props) {
  const update = (id: number, latex: string) => onChange(rows.map((r) => (r.id === id ? { ...r, latex } : r)));
  const remove = (id: number) => onChange(rows.filter((r) => r.id !== id));

  const handleEnter = (index: number) => {
    const next = rows[index + 1];
    if (next) focusMathFieldIn(document.querySelector(`[data-row="${next.id}"]`));
    else if (rows[index]!.latex.trim() !== '') onAddRow(rows[index]!.id);
    else onSubmit();
  };

  return (
    <ol className="divide-y divide-line">
      {rows.map((row, i) => {
        const status = statuses.get(row.id);
        return (
          <li
            key={row.id}
            data-row={row.id}
            className={`group relative grid grid-cols-[1fr_auto] items-center gap-x-2 px-3 transition-colors sm:grid-cols-[6rem_1fr_auto] sm:px-5 ${
              status === 'error' ? 'bg-bad-soft/70' : ''
            }`}
          >
            {status === 'error' && <span className="absolute inset-y-0 left-0 w-1 bg-bad" aria-hidden />}
            <span className="col-span-2 pt-2.5 text-xs font-semibold uppercase tracking-wide text-muted sm:col-span-1 sm:pt-0">
              {i === 0 ? 'Problem' : `Step ${i}`}
            </span>
            <MathField
              value={row.latex}
              onChange={(latex) => update(row.id, latex)}
              onEnter={() => handleEnter(i)}
              label={i === 0 ? 'Problem' : `Step ${i}`}
              placeholder={i === 0 ? '\\text{Type the problem, e.g. } (x+3)^2' : '\\text{Next line of your working}'}
              autoFocus={row.id === focusId}
              className="min-w-0 py-1.5"
            />
            <div className="flex items-center gap-1">
              {status && status !== 'problem' && <StatusBadge status={status} compact />}
              {i > 1 && (
                <button
                  type="button"
                  onClick={() => remove(row.id)}
                  aria-label={`Remove step ${i}`}
                  className="rounded-lg p-1.5 text-muted opacity-60 transition hover:bg-paper hover:text-bad hover:opacity-100 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <IconTrash size={17} />
                </button>
              )}
            </div>
          </li>
        );
      })}
      <li className="px-3 py-2 sm:px-5">
        <button
          type="button"
          onClick={() => onAddRow(rows[rows.length - 1]!.id)}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent-soft"
        >
          <IconPlus size={16} /> Add a step
        </button>
      </li>
    </ol>
  );
}
