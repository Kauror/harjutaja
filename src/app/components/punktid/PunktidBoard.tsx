'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { GameView } from '@/lib/punktid/api';
import { boardDots } from '@/app/components/punktid/punktidPicture';
import { sketchCross, sketchDot, sketchLine, sketchOutline } from '@/app/components/punktid/sketch';
import type { CaptureFlash } from '@/app/components/punktid/PunktidChrome';
import type { Seat } from '@/lib/punktid/engine';

// The Punktid board: graph paper with dots on the intersections, drawn as one
// SVG that fills the screen and whose viewBox is the camera. At full view 60
// points across a phone are ~6 px apart, so it opens zoomed in round the last
// dot: one finger pans, two fingers pinch, a wheel zooms. A tap (no drag) on
// a free point is reported to the page; nothing is sent from here.

// The camera: the top-left board point shown and how many board units fit
// across. The height follows the board element's shape (`aspect` = its
// height / width), so the board fills the whole screen, portrait or not.
type View = { x: number; y: number; w: number };
// The element's shape and width in CSS pixels, which set the zoom limits.
type Frame = { aspect: number; px: number };

// Zoom limits, as the gap between two points on screen (KO 19.12: zooming in
// without end broke the board). A board opens at a comfortable tap size;
// zoomed in fully a gap is about two finger widths; zoomed out fully the
// whole board fits.
const START_GAP_PX = 30;
const MAX_GAP_PX = 60;
const TAP_SLOP_PX = 10;

// Capture effects by size (PunktidChrome's CaptureTier) and look. Some outlines
// are drawn by the pen (the biggest from the new dot both ways
// round at once); from 5 dots the board shakes.
const DRAWN_LOOKS: ReadonlySet<string> = new Set(['t1', 't1b', 't2b', 't4', 't5']);
const SHAKE_PX: Record<number, number> = { 3: 3, 4: 6, 5: 9 };
const SHAKE_MS: Record<number, number> = { 3: 320, 4: 480, 5: 700 };
const BUZZ: Record<number, number[]> = { 3: [25], 4: [35, 40, 70], 5: [50, 40, 50, 40, 140] };
// How far along a capture's outline (0 to 1) the given dot lies: the big
// effects draw the ring from the new dot both ways round (KO 24.12).
export function outlineFraction(outline: ReadonlyArray<readonly [number, number]>, dot: { x: number; y: number } | null) {
  const index = dot ? outline.findIndex(([x, y]) => x === dot.x && y === dot.y) : -1;
  if (index <= 0) return 0;
  let before = 0;
  let total = 0;
  for (let i = 0; i < outline.length; i += 1) {
    const [x1, y1] = outline[i];
    const [x2, y2] = outline[(i + 1) % outline.length];
    const step = Math.hypot(x2 - x1, y2 - y1);
    if (i < index) before += step;
    total += step;
  }
  return total > 0 ? before / total : 0;
}

// The dash offsets that grow a stroke from that point both ways (pk-pen-both).
function penBothWays(from: number) {
  return { '--pen-from': (-from).toFixed(3), '--pen-to': (0.5 - from).toFixed(3) } as CSSProperties;
}

const SEATS = [0, 1] as const;

// Sparks fly from each caught dot; a huge catch stops adding more.
const MAX_SPARK_DOTS = 30;

// Points across at the closest zoom, for an element `px` wide.
function minWidth(size: number, px: number) {
  return Math.min(size + 1, Math.max(4, px / MAX_GAP_PX));
}

// Keeps the camera on the board and inside the zoom limits. Zoomed out as far
// as it goes, the whole board shows along the element's longer side and is
// centred along the other, so the board never leaves the screen.
export function clampView(view: View, size: number, frame: Frame): View {
  const full = size + 1;
  const aspect = frame.aspect > 0 && Number.isFinite(frame.aspect) ? frame.aspect : 1;
  const maxW = Math.max(full, full / aspect);
  const wanted = Number.isFinite(view.w) ? view.w : maxW;
  const w = Math.min(maxW, Math.max(minWidth(size, frame.px), wanted));
  const axis = (start: number, span: number) => {
    if (span >= full) return (size - 1) / 2 - span / 2;
    return Math.min(size - span, Math.max(-1, Number.isFinite(start) ? start : -1));
  };
  return { w, x: axis(view.x, w), y: axis(view.y, w * aspect) };
}

function centredOn(x: number, y: number, w: number, size: number, frame: Frame): View {
  return clampView({ x: x - w / 2, y: y - (w * frame.aspect) / 2, w }, size, frame);
}

// Zooms by `factor` keeping the board point under (fx, fy) — fractions of the
// element — in place. The width is clamped first, so at a limit the view
// stops instead of drifting.
export function zoomView(view: View, size: number, frame: Frame, fx: number, fy: number, factor: number): View {
  const px = view.x + fx * view.w;
  const py = view.y + fy * view.w * frame.aspect;
  const w = clampView({ ...view, w: view.w * factor }, size, frame).w;
  return clampView({ x: px - fx * w, y: py - fy * w * frame.aspect, w }, size, frame);
}

type Props = {
  game: GameView;
  preview: { x: number; y: number } | null;
  canPlace: boolean;
  onTap: (x: number, y: number) => void;
  // A tap on a taken point or off the board while a preview shows.
  onCancel?: () => void;
  // Whose screen this is: a new dot by anyone else that lies off screen gets
  // an arrow at the edge (null: every off-screen last dot does).
  viewerSeat?: Seat | null;
  // The newest capture's effect (PunktidChrome).
  flash?: CaptureFlash | null;
  // More drawing in board units, over the dots (PunktidDoodles).
  overlay?: ReactNode;
};

// Where the edge arrow sits, as fractions of the element, and which way it
// points; null when the point is on screen.
export function edgeArrow(view: View, aspect: number, point: { x: number; y: number }, margin = 0.08) {
  const h = view.w * aspect;
  const fx = (point.x - view.x) / view.w;
  const fy = (point.y - view.y) / h;
  if (fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1) return null;
  // From the centre towards the point, in screen proportions, stopped at a
  // box `margin` inside the edges.
  const dx = (fx - 0.5) * view.w;
  const dy = (fy - 0.5) * h;
  const limitX = (0.5 - margin) * view.w;
  const limitY = (0.5 - margin) * h;
  const t = Math.min(dx === 0 ? Infinity : limitX / Math.abs(dx), dy === 0 ? Infinity : limitY / Math.abs(dy));
  return { left: 0.5 + (dx * t) / view.w, top: 0.5 + (dy * t) / h, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}

export default function PunktidBoard({ game, preview, canPlace, onTap, onCancel, viewerSeat = null, flash = null, overlay = null }: Props) {
  const { size } = game;
  const [mark0, mark1] = game.marks;
  const previewSeat = game.mySeat ?? game.turn;
  const previewCross = game.marks[previewSeat] === 'cross';
  const lastCross = game.lastDot !== null && game.marks[game.lastDot.seat] === 'cross';
  const svgRef = useRef<SVGSVGElement | null>(null);
  // The handlers (and the wheel listener, attached once) read the camera and
  // the frame from refs, never from a render's stale copy.
  const frameRef = useRef<Frame>({ aspect: 1, px: 0 });
  const [frame, setFrame] = useState<Frame>(frameRef.current);
  const [view, setViewState] = useState<View>(() => {
    const focus = game.lastDot ?? { x: (size - 1) / 2, y: (size - 1) / 2 };
    return centredOn(focus.x, focus.y, 13, size, frameRef.current);
  });
  const viewRef = useRef(view);
  const setView = useCallback((next: (current: View) => View) => {
    viewRef.current = next(viewRef.current);
    setViewState(viewRef.current);
  }, []);
  const measured = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [moving, setMoving] = useState(false);
  const gesture = useRef<{ startX: number; startY: number; moved: boolean; pinch: number | null }>({ startX: 0, startY: 0, moved: false, pinch: null });

  // Follow the element's size (rotation, browser bars coming and going),
  // keeping the centre of the view where it was.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const previous = frameRef.current;
      const next = { aspect: rect.height / rect.width, px: rect.width };
      if (Math.abs(previous.aspect - next.aspect) < 0.001 && Math.abs(previous.px - next.px) < 0.5) return;
      frameRef.current = next;
      setFrame(next);
      // The first measure opens at a comfortable tap size along the shorter
      // side, round the last move.
      const first = !measured.current;
      measured.current = true;
      setView((current) => {
        const cx = current.x + current.w / 2;
        const cy = current.y + (current.w * previous.aspect) / 2;
        const w = first ? Math.min(rect.width, rect.height) / START_GAP_PX / Math.min(1, next.aspect) : current.w;
        return centredOn(cx, cy, w, size, next);
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [size, setView]);

  // Only the edge arrow moves the camera; a new dot from polling does not.
  const jumpToLast = () => {
    const focus = game.lastDot;
    if (focus) setView((current) => centredOn(focus.x, focus.y, current.w, size, frameRef.current));
  };

  const toBoard = (clientX: number, clientY: number) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const current = viewRef.current;
    return {
      x: current.x + ((clientX - rect.left) / rect.width) * current.w,
      y: current.y + ((clientY - rect.top) / rect.height) * current.w * frameRef.current.aspect
    };
  };

  const zoomAround = useCallback((clientX: number, clientY: number, factor: number) => {
    const svg = svgRef.current;
    if (!svg || !Number.isFinite(factor) || factor <= 0) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const fx = (clientX - rect.left) / rect.width;
    const fy = (clientY - rect.top) / rect.height;
    setView((current) => zoomView(current, size, frameRef.current, fx, fy, factor));
  }, [size, setView]);

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) gesture.current = { startX: event.clientX, startY: event.clientY, moved: false, pinch: null };
    else {
      setMoving(true);
      gesture.current.moved = true;
      const [a, b] = [...pointers.current.values()];
      gesture.current.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const last = pointers.current.get(event.pointerId);
    if (!last) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (distance > 0 && gesture.current.pinch) zoomAround((a.x + b.x) / 2, (a.y + b.y) / 2, gesture.current.pinch / distance);
      gesture.current.pinch = distance > 0 ? distance : gesture.current.pinch;
      return;
    }
    const g = gesture.current;
    if (!g.moved && Math.hypot(event.clientX - g.startX, event.clientY - g.startY) > TAP_SLOP_PX) {
      g.moved = true;
      setMoving(true);
    }
    if (g.moved) {
      const rect = svgRef.current!.getBoundingClientRect();
      if (rect.width <= 0) return;
      setView((current) => {
        const scale = current.w / rect.width;
        return clampView({ ...current, x: current.x - (event.clientX - last.x) * scale, y: current.y - (event.clientY - last.y) * scale }, size, frameRef.current);
      });
    }
  };

  const onPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    const had = pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) gesture.current.pinch = null;
    if (pointers.current.size === 0) setMoving(false);
    if (!had || pointers.current.size > 0 || gesture.current.moved || !canPlace) return;
    const point = toBoard(event.clientX, event.clientY);
    const x = Math.round(point.x);
    const y = Math.round(point.y);
    if (x >= 0 && y >= 0 && x < size && y < size && game.cells[y * size + x] === '.') onTap(x, y);
    else if (preview) onCancel?.();
  };

  const onPointerCancel = (event: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(event.pointerId);
    gesture.current.moved = true;
    gesture.current.pinch = null;
    if (pointers.current.size === 0) setMoving(false);
  };

  // Wheel zoom (desktop); passive listeners cannot preventDefault, so it is
  // attached by hand.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY === 0) return;
      zoomAround(event.clientX, event.clientY, event.deltaY > 0 ? 1.15 : 1 / 1.15);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [zoomAround]);

  const grid = useMemo(() => {
    let thin = '';
    let strong = '';
    const end = size - 1;
    for (let i = 0; i < size; i += 1) {
      // Hand-drawn, but the same on every render (seeded by the line).
      const line = sketchLine(i, 0, i, end, i) + sketchLine(0, i, end, i, 1000 + i);
      if (i % 5 === 0 || i === end) strong += line;
      else thin += line;
    }
    return { thin, strong };
  }, [size]);

  const dots = useMemo(() => boardDots(game.cells, size), [game.cells, size]);

  // The newest move's captures and how big their effect is.
  const tier = flash && flash.key === game.moveCount ? flash.tier : null;
  // The area's effect class: the size, and for the small sizes which of their looks.
  const look = tier === null ? '' : `t${tier}${['', 'b', 'c'][flash?.look ?? 0]}`;
  const fresh = (capture: GameView['captures'][number]) => tier !== null && capture.move === game.moveCount && capture.dots.length > 0;
  const centre = (capture: GameView['captures'][number]) => {
    const xs = capture.outline.map(([x]) => x);
    const ys = capture.outline.map(([, y]) => y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, r: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + 0.4 };
  };
  // From 5 dots the board itself shakes, harder for a bigger catch, and a
  // phone that can buzzes.
  const flashKey = flash?.key ?? null;
  useEffect(() => {
    if (flashKey === null || tier === null || tier < 3) return;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const push = SHAKE_PX[tier];
    const shake = svgRef.current?.animate?.(
      [0, -1, 1, -0.7, 0.7, -0.4, 0.3, 0].map((step, index) => ({ transform: `translate(${(step * push).toFixed(1)}px,${((index % 2 ? 0.5 : -0.5) * step * push).toFixed(1)}px)` })),
      { duration: SHAKE_MS[tier], delay: tier >= 4 ? 450 : 0, easing: 'ease-out' }
    );
    try { navigator.vibrate?.(BUZZ[tier]); } catch { /* a phone that will not buzz */ }
    return () => shake?.cancel();
  // Once per capture: the key is that move.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flashKey]);
  const arrow = game.lastDot && (viewerSeat === null || game.lastDot.seat !== viewerSeat) ? edgeArrow(view, frame.aspect, game.lastDot) : null;

  // "+N" over the areas the newest move captured (from 5 dots the "+N" flies
  // to the score instead).
  const pops = tier !== null && tier >= 3 ? [] : game.captures
    .filter((capture) => capture.move === game.moveCount && capture.dots.length > 0 && capture.outline.length > 0)
    .map((capture) => {
      const xs = capture.outline.map(([x]) => x);
      const ys = capture.outline.map(([, y]) => y);
      return { by: capture.by, n: capture.dots.length, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: Math.min(...ys) - 0.4 };
    });

  // The paper, the walls and the dots change only with a move; panning and
  // zooming change only the viewBox. Kept as one element, React skips it on
  // every camera frame (a full 60 × 60 board has over 3000 dots, KO 20.12).
  const pencil = useMemo(() => (
    <g className='pk-pencil'>
      <path className='pk-grid' d={grid.thin} />
      <path className='pk-grid pk-grid-strong' d={grid.strong} />
      {SEATS.map((seat) => (
        <g key={`areas-${seat}`} className={`pk-glow pk-dot-${seat}`}>
          {game.captures.map((capture, index) => capture.by === seat && (
            <path
              key={fresh(capture) ? `${index}-${game.moveCount}` : index}
              className={`pk-area pk-area-${capture.by}${fresh(capture) ? ` pk-fx-${look}` : ''}`}
              d={sketchOutline(capture.outline)}
              pathLength={fresh(capture) && DRAWN_LOOKS.has(look) ? 1 : undefined}
              style={fresh(capture) && tier !== null && tier >= 4 ? penBothWays(outlineFraction(capture.outline, game.lastDot)) : undefined}
            />
          ))}
        </g>
      ))}
      {look === 't1b' && game.captures.filter(fresh).map((capture, index) => (
        <path key={`r-${game.moveCount}-${index}`} className={`pk-retrace pk-dot-${capture.by}`} d={sketchOutline(capture.outline, 0.07, 0.3)} pathLength={1} />
      ))}
      {look === 't2c' && game.captures.filter(fresh).flatMap((capture, index) => {
        const c = centre(capture);
        return [0, 1].map((wave) => <circle key={`i-${game.moveCount}-${index}-${wave}`} className={`pk-wave-in pk-dot-${capture.by}`} cx={c.x} cy={c.y} r={c.r} style={{ '--delay': `${(wave * 0.22).toFixed(2)}s` } as CSSProperties} />);
      })}
      {tier !== null && tier >= 2 && look !== 't2b' && look !== 't2c' && game.captures.filter(fresh).flatMap((capture, index) => {
        const c = centre(capture);
        return Array.from({ length: tier - 1 }, (_, wave) => (
          <circle key={`w-${game.moveCount}-${index}-${wave}`} className={`pk-wave pk-wave-t${tier} pk-dot-${capture.by}`} cx={c.x} cy={c.y} r={c.r} style={{ '--delay': `${((tier >= 4 ? 0.45 : 0) + wave * 0.16).toFixed(2)}s` } as CSSProperties} />
        ));
      })}
      {SEATS.map((seat) => {
        // A captured mark is the thin outline of its own shape.
        const cross = (seat === 0 ? mark0 : mark1) === 'cross';
        return (
          <g key={`dots-${seat}`} className={`pk-glow pk-dot-${seat}`}>
            {dots.map((dot) => dot.seat === seat && (
              <path
                key={`${dot.x}-${dot.y}`}
                className={`${dot.captured ? 'pk-dead' : cross ? 'pk-cross' : 'pk-dot'} pk-dot-${dot.seat}`}
                d={cross ? sketchCross(dot.x, dot.y, 0.21) : sketchDot(dot.x, dot.y, 0.22)}
              />
            ))}
          </g>
        );
      })}
    </g>
  // The captures change only with a move (a poll brings a new array each
  // time); fresh() and centre() read only game.moveCount and tier.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [grid, dots, game.captures.length, game.moveCount, tier, look, mark0, mark1]);

  return (
    <>
    <svg
      ref={svgRef}
      className={`pk-board pk-s0-${game.colors[0]} pk-s1-${game.colors[1]}`}
      viewBox={`${view.x} ${view.y} ${view.w} ${view.w * frame.aspect}`}
      role='img'
      aria-label={`Mängulaud ${size} × ${size}`}
      data-zoom={view.w.toFixed(1)}
      data-moving={moving ? 'true' : 'false'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      <rect className='pk-paper' x={-1} y={-1} width={size + 1} height={size + 1} />
      {/* The newest X is outlined in its own shape, under the pencil: a ring round it would read as the other mark (KO 25.12). */}
      {game.lastDot && lastCross && <path className='pk-last-cross' d={sketchCross(game.lastDot.x, game.lastDot.y, 0.21)} />}
      {pencil}
      {game.lastDot && (
        <g className={`pk-last pk-dot-${game.lastDot.seat}`}>
          {lastCross
            ? <path className='pk-ripple' key={`r-${game.moveCount}`} d={sketchCross(game.lastDot.x, game.lastDot.y, 0.21)} />
            : <circle className='pk-ripple' key={`r-${game.moveCount}`} cx={game.lastDot.x} cy={game.lastDot.y} r={0.2} />}
          {!lastCross && <circle className='pk-last-ring' cx={game.lastDot.x} cy={game.lastDot.y} r={0.42} />}
        </g>
      )}
      {(look === 't2' || look === 't1c') && game.captures.filter(fresh).flatMap((capture) => capture.dots).map((cell, index) => (
        <circle key={`d-${game.moveCount}-${cell}`} className={`pk-dot-ring pk-dot-${game.cells[cell] === 'A' ? 0 : 1}`} cx={cell % size} cy={Math.floor(cell / size)} r={0.3} style={{ '--delay': `${(0.1 + index * 0.09).toFixed(2)}s` } as CSSProperties} />
      ))}
      {tier !== null && (tier >= 3 || look === 't2b') && game.captures.filter(fresh).flatMap((capture) => capture.dots).slice(0, MAX_SPARK_DOTS).map((cell, index) => {
        const x = cell % size;
        const y = Math.floor(cell / size);
        const count = tier >= 4 ? 10 : tier === 2 ? 6 : 8;
        const reach = tier >= 4 ? 1.35 : tier === 2 ? 0.6 : 0.9;
        return (
          <g key={`s-${game.moveCount}-${cell}`} className={`pk-sparks pk-sparks-t${tier} pk-dot-${game.cells[cell] === 'A' ? 0 : 1}`} style={{ '--delay': `${((tier >= 4 ? 0.45 : tier === 2 ? 0.4 : 0) + index * (tier === 2 ? 0.12 : 0.05)).toFixed(2)}s` } as CSSProperties}>
            {Array.from({ length: count }, (_, i) => {
              const angle = (i / count) * Math.PI * 2 + 0.3 + index;
              return <circle key={i} cx={x} cy={y} r={0.07} style={{ '--dx': `${(Math.cos(angle) * reach).toFixed(2)}px`, '--dy': `${(Math.sin(angle) * reach).toFixed(2)}px` } as CSSProperties} />;
            })}
          </g>
        );
      })}
      {pops.map((pop, index) => (
        <text key={`${game.moveCount}-${index}`} className={`pk-pop${tier === 2 ? ' pk-pop-big' : ''} pk-dot-${pop.by}`} x={pop.x} y={pop.y} textAnchor='middle'>+{pop.n}</text>
      ))}
      {overlay}
      {preview && <circle className={`pk-preview${previewCross ? ' pk-preview-open' : ''} pk-dot-${previewSeat}`} cx={preview.x} cy={preview.y} r={0.34} />}
      {preview && previewCross && <path className={`pk-cross pk-cross-preview pk-dot-${previewSeat}`} d={sketchCross(preview.x, preview.y, 0.21)} />}
    </svg>
    {arrow && game.lastDot && (
      <button
        type='button'
        className={`pk-edge-arrow pk-dot-${game.lastDot.seat}`}
        style={{ left: `${(arrow.left * 100).toFixed(2)}%`, top: `${(arrow.top * 100).toFixed(2)}%` }}
        aria-label='Näita uut käiku'
        onClick={jumpToLast}
      >
        <svg viewBox='0 0 16 16' aria-hidden='true' style={{ transform: `rotate(${arrow.angle.toFixed(1)}deg)` }}><path d='M3 8h9M8.5 4l4 4-4 4' /></svg>
      </button>
    )}
    </>
  );
}
