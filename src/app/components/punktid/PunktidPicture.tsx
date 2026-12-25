import { useMemo } from 'react';
import { pictureView, type BoardDot } from '@/app/components/punktid/punktidPicture';
import { sketchCross, sketchDot, sketchLine, sketchOutline } from '@/app/components/punktid/sketch';
import type { BoardPicture, PunktidColor, PunktidMark } from '@/lib/punktid/api';

// A still, faded piece of a game's board, centred on its dots: the background
// of the front page's top part. Decoration; the text over it says the score.
export default function PunktidPicture({ size, dots, captures, colors, marks }: {
  size: number;
  dots: BoardDot[];
  captures: BoardPicture['captures'];
  colors: [PunktidColor, PunktidColor];
  marks: [PunktidMark, PunktidMark];
}) {
  const view = useMemo(() => pictureView(dots, size), [dots, size]);
  const grid = useMemo(() => {
    const end = size - 1;
    const range = (from: number, span: number) => {
      const list: number[] = [];
      for (let i = Math.max(0, Math.floor(from)); i <= Math.min(end, Math.ceil(from + span)); i += 1) list.push(i);
      return list;
    };
    const [top, bottom] = [Math.max(0, view.y - 1), Math.min(end, view.y + view.h + 1)];
    const [left, right] = [Math.max(0, view.x - 1), Math.min(end, view.x + view.w + 1)];
    return range(view.x, view.w).map((x) => sketchLine(x, top, x, bottom, x)).join('')
      + range(view.y, view.h).map((y) => sketchLine(left, y, right, y, 1000 + y)).join('');
  }, [view, size]);
  const near = (dot: BoardDot) => dot.x > view.x - 1 && dot.x < view.x + view.w + 1 && dot.y > view.y - 1 && dot.y < view.y + view.h + 1;
  return (
    <svg className={`pk-picture pk-s0-${colors[0]} pk-s1-${colors[1]}`} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio='xMidYMin slice' aria-hidden='true'>
      <path className='pk-grid' d={grid} />
      {captures.map((capture, index) => <path key={index} className={`pk-area pk-area-${capture.by}`} d={sketchOutline(capture.outline)} />)}
      {dots.filter(near).map((dot) => {
        const cross = marks[dot.seat] === 'cross';
        return (
          <path
            key={`${dot.x}-${dot.y}`}
            className={`${dot.captured ? 'pk-dead' : cross ? 'pk-cross' : 'pk-dot'} pk-dot-${dot.seat}`}
            d={cross ? sketchCross(dot.x, dot.y, 0.21) : sketchDot(dot.x, dot.y, 0.22)}
          />
        );
      })}
    </svg>
  );
}
