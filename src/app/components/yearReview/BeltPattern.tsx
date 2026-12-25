'use client';

import { useId } from 'react';
import type { YearReviewMotif } from '@/lib/yearReview';

// Woven-belt (vöökiri) bands on a 13 × 13 grid: the eight-pointed star
// (kaheksakand) and three simpler motifs. Drawn as squares, like the weave.
const SIZE = 13;
const MID = 6;

function filled(motif: YearReviewMotif, x: number, y: number): boolean {
  const dx = Math.abs(x - MID);
  const dy = Math.abs(y - MID);
  if (motif === 'diamond') return (dx + dy) % 3 === 0 && dx + dy <= 6;
  if (motif === 'zigzag') return (y + 12 - dx) % 4 < 2;
  if (motif === 'cross') return (dx <= 1 && dy <= 5) || (dy <= 1 && dx <= 5) || (dx === dy && dx === 4);
  // Eight petals around empty axes and diagonals.
  if (dx === 0 || dy === 0 || dx === dy) return false;
  const [near, far] = dx < dy ? [dx, dy] : [dy, dx];
  return near <= 3 && far <= 7 - near + 2 && far >= near + 1 && far - near <= 3;
}

const PATHS = Object.fromEntries((['star', 'diamond', 'zigzag', 'cross'] as const).map((motif) => {
  let path = '';
  for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) if (filled(motif, x, y)) path += `M${x} ${y}h1v1h-1z`;
  return [motif, path];
})) as Record<YearReviewMotif, string>;

export default function BeltPattern({ motif, className }: { motif: YearReviewMotif; className?: string }) {
  const id = useId();
  return (
    <svg className={className} aria-hidden focusable='false' preserveAspectRatio='xMidYMid slice'>
      <defs>
        <pattern id={id} width={(SIZE + 1) * 4} height={(SIZE + 1) * 4} patternUnits='userSpaceOnUse'>
          <path d={PATHS[motif]} transform='translate(2 2) scale(4)' fill='currentColor' />
        </pattern>
      </defs>
      <rect width='100%' height='100%' fill={`url(#${id})`} />
    </svg>
  );
}
