// The possible-sessions chart: many bankroll lines, hand by hand, drawn on a
// canvas (hundreds of lines would be thousands of SVG elements, too slow on a
// phone). A second canvas on top holds what changes as you move or tap: the
// crosshair and the highlighted session, so the many lines aren't redrawn.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { SessionPaths } from '../../sim/sessions';
import { short, ticks } from './chartScale';
import { chips } from './readable';
import { BROKE_COLOR, describeSession, type ChartSetup, type Selected } from './sessionsView';

const INK = '#f4efe2';
const MUTED = 'rgba(244, 239, 226, 0.65)';
const GRID = 'rgba(255, 255, 255, 0.1)';
const SURFACE = '#0a482d';

const PAD = { left: 52, right: 14, top: 14, bottom: 30 };

interface Geometry {
  w: number;
  h: number;
  x: (hand: number) => number;
  y: (units: number) => number;
  yMaxChips: number;
  length: number;
}

function geometryOf(setups: ChartSetup[], unit: number, w: number, h: number): Geometry {
  const length = setups[0].paths.length;
  let top = 0;
  for (const { paths } of setups) {
    top = Math.max(top, paths.bankroll, paths.bankroll + paths.evPerHand * length, ...paths.p95);
    for (const line of paths.drawn) for (const v of line) if (v > top) top = v;
  }
  const yTicks = ticks(0, top * unit * 1.04, 4);
  const yMaxChips = Math.max(top * unit * 1.04, yTicks.at(-1) ?? 1);
  return {
    w,
    h,
    length,
    yMaxChips,
    x: (hand) => PAD.left + (hand / length) * (w - PAD.left - PAD.right),
    y: (units) => PAD.top + (1 - (units * unit) / yMaxChips) * (h - PAD.top - PAD.bottom),
  };
}

/** Trace one session's line (stopping where it went broke, down to zero). */
function traceLine(ctx: CanvasRenderingContext2D | Path2D, g: Geometry, paths: SessionPaths, k: number) {
  const line = paths.drawn[k];
  const brokeAt = paths.details[k].brokeAt;
  ctx.moveTo(g.x(0), g.y(line[0]));
  let i = 1;
  for (; i < line.length && !Number.isNaN(line[i]); i++) ctx.lineTo(g.x(paths.hands[i]), g.y(line[i]));
  if (brokeAt !== null) ctx.lineTo(g.x(brokeAt), g.y(0));
}

function drawBase(ctx: CanvasRenderingContext2D, g: Geometry, setups: ChartSetup[], unit: number) {
  ctx.clearRect(0, 0, g.w, g.h);
  ctx.font = '12px system-ui, sans-serif';
  ctx.lineJoin = 'round';

  // Grid and axis labels (chips up the side, hands along the bottom).
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const t of ticks(0, g.yMaxChips, 4)) {
    const y = g.y(t / unit);
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD.left, y);
    ctx.lineTo(g.w - PAD.right, y);
    ctx.stroke();
    ctx.fillText(t >= 10_000 ? short(t) : chips(t), PAD.left - 6, y);
  }
  ctx.textBaseline = 'alphabetic';
  const xTicks = ticks(0, g.length, g.w < 500 ? 3 : 5);
  xTicks.forEach((t, i) => {
    ctx.textAlign = i === 0 ? 'left' : t === g.length ? 'right' : 'center';
    ctx.fillText(`${t >= 10_000 ? short(t) : chips(t)}${i === xTicks.length - 1 ? ' hands' : ''}`, g.x(t), g.h - 9);
  });

  // The starting bankroll.
  const start = setups[0].paths.bankroll;
  ctx.strokeStyle = MUTED;
  ctx.setLineDash([2, 4]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD.left, g.y(start));
  ctx.lineTo(g.w - PAD.right, g.y(start));
  ctx.stroke();
  ctx.setLineDash([]);

  // Sample sessions: thin faint lines; broke ones in red, ending in a small ×.
  for (const { color, paths } of setups) {
    const alive = new Path2D();
    const broke = new Path2D();
    paths.drawn.forEach((_, k) => traceLine(paths.details[k].brokeAt === null ? alive : broke, g, paths, k));
    ctx.lineWidth = 1;
    ctx.globalAlpha = setups.length > 1 ? 0.12 : 0.14;
    ctx.strokeStyle = color;
    ctx.stroke(alive);
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = BROKE_COLOR;
    ctx.stroke(broke);
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.5;
    const y0 = g.y(0);
    for (const d of paths.details) {
      if (d.brokeAt === null) continue;
      const x = g.x(d.brokeAt);
      ctx.beginPath();
      ctx.moveTo(x - 3, y0 - 3);
      ctx.lineTo(x + 3, y0 + 3);
      ctx.moveTo(x + 3, y0 - 3);
      ctx.lineTo(x - 3, y0 + 3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // On top: the middle-90% band, the expected-value line and the median.
  for (const { color, paths } of setups) {
    const { hands, p5, p95 } = paths;
    ctx.beginPath();
    hands.forEach((h, i) => (i === 0 ? ctx.moveTo(g.x(h), g.y(p95[i])) : ctx.lineTo(g.x(h), g.y(p95[i]))));
    for (let i = hands.length - 1; i >= 0; i--) ctx.lineTo(g.x(hands[i]), g.y(p5[i]));
    ctx.closePath();
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = color;
    ctx.fill();
    // Thin edges, so the band reads clearly over the lines.
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1;
    ctx.strokeStyle = color;
    for (const edge of [p5, p95]) {
      ctx.beginPath();
      hands.forEach((h, i) => (i === 0 ? ctx.moveTo(g.x(h), g.y(edge[i])) : ctx.lineTo(g.x(h), g.y(edge[i]))));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  for (const { color, paths } of setups) {
    const { hands, median, bankroll, evPerHand, length } = paths;
    // Expected value: a straight dashed line from the start.
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = setups.length > 1 ? color : INK;
    ctx.beginPath();
    ctx.moveTo(g.x(0), g.y(bankroll));
    ctx.lineTo(g.x(length), g.y(Math.max(0, bankroll + evPerHand * length)));
    ctx.stroke();
    ctx.setLineDash([]);
    // Median: bold, with a thin dark edge so it stands clear of the faint lines.
    const path = new Path2D();
    hands.forEach((h, i) => (i === 0 ? path.moveTo(g.x(h), g.y(median[i])) : path.lineTo(g.x(h), g.y(median[i]))));
    ctx.strokeStyle = SURFACE;
    ctx.lineWidth = 5;
    ctx.stroke(path);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.stroke(path);
  }
}

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  g: Geometry,
  setups: ChartSetup[],
  hover: number | null,
  selected: Selected | null,
) {
  ctx.clearRect(0, 0, g.w, g.h);
  if (hover !== null) {
    const hands = setups[0].paths.hands[hover];
    const x = g.x(hands);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, PAD.top);
    ctx.lineTo(x, g.h - PAD.bottom);
    ctx.stroke();
    for (const { color, paths } of setups) {
      ctx.beginPath();
      ctx.arc(x, g.y(paths.median[hover]), 4.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = SURFACE;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  if (selected) {
    const paths = setups[selected.setup].paths;
    const d = paths.details[selected.line];
    ctx.beginPath();
    traceLine(ctx, g, paths, selected.line);
    ctx.strokeStyle = SURFACE;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = d.brokeAt === null ? INK : BROKE_COLOR;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Mark its lowest point.
    const line = paths.drawn[selected.line];
    let lowI = 0;
    for (let i = 1; i < line.length; i++) if (line[i] < line[lowI]) lowI = i;
    const lowX = d.brokeAt !== null ? g.x(d.brokeAt) : g.x(paths.hands[lowI]);
    ctx.beginPath();
    ctx.arc(lowX, g.y(d.lowest), 5, 0, Math.PI * 2);
    ctx.fillStyle = BROKE_COLOR;
    ctx.fill();
    ctx.strokeStyle = SURFACE;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

/** Size a canvas for the screen's pixel density and return its drawing context. */
function prepare(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function SessionsChart({
  setups,
  unit,
  selected,
  onSelect,
}: {
  setups: ChartSetup[];
  unit: number;
  selected: Selected | null;
  onSelect: (s: Selected | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const height = width < 520 ? 260 : 340;

  useLayoutEffect(() => {
    const el = box.current!;
    const observer = new ResizeObserver(() => setWidth(Math.round(el.clientWidth)));
    observer.observe(el);
    setWidth(Math.round(el.clientWidth));
    return () => observer.disconnect();
  }, []);

  const g = width > 0 ? geometryOf(setups, unit, width, height) : null;

  useEffect(() => {
    if (width === 0 || !base.current) return;
    const geo = geometryOf(setups, unit, width, height);
    const ctx = prepare(base.current, geo.w, geo.h);
    if (ctx) drawBase(ctx, geo, setups, unit);
  }, [setups, unit, width, height]);

  useEffect(() => {
    if (width === 0 || !overlay.current) return;
    const geo = geometryOf(setups, unit, width, height);
    const ctx = prepare(overlay.current, geo.w, geo.h);
    if (ctx) drawOverlay(ctx, geo, setups, hover, selected);
  }, [setups, unit, width, height, hover, selected]);

  /** The nearest point along the session for a pointer position. */
  const pointAt = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const hands = setups[0].paths.hands;
    const share = (px - PAD.left) / (rect.width - PAD.left - PAD.right);
    const target = Math.max(0, Math.min(1, share)) * hands[hands.length - 1];
    let i = 0;
    while (i < hands.length - 1 && Math.abs(hands[i + 1] - target) <= Math.abs(hands[i] - target)) i++;
    return { i, py: e.clientY - rect.top };
  };

  const onTap = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!g) return;
    const { i, py } = pointAt(e);
    setHover(i);
    let best: Selected | null = null;
    let bestGap = 22; // pixels: near enough to count as a tap on the line
    setups.forEach(({ paths }, s) => {
      paths.drawn.forEach((line, k) => {
        const brokeAt = paths.details[k].brokeAt;
        const v = Number.isNaN(line[i]) ? (brokeAt !== null && brokeAt <= paths.hands[i] ? 0 : NaN) : line[i];
        if (Number.isNaN(v)) return;
        const gap = Math.abs(g.y(v) - py);
        if (gap < bestGap) {
          bestGap = gap;
          best = { setup: s, line: k };
        }
      });
    });
    onSelect(best);
  };

  const readout = (() => {
    if (selected) return describeSession(setups[selected.setup], selected.line, unit);
    if (hover !== null) {
      const hands = setups[0].paths.hands[hover];
      return `After ${chips(hands)} hands: ${setups
        .map(
          ({ name, paths }) =>
            `${setups.length > 1 ? `${name}: ` : ''}middle session ${chips(paths.median[hover] * unit)} chips, middle 90% ${chips(paths.p5[hover] * unit)} to ${chips(paths.p95[hover] * unit)}`,
        )
        .join(' · ')}. Tap a line to follow one session.`;
    }
    return 'Each faint line is one possible session. Tap a line to see how it went.';
  })();

  const first = setups[0].paths;
  return (
    <figure className="chart sessions-chart">
      <div ref={box} className="sessions-canvas" style={{ height }}>
        <canvas ref={base} aria-hidden="true" />
        <canvas
          ref={overlay}
          role="img"
          aria-label={`${first.drawn.length} possible sessions of ${chips(first.length)} hands, starting with ${chips(first.bankroll * unit)} chips. The middle session ends at ${chips(first.median.at(-1)! * unit)} chips.`}
          onPointerMove={(e) => setHover(pointAt(e).i)}
          onPointerLeave={() => setHover(null)}
          onPointerDown={onTap}
        />
      </div>
      <figcaption className="chart-readout" aria-live="polite">
        {readout}
      </figcaption>
    </figure>
  );
}
