import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PunktidBoard from '@/app/components/punktid/PunktidBoard';
import { CaptureOverlay, GameOverCard, PunktidBar, StopDialog, useCaptureFlash } from '@/app/components/punktid/PunktidChrome';
import { applyMove, PUNKTID_SIZE, replay, type PunktidMove, type RecordedMove, type Seat } from '@/lib/punktid/engine';
import { END_REASON_LABELS, type GameView } from '@/lib/punktid/api';
import { gameStats, statsRows } from '@/lib/punktid/stats';

// Playable mockup of the full-screen Punktid board (KO 19.12): the real board
// component and the real rules engine, no server. One device plays both
// sides in turn (hot seat). Built into one HTML file by
// scripts/build-punktid-mockup.mjs.

const STORE = 'punktid-mockup-v2';
const NAMES = ['Kaspar', 'Janne'] as const;

// Times are for the end screen's "Mäng kestis".
type Saved = { target: number | null; moves: RecordedMove[]; startedAt?: number; finishedAt?: number };

function load(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '') as Saved;
    if (Array.isArray(saved.moves)) return saved;
  } catch {
    // A fresh game.
  }
  return { target: null, moves: [] };
}

function App() {
  const [saved, setSaved] = useState<Saved>(load);
  const [preview, setPreview] = useState<{ x: number; y: number } | null>(null);
  const [endClosed, setEndClosed] = useState(false);
  const [sheet, setSheet] = useState<'none' | 'new' | 'surrender'>(saved.moves.length === 0 ? 'new' : 'none');
  const [mode, setMode] = useState<'endless' | 'target'>(saved.target ? 'target' : 'endless');
  const [goal, setGoal] = useState(String(saved.target ?? 10));
  const [round, setRound] = useState(0);

  const rules = { size: PUNKTID_SIZE, target: saved.target };
  const position = useMemo(() => replay(saved.moves, rules), [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => localStorage.setItem(STORE, JSON.stringify(saved)), [saved]);

  const running = position.result === null;
  const game: GameView = {
    id: 'mockup', kind: 'local', players: ['kaspar', 'janne'], names: ['Kaspar', 'Janne'], mySeat: position.turn, opponent: null,
    mode: saved.target ? 'target' : 'endless', target: saved.target, status: running ? 'running' : 'finished',
    turn: position.turn, myTurn: running, moveCount: position.moveCount, scores: position.scores,
    startedAt: '', lastMoveAt: null, finishedAt: null, winnerSeat: position.result?.winner ?? null, endReason: position.result?.reason ?? null, endOffer: null, rev: String(position.moveCount),
    size: position.size, cells: position.cells, captures: position.captures, lastDot: position.lastDot, colors: ['blue', 'pink'], marks: ['circle', 'circle']
  };

  const flash = useCaptureFlash(position.moveCount, position.captures);

  const play = (seat: Seat, move: PunktidMove) => {
    const outcome = applyMove(position, seat, move, rules);
    const at = Date.now();
    setSaved({ ...saved, moves: [...saved.moves, { seat, move }], startedAt: saved.startedAt ?? at, finishedAt: outcome.position.result ? at : undefined });
    setPreview(null);
  };

  // Ending by agreement: two passes in a row, the score decides.
  const agree = () => {
    const moves: RecordedMove[] = [...saved.moves, { seat: position.turn, move: { kind: 'pass' } }, { seat: position.turn === 0 ? 1 : 0, move: { kind: 'pass' } }];
    setSaved({ ...saved, moves, finishedAt: Date.now() });
    setPreview(null);
    setSheet('none');
  };

  const tap = (x: number, y: number) => {
    if (preview && preview.x === x && preview.y === y) play(position.turn, { kind: 'dot', x, y });
    else setPreview({ x, y });
  };

  const startNew = () => {
    const n = Number(goal);
    const target = mode === 'target' && Number.isInteger(n) && n > 0 ? n : null;
    setSaved({ target, moves: [] });
    setPreview(null);
    setSheet('none');
    setEndClosed(false);
    setRound((value) => value + 1);
  };

  const result = position.result;
  const winner = result && result.winner !== null ? NAMES[result.winner] : null;

  return (
    <main className='pk-play pk-s0-blue pk-s1-pink'>
      <PunktidBar
        back={<button type='button' className='pk-icon' aria-label='Tagasi' title='Tagasi' onClick={() => setSheet('new')}>←</button>}
        names={NAMES}
        scores={position.scores}
        turn={running ? position.turn : null}
        me={null}
        mode={saved.target ? `→${saved.target}` : '∞'}
        modeLabel={saved.target ? `kuni ${saved.target} punktini` : 'lõputu'}
        flash={flash}
        onStop={running ? () => setSheet('surrender') : undefined}
      />
      <div className='pk-stage'>
        <PunktidBoard key={round} game={game} preview={preview} canPlace={running && sheet === 'none'} onTap={tap} onCancel={() => setPreview(null)} flash={flash} />
        <CaptureOverlay flash={flash} />
        {sheet === 'surrender' && (
          <StopDialog local offered={false} onAgree={agree} onWithdraw={() => setSheet('none')} onSurrender={() => { play(position.turn, { kind: 'surrender' }); setSheet('none'); }} onNo={() => setSheet('none')} />
        )}
        {!running && sheet === 'none' && !endClosed && result && (
          <GameOverCard
            title={winner ? `${winner} võitis!` : 'Viik!'}
            names={NAMES}
            scores={position.scores}
            detail={`${saved.target ? `kuni ${saved.target} punktini` : 'lõputu'} · ${END_REASON_LABELS[result.reason]}`}
            rows={statsRows(NAMES, gameStats(position.cells, position.scores, saved.startedAt ?? null, saved.finishedAt ?? null), position.moveCount)}
            again={<button type='button' className='pk-button pk-primary' onClick={() => { setSaved({ target: saved.target, moves: [] }); setPreview(null); setRound((value) => value + 1); }}>Uus mäng</button>}
            back={<button type='button' className='pk-button' onClick={() => setSheet('new')}>Tagasi</button>}
            onClose={() => setEndClosed(true)}
          />
        )}
        {sheet === 'new' && (
          <form className='pk-sheet pk-sheet-top' onSubmit={(event) => { event.preventDefault(); startNew(); }}>
            <p>Päris rakenduses viib „←“ tagasi mängude nimekirja, kus võib olla mitu pooleli mängu. Selles kavandis saad siit mängu jätkata või otsast alustada (üks seade, mõlemad pooled kordamööda, {NAMES[0]} alustab).</p>
            <label className='pk-radio'><input type='radio' name='mode' checked={mode === 'endless'} onChange={() => setMode('endless')} /> Lõputu</label>
            <label className='pk-radio'><input type='radio' name='mode' checked={mode === 'target'} onChange={() => setMode('target')} /> Kes enne kogub</label>
            {mode === 'target' && (
              <label className='pk-target'><span>Mitu punkti</span><input type='number' inputMode='numeric' min={1} max={999} value={goal} onChange={(event) => setGoal(event.target.value)} /></label>
            )}
            <div className='pk-controls'>
              {saved.moves.length > 0 && <button type='button' className='pk-button pk-primary' onClick={() => setSheet('none')}>Jätka mängu</button>}
              <button type='submit' className={`pk-button${saved.moves.length > 0 ? '' : ' pk-primary'}`}>Alusta otsast</button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
