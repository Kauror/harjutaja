import type { KmVisual } from '@/lib/korrutusmang/types';

// The picture above a question: groups in baskets, rows, jumps on a number
// line, things waiting to be shared, or (Arvutusmäng) things joining and
// leaving and counters on ten-frames. Drawn with emoji for now; the design
// phase replaces these with the game's own art.
export default function KmVisualView({ visual }: { visual: KmVisual }) {
  if (visual.kind === 'groups') {
    return (
      <div className='kmg-visual kmg-groups' aria-hidden='true'>
        {Array.from({ length: visual.groups }, (_, group) => (
          <span key={group} className='kmg-group'>
            {Array.from({ length: visual.size }, (_, item) => <span key={item}>{visual.emoji}</span>)}
          </span>
        ))}
      </div>
    );
  }
  if (visual.kind === 'array') {
    return (
      <div className='kmg-visual kmg-array' aria-hidden='true'>
        {Array.from({ length: visual.rows }, (_, row) => (
          <span key={row} className='kmg-array-row'>
            {Array.from({ length: visual.cols }, (_, col) => <span key={col}>{visual.emoji}</span>)}
          </span>
        ))}
      </div>
    );
  }
  if (visual.kind === 'jumps') {
    const stops = Array.from({ length: visual.count + 1 }, (_, index) => index * visual.step);
    return (
      <div className='kmg-visual kmg-jumps' aria-hidden='true'>
        {stops.map((value) => <span key={value} className='kmg-jump-stop'>{value}</span>)}
        <span className='kmg-jump-stop kmg-jump-next'>?</span>
      </div>
    );
  }
  if (visual.kind === 'things') {
    return (
      <div className='kmg-visual kmg-things' aria-hidden='true'>
        <span className='kmg-things-lot'>
          {Array.from({ length: visual.count }, (_, item) => <span key={item} data-away={item >= visual.count - visual.away}>{visual.emoji}</span>)}
        </span>
        {visual.more ? (
          <>
            <span className='kmg-things-plus'>+</span>
            <span className='kmg-things-lot' data-more='true'>
              {Array.from({ length: visual.more }, (_, item) => <span key={item}>{visual.emoji}</span>)}
            </span>
          </>
        ) : null}
      </div>
    );
  }
  if (visual.kind === 'frames') {
    // Counters fill ten-frames left to right, five to a row: the first lot,
    // then the added ones. The last `crossed` of the first lot are struck out.
    const total = visual.filled + visual.extra;
    const frames = Math.max(1, Math.ceil(total / 10));
    const state = (cell: number) => (cell >= total ? 'empty' : cell >= visual.filled ? 'extra' : cell >= visual.filled - visual.crossed ? 'crossed' : 'filled');
    return (
      <div className='kmg-visual kmg-frames' aria-hidden='true'>
        {Array.from({ length: frames }, (_, frame) => (
          <span key={frame} className='kmg-frame'>
            {Array.from({ length: 10 }, (_, cell) => <span key={cell} className='kmg-frame-cell' data-state={state(frame * 10 + cell)} />)}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className='kmg-visual kmg-share' aria-hidden='true'>
      <span className='kmg-share-pile'>
        {Array.from({ length: visual.total }, (_, item) => <span key={item}>{visual.emoji}</span>)}
      </span>
      <span className='kmg-share-people'>
        {Array.from({ length: visual.parts }, (_, person) => <span key={person}>{visual.person}</span>)}
      </span>
    </div>
  );
}
