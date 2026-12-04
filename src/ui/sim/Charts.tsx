// Two small charts drawn as SVG: a histogram of 100-hand results, and a line
// of your session's up/down after each hand. Both show a readout on hover/tap.
import { useEffect, useState, type PointerEvent } from 'react';
import type { Histogram } from '../../sim/simulate';
import { signed } from './simShared';

const H = 220;

/** Draw narrower on phones, so the labels don't shrink to nothing when the chart is scaled to fit. */
function useChartWidth(): number {
  const query = '(max-width: 520px)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setNarrow(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return narrow ? 380 : 640;
}
const PAD = { left: 44, right: 12, top: 12, bottom: 28 };

/** Round tick spacing: 1, 2 or 5 × a power of ten, about `count` ticks across `span`. */
function niceStep(span: number, count: number): number {
  const raw = Math.max(span / count, 1e-9);
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}

function ticks(lo: number, hi: number, count: number): number[] {
  const step = niceStep(hi - lo, count);
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

const short = (v: number) =>
  (Math.abs(v) >= 10_000 ? `${Math.round(v / 1000)}k` : String(Math.round(v * 10) / 10)).replace('-', '−');

/** How 100-hand blocks ended: losses on the left, wins on the right. */
export function ResultsHistogram({ histogram, unitName }: { histogram: Histogram; unitName: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = useChartWidth();
  const { start, width, counts } = histogram;
  if (counts.length === 0) return null;
  const total = counts.reduce((a, b) => a + b, 0);
  const maxCount = Math.max(...counts);
  const lo = start;
  const hi = start + width * counts.length;
  const x = (v: number) => PAD.left + ((v - lo) / (hi - lo)) * (W - PAD.left - PAD.right);
  const y = (c: number) => H - PAD.bottom - (c / maxCount) * (H - PAD.top - PAD.bottom);
  const barW = (W - PAD.left - PAD.right) / counts.length;
  const shown =
    hover !== null
      ? {
          from: lo + hover * width,
          to: lo + (hover + 1) * width,
          count: counts[hover],
        }
      : null;

  return (
    <figure className="chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Histogram of results per 100 hands, in ${unitName}`}
        onPointerLeave={() => setHover(null)}
      >
        {ticks(lo, hi, W < 500 ? 4 : 6).map((t) => (
          <text key={t} x={x(t)} y={H - 8} className="chart-axis" textAnchor="middle">
            {short(t)}
          </text>
        ))}
        {counts.map((c, i) => {
          const from = lo + i * width;
          const mid = from + width / 2;
          const h = H - PAD.bottom - y(c);
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              {/* Bigger invisible target than the bar. */}
              <rect x={x(from)} y={PAD.top} width={barW} height={H - PAD.top - PAD.bottom} fill="transparent" />
              {c > 0 && (
                <rect
                  x={x(from) + 1}
                  y={y(c)}
                  width={Math.max(1, barW - 2)}
                  height={Math.max(1, h)}
                  rx={Math.min(3, barW / 3)}
                  className={`chart-bar ${mid < 0 ? 'down' : 'up'} ${hover === i ? 'hover' : ''}`}
                />
              )}
            </g>
          );
        })}
        {lo < 0 && hi > 0 && <line x1={x(0)} x2={x(0)} y1={PAD.top} y2={H - PAD.bottom} className="chart-zero" />}
        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} className="chart-baseline" />
      </svg>
      <figcaption className="chart-readout" aria-live="polite">
        {shown
          ? `${signed(shown.from, 0)} to ${signed(shown.to, 0)} ${unitName}: ${((shown.count / total) * 100).toFixed(1)}% of 100-hand stretches`
          : `Each bar: how often 100 hands ended in that range (${unitName}). Red = down, green = up. Tap a bar for details.`}
      </figcaption>
    </figure>
  );
}

/** Up/down after each hand of the session. */
export function SessionLine({ offset, results }: { offset: number; results: readonly number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = useChartWidth();
  const points = [0, ...results];
  const n = points.length;
  const lo = Math.min(0, ...points);
  const hi = Math.max(0, ...points);
  const span = hi - lo || 1;
  const x = (i: number) => PAD.left + (i / Math.max(1, n - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((hi - v) / span) * (H - PAD.top - PAD.bottom);
  // Long sessions: thin the line out to about 600 points (keeping the shape).
  const step = Math.max(1, Math.ceil(n / 600));
  const path = points
    .map((v, i) => (i % step === 0 || i === n - 1 ? `${x(i).toFixed(1)},${y(v).toFixed(1)}` : null))
    .filter(Boolean)
    .join(' L');
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((sx - PAD.left) / (W - PAD.left - PAD.right)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const handNo = (i: number) => (i === 0 ? offset : offset + i);

  return (
    <figure className="chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Your up or down after each hand this session"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {ticks(lo, hi, 4).map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className={t === 0 ? 'chart-zero' : 'chart-grid'} />
            <text x={PAD.left - 6} y={y(t) + 4} className="chart-axis" textAnchor="end">
              {short(t)}
            </text>
          </g>
        ))}
        <path d={`M${path}`} className="chart-line" />
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} className="chart-cross" />
            <circle cx={x(hover)} cy={y(points[hover])} r={5} className="chart-dot" />
          </g>
        )}
        <text x={PAD.left} y={H - 8} className="chart-axis">
          hand {offset}
        </text>
        <text x={W - PAD.right} y={H - 8} className="chart-axis" textAnchor="end">
          hand {offset + n - 1}
        </text>
      </svg>
      <figcaption className="chart-readout" aria-live="polite">
        {hover !== null
          ? `After hand ${handNo(hover)}: ${signed(points[hover], 0)} chips`
          : 'Your up (+) or down (−) after each hand. Move along the line for details.'}
      </figcaption>
    </figure>
  );
}
