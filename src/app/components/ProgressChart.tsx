/**
 * Learning progress: rolling share of "chances to make a misconception" that
 * were handled correctly. One series, so no legend: the heading names it.
 * Hover (or arrow keys) shows a crosshair and readout; a table view is one click away.
 */
import { useId, useMemo, useRef, useState } from 'react';
import type { ProgressPoint } from '../../engine/insights';

const W = 640;
const H = 200;
const PAD = { top: 16, right: 48, bottom: 28, left: 40 };
const IW = W - PAD.left - PAD.right;
const IH = H - PAD.top - PAD.bottom;

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function ProgressChart({ points, window }: { points: ProgressPoint[]; window: number }) {
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const titleId = useId();

  const geo = useMemo(() => {
    const n = points.length;
    const x = (i: number) => PAD.left + (n === 1 ? IW / 2 : (i / (n - 1)) * IW);
    const y = (v: number) => PAD.top + (1 - v) * IH;
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.accuracy).toFixed(1)}`).join('');
    const area = `${line}L${x(n - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z`;
    return { x, y, line, area };
  }, [points]);

  if (points.length < 2) {
    return (
      <p className="rounded-2xl border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
        Your progress line appears after a couple of answers.
      </p>
    );
  }

  const last = points[points.length - 1]!;
  const shown = active === null ? null : points[active]!;

  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((sx - PAD.left) / IW) * (points.length - 1));
    setActive(Math.max(0, Math.min(points.length - 1, i)));
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const cur = active ?? points.length - 1;
    setActive(Math.max(0, Math.min(points.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1))));
  };

  return (
    <figure className="m-0">
      <figcaption id={titleId} className="sr-only">
        Share of the last {window} chances handled correctly, after each answer. Latest: {pct(last.accuracy)}.
      </figcaption>

      {showTable ? (
        <div className="max-h-64 overflow-auto rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-paper text-left text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Answer</th>
                <th className="px-3 py-2 font-medium">When</th>
                <th className="px-3 py-2 text-right font-medium">Handled correctly (last {window})</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {points.map((p) => (
                <tr key={p.index} className="border-t border-line">
                  <td className="px-3 py-1.5">{p.index}</td>
                  <td className="px-3 py-1.5 text-muted">{new Date(p.at).toLocaleString()}</td>
                  <td className="px-3 py-1.5 text-right">{pct(p.accuracy)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="block w-full touch-none select-none outline-none"
            role="img"
            aria-labelledby={titleId}
            tabIndex={0}
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => setActive(null)}
            onKeyDown={onKey}
            onBlur={() => setActive(null)}
          >
            {/* Recessive hairline grid at 0 / 50 / 100%. */}
            {[0, 0.5, 1].map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={W - PAD.right} y1={geo.y(v)} y2={geo.y(v)} stroke="var(--color-line)" strokeWidth={1} />
                <text x={PAD.left - 8} y={geo.y(v)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">
                  {pct(v)}
                </text>
              </g>
            ))}
            <text x={PAD.left} y={H - 6} className="fill-muted text-[11px]">
              First answer
            </text>
            <text x={W - PAD.right} y={H - 6} textAnchor="end" className="fill-muted text-[11px]">
              Latest
            </text>

            <path d={geo.area} fill="var(--color-accent)" opacity={0.1} />
            <path d={geo.line} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

            {/* End marker with a surface ring, and its value as the one direct label. */}
            <circle cx={geo.x(points.length - 1)} cy={geo.y(last.accuracy)} r={4} fill="var(--color-accent)" stroke="var(--color-card)" strokeWidth={2} />
            <text
              x={geo.x(points.length - 1) + 8}
              y={geo.y(last.accuracy)}
              dy="0.32em"
              className="fill-ink text-[12px] font-semibold tabular-nums"
            >
              {pct(last.accuracy)}
            </text>

            {shown && active !== null && (
              <g pointerEvents="none">
                <line x1={geo.x(active)} x2={geo.x(active)} y1={PAD.top} y2={PAD.top + IH} stroke="var(--color-line-strong)" strokeWidth={1} />
                <circle cx={geo.x(active)} cy={geo.y(shown.accuracy)} r={4} fill="var(--color-accent)" stroke="var(--color-card)" strokeWidth={2} />
              </g>
            )}
          </svg>

          {shown && active !== null && (
            <div
              role="status"
              className="pointer-events-none absolute top-1 rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs shadow-card"
              style={{
                left: `${(geo.x(active) / W) * 100}%`,
                transform: `translateX(${geo.x(active) > W / 2 ? 'calc(-100% - 10px)' : '10px'})`,
              }}
            >
              <div className="text-sm font-semibold tabular-nums text-ink">{pct(shown.accuracy)}</div>
              <div className="text-muted">
                after answer {shown.index} · {new Date(shown.at).toLocaleDateString()}
              </div>
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setShowTable((s) => !s)}
        className="mt-2 text-sm font-medium text-accent hover:underline"
      >
        {showTable ? 'Show as chart' : 'Show as table'}
      </button>
    </figure>
  );
}
