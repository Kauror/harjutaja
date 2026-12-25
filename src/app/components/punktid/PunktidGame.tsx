'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDoodles, WinOverlay } from '@/app/components/punktid/PunktidDoodles';
import { useOffline } from '@/app/components/offline/OfflineProvider';
import PunktidBoard from '@/app/components/punktid/PunktidBoard';
import { initialSeat, loadTapMode, punktidClient } from '@/app/components/punktid/punktidClient';
import { CaptureOverlay, GameOverCard, EndOfferDialog, PunktidBar, StopDialog, useCaptureFlash } from '@/app/components/punktid/PunktidChrome';
import { modeLabel, WITH_NAME } from '@/app/components/punktid/punktidText';
import { gameStats, statsRows } from '@/lib/punktid/stats';
import { END_REASON_LABELS, POLL_MS, POLL_MY_TURN_MS, PUNKTID_PAGES, type GameView, type PunktidEndAction, type PunktidPlayer } from '@/lib/punktid/api';
import { applyMove, newPosition, type PunktidMove, type PunktidPosition } from '@/lib/punktid/engine';

// One Punktid game, the board filling the screen under one slim bar (KO
// 19.12; the bar is look C: back and give-up at the edges, the score in the
// middle). The server is the referee: a tap places a preview dot, a second tap
// on it sends the move (or one tap does both, the player's own setting), and
// the answer is the new position. While it is the
// opponent's turn the page asks for news every few seconds (on your own turn
// more slowly: the opponent may offer to stop or give up), and whenever the
// app comes back to the front. Offline the board is read-only.
const NO_CAPTURES: GameView['captures'] = [];
// The replay of a finished game (KO 24.12): at most this many steps, so a long
// game takes about as long as a short one.
const REPLAY_STEPS = 150;
const REPLAY_STEP_MS = 90;
const REPLAY_REST_MS = 1600;

export default function PunktidGame({ gameId }: { gameId: string }) {
  const params = useSearchParams();
  const { online } = useOffline();
  const [seat, setSeat] = useState<PunktidPlayer | null>(null);
  const [game, setGame] = useState<GameView | null>(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ x: number; y: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [endClosed, setEndClosed] = useState(false);
  const router = useRouter();
  // The version of the game on screen, and a counter that rises with every
  // write: news asked for before a move was answered must not undo it.
  const rev = useRef<string | undefined>(undefined);
  const writes = useRef(0);

  useEffect(() => setSeat(initialSeat(params.get('seat'))), [params]);

  const refresh = useCallback(async (forSeat: PunktidPlayer) => {
    const asked = writes.current;
    const result = await punktidClient.game(forSeat, gameId, rev.current);
    if (asked !== writes.current) return;
    if (!result.ok) {
      if (result.error.code !== 'offline') setError(result.error.message);
      return;
    }
    setError('');
    if ('game' in result.data) {
      const next = result.data.game;
      rev.current = next.rev;
      setGame(next);
      // A preview on a point that is no longer free goes away.
      setPreview((current) => (current && next.cells[current.y * next.size + current.x] !== '.' ? null : current));
    }
  }, [gameId]);

  useEffect(() => {
    if (seat) void refresh(seat);
  }, [seat, refresh]);

  // Nothing can change behind your back in a finished game or on one phone.
  const pollMs = !game || game.status !== 'running' || game.kind === 'local' ? null : game.myTurn ? POLL_MY_TURN_MS : POLL_MS;
  useEffect(() => {
    if (!seat || pollMs === null || !online) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(seat);
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [seat, pollMs, online, refresh]);

  useEffect(() => {
    if (!seat) return;
    const onFront = () => {
      if (document.visibilityState === 'visible') void refresh(seat);
    };
    document.addEventListener('visibilitychange', onFront);
    window.addEventListener('focus', onFront);
    return () => {
      document.removeEventListener('visibilitychange', onFront);
      window.removeEventListener('focus', onFront);
    };
  }, [seat, refresh]);

  const write = async (request: (forSeat: PunktidPlayer, current: GameView) => ReturnType<typeof punktidClient.move>) => {
    if (!seat || !game) return;
    writes.current += 1;
    setSending(true);
    const result = await request(seat, game);
    writes.current += 1;
    setSending(false);
    setStopping(false);
    if (result.ok) {
      const next = result.data.game;
      rev.current = next.rev;
      setGame(next);
      setPreview(null);
      setError('');
      return;
    }
    if (result.error.game) {
      rev.current = result.error.game.rev;
      setGame(result.error.game);
      setPreview(null);
    }
    setError(result.error.message);
  };
  const send = (move: PunktidMove) => write((forSeat, current) => punktidClient.move(forSeat, current.id, move, current.moveCount));
  const end = (action: PunktidEndAction) => write((forSeat, current) => punktidClient.end(forSeat, current.id, action, current.moveCount));

  const flash = useCaptureFlash(game ? game.moveCount : null, game?.captures ?? NO_CAPTURES);
  const doodles = useDoodles(game);

  // The whole game once more, fast, from the end card.
  const [replayed, setReplayed] = useState<PunktidPosition | null>(null);
  const replayTimer = useRef<number | null>(null);
  useEffect(() => () => { if (replayTimer.current !== null) window.clearTimeout(replayTimer.current); }, []);
  const replayGame = () => {
    const moves = game?.moves ?? [];
    if (!game || moves.length === 0 || replayTimer.current !== null) return;
    const rules = { size: game.size, target: null };
    const perStep = Math.max(1, Math.ceil(moves.length / REPLAY_STEPS));
    let position = newPosition(game.size);
    let next = 0;
    const step = () => {
      try {
        for (let k = 0; k < perStep && next < moves.length; k += 1, next += 1) {
          const [seat, x, y] = moves[next];
          position = applyMove({ ...position, turn: seat }, seat, { kind: 'dot', x, y }, rules).position;
        }
      } catch {
        next = moves.length;
      }
      setReplayed(position);
      replayTimer.current = window.setTimeout(next < moves.length ? step : () => {
        replayTimer.current = null;
        setReplayed(null);
        setEndClosed(false);
      }, next < moves.length ? REPLAY_STEP_MS : REPLAY_REST_MS);
    };
    setEndClosed(true);
    setReplayed(position);
    replayTimer.current = window.setTimeout(step, REPLAY_STEP_MS);
  };

  if (!game) {
    return (
      <main className='pk-page'>
        <div className='pk-shell'>
          <Link className='pk-back' href={PUNKTID_PAGES.dashboard(seat ?? undefined)}>← Punktid</Link>
          {error ? <p className='pk-error' role='alert'>{error}</p> : <p className='pk-muted'>Laadin mängu…</p>}
        </div>
      </main>
    );
  }

  const running = game.status === 'running';
  const playing = game.mySeat !== null && running;
  const canPlace = playing && game.myTurn && online && !sending;
  const offeredByMe = game.endOffer !== null && game.endOffer === game.mySeat;
  const offeredToMe = game.endOffer !== null && game.endOffer !== game.mySeat;
  const names = game.names;
  const local = game.kind === 'local';
  const backHref = PUNKTID_PAGES.dashboard(seat ?? undefined);

  // No "Pane" button (KO 19.12): the first tap puts a preview dot, a tap on
  // that same dot places it, a tap elsewhere moves the preview. With the
  // one-tap setting (KO 24.12) the first tap already places it; the preview
  // shows until the server answers, and stays if the move did not get through.
  const tap = (x: number, y: number) => {
    const confirmed = preview !== null && preview.x === x && preview.y === y;
    if (!confirmed) setPreview({ x, y });
    if (confirmed || (seat && loadTapMode(seat) === 'direct')) void send({ kind: 'dot', x, y });
  };

  // A new game with the same person and the same rules, from the end card.
  const again = async () => {
    if (!seat || (!local && !game.opponent)) return;
    setSending(true);
    const result = local
      ? await punktidClient.startLocal(seat, game.names[1], game.mode, game.target)
      : await punktidClient.start(seat, game.opponent!, game.mode, game.target);
    setSending(false);
    if (result.ok) router.push(PUNKTID_PAGES.game(result.data.game.id, seat));
    else setError(result.error.message);
  };

  // During the replay the board shows the game as it was at that move.
  const shown: GameView = replayed ? { ...game, cells: replayed.cells, captures: replayed.captures, lastDot: replayed.lastDot, moveCount: replayed.moveCount, scores: replayed.scores } : game;
  const winner = game.winnerSeat === null ? null : names[game.winnerSeat];
  const how = game.endReason ? END_REASON_LABELS[game.endReason] : '';

  return (
    <main className={`pk-play pk-s0-${game.colors[0]} pk-s1-${game.colors[1]}${doodles.won !== null && !replayed ? ` pk-won-${doodles.won}` : ''}`}>
      <PunktidBar
        back={<Link className='pk-icon' href={backHref} aria-label='Tagasi Punktide lehele'>←</Link>}
        names={names}
        scores={shown.scores}
        turn={running ? game.turn : null}
        me={local ? null : game.mySeat}
        mode={game.mode === 'target' && game.target ? `→${game.target}` : '∞'}
        modeLabel={modeLabel(game)}
        offline={!online}
        flash={flash}
        onStop={playing ? () => setStopping(true) : undefined}
        stopDisabled={!online || sending}
      />

      <div className='pk-stage'>
        <PunktidBoard game={shown} preview={preview} canPlace={canPlace} onTap={tap} onCancel={() => setPreview(null)} viewerSeat={game.mySeat} flash={replayed ? null : flash} overlay={replayed ? null : doodles.overlay} />
        <CaptureOverlay flash={replayed ? null : flash} />
        {!replayed && <WinOverlay seat={doodles.won} />}
        {replayed && <p className='pk-status' role='status'>Kordus</p>}
        {error && <p className='pk-status' data-tone='error' role='alert'>{error}</p>}
        {playing && offeredByMe && !stopping && !error && <p className='pk-status' role='status'>Pakkusid lõpetamist, ootame vastust</p>}
        {playing && stopping && (
          <StopDialog
            busy={!online || sending}
            local={local}
            offered={offeredByMe}
            onAgree={() => void end('offer')}
            onWithdraw={() => void end('decline')}
            onSurrender={() => void send({ kind: 'surrender' })}
            onNo={() => setStopping(false)}
          />
        )}
        {playing && !stopping && offeredToMe && (
          <EndOfferDialog who={names[game.endOffer!]} names={names} scores={game.scores} busy={!online || sending} onYes={() => void end('accept')} onNo={() => void end('decline')} />
        )}
        {!running && endClosed && !replayed && (
          <button type='button' className='pk-button pk-reopen' onClick={() => setEndClosed(false)}>Mängu kokkuvõte</button>
        )}
        {!running && !endClosed && (
          <GameOverCard
            title={winner ? (!local && game.winnerSeat === game.mySeat ? 'Sina võitsid!' : `${winner} võitis!`) : 'Viik!'}
            names={names}
            scores={game.scores}
            detail={`${modeLabel(game)}${how ? ` · ${how}` : ''}`}
            rows={statsRows(names, gameStats(game.cells, game.scores, game.startedAt, game.finishedAt), game.moveCount)}
            again={local ? (
              <button type='button' className='pk-button pk-primary' disabled={!online || sending} onClick={() => void again()}>Uus mäng ({names[1]})</button>
            ) : game.mySeat !== null && game.opponent ? (
              <button type='button' className='pk-button pk-primary' disabled={!online || sending} onClick={() => void again()}>Uus mäng {WITH_NAME[game.opponent]}</button>
            ) : undefined}
            replay={game.moves && game.moves.length > 0 ? <button type='button' className='pk-button' onClick={replayGame}>Vaata kordust</button> : undefined}
            back={<Link className='pk-button' href={backHref}>Tagasi</Link>}
            onClose={() => setEndClosed(true)}
          />
        )}
      </div>
    </main>
  );
}
