'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { CaptureEvent, Seat } from '@/lib/punktid/engine';

// The parts of the Punktid game screen around the board, shared by the real
// screen and the playable mockup (KO 19.12, bar look C): the centred score
// bar, the questions about ending the game, the end-of-game card and the capture effects.

// How big a capture is decides how loud its effect is (KO 24.12): 1 dot, 2 to 4,
// 5 to 9, 10 to 14, 15 and more. The number is all the dots one move caught.
export type CaptureTier = 1 | 2 | 3 | 4 | 5;
export const CAPTURE_TIER_FROM: Record<CaptureTier, number> = { 1: 1, 2: 2, 3: 5, 4: 10, 5: 15 };

export function captureTier(dots: number): CaptureTier {
  if (dots >= CAPTURE_TIER_FROM[5]) return 5;
  if (dots >= CAPTURE_TIER_FROM[4]) return 4;
  if (dots >= CAPTURE_TIER_FROM[3]) return 3;
  return dots >= CAPTURE_TIER_FROM[2] ? 2 : 1;
}

// The two smallest sizes are the common ones, so each has three looks
// (KO 24.12), one picked at random and never the same twice running.
export type CaptureLook = 0 | 1 | 2;
export const CAPTURE_LOOKS: Record<CaptureTier, number> = { 1: 3, 2: 3, 3: 1, 4: 1, 5: 1 };

export function pickCaptureLook(tier: CaptureTier, previous: CaptureLook | null, random: () => number = Math.random): CaptureLook {
  const options = ([0, 1, 2] as const).filter((look) => look < CAPTURE_LOOKS[tier] && (CAPTURE_LOOKS[tier] === 1 || look !== previous));
  return options[Math.min(options.length - 1, Math.floor(random() * options.length))];
}

// What the newest move caught, and how big its effect is. `key` is that move,
// so the effect plays once per capture and not again on a reload.
export type CaptureFlash = { key: number; tier: CaptureTier; look: CaptureLook; by: Seat; n: number };

// `moveCount` is null until the game has loaded; the first position seen
// (a reload, an opened game) never flashes.
export function useCaptureFlash(moveCount: number | null, captures: readonly CaptureEvent[]): CaptureFlash | null {
  const seen = useRef(moveCount);
  const lastLook = useRef<Partial<Record<CaptureTier, CaptureLook>>>({});
  const [flash, setFlash] = useState<CaptureFlash | null>(null);
  useEffect(() => {
    if (moveCount === null || moveCount === seen.current) return;
    if (seen.current === null) {
      seen.current = moveCount;
      return;
    }
    seen.current = moveCount;
    const fresh = captures.filter((capture) => capture.move === moveCount && capture.dots.length > 0);
    if (fresh.length === 0) {
      setFlash(null);
      return;
    }
    const n = fresh.reduce((sum, capture) => sum + capture.dots.length, 0);
    const tier = captureTier(n);
    const look = pickCaptureLook(tier, lastLook.current[tier] ?? null);
    lastLook.current[tier] = look;
    setFlash({ key: moveCount, tier, look, by: fresh[0].by, n });
  }, [moveCount, captures]);
  return flash;
}

type BarProps = {
  back: ReactNode;
  names: readonly [string, string];
  scores: readonly [number, number];
  // Whose move it is; null once the game is over.
  turn: Seat | null;
  me: Seat | null;
  mode: string;
  modeLabel: string;
  offline?: boolean;
  flash: CaptureFlash | null;
  // The flag, shown while the game runs: end by agreement or give up.
  onStop?: () => void;
  stopDisabled?: boolean;
};

// Back and the end flag as small icons at the edges, the score in one pill in the
// middle; the side to move is filled with its colour.
export function PunktidBar({ back, names, scores, turn, me, mode, modeLabel, offline, flash, onStop, stopDisabled }: BarProps) {
  const chip = (side: Seat) => {
    const isTurn = turn === side;
    const value = <strong key={`${scores[side]}`} className='pk-chip-value' aria-hidden='true'>{scores[side]}</strong>;
    const name = <span className='pk-chip-name' aria-hidden='true'>{names[side]}</span>;
    const away = offline && me === side ? <span className='pk-offline-dot' aria-hidden='true' title='Võrguühendus puudub' /> : null;
    return (
      <div
        className={`pk-chip-score pk-score-${side}`}
        data-turn={isTurn ? 'true' : 'false'}
        data-me={me === side ? 'true' : 'false'}
        data-bump={flash && flash.tier >= 3 && flash.by === side ? (flash.tier === 5 ? 'last' : flash.tier === 4 ? 'late' : 'true') : 'false'}
        aria-label={`${names[side]}${me === side ? ' (sina)' : ''}: ${scores[side]}${isTurn ? ', käik' : ''}${away ? ', võrguühendus puudub' : ''}`}
      >
        {side === 0 ? <>{away}{name}{value}</> : <>{value}{name}{away}</>}
      </div>
    );
  };
  return (
    <header className='pk-bar'>
      {back}
      <div className='pk-score-pill' role='group' aria-label='Seis'>
        {chip(0)}
        <span className='pk-bar-mode' aria-label={`Mänguviis: ${modeLabel}`}>{mode}</span>
        {chip(1)}
      </div>
      {onStop ? (
        <button type='button' className='pk-icon pk-flag' aria-label='Lõpeta mäng' title='Lõpeta mäng' disabled={stopDisabled} onClick={onStop}>
          <svg viewBox='0 0 16 16' aria-hidden='true'><path d='M3.5 15V1.5' /><path className='pk-flag-cloth' d='M4 2h8.5l-2 3 2 3H4z' /></svg>
        </button>
      ) : <span className='pk-icon-space' aria-hidden='true' />}
    </header>
  );
}

// The flag never ends anything by itself: it asks how to stop (KO 22.12), right
// under the bar. By agreement the score decides; giving up is a loss.
export function StopDialog({ busy, local, offered, onAgree, onWithdraw, onSurrender, onNo }: {
  busy?: boolean;
  // Two people on one phone: agreeing ends the game at once.
  local: boolean;
  // You have already offered and wait for the answer.
  offered: boolean;
  onAgree: () => void;
  onWithdraw: () => void;
  onSurrender: () => void;
  onNo: () => void;
}) {
  const no = useRef<HTMLButtonElement | null>(null);
  useEffect(() => no.current?.focus(), []);
  return (
    <div className='pk-sheet pk-sheet-top' role='alertdialog' aria-label='Mängu lõpetamine'>
      <p><strong>Kas tahad mängu lõpetada?</strong></p>
      <p className='pk-muted'>
        {local ? 'Kui olete mõlemad nõus, võidab see, kellel on rohkem punkte.' : offered ? 'Pakkusid lõpetamist ja ootad vastust.' : 'Paku lõpetamist: kui vastane on nõus, võidab see, kellel on rohkem punkte.'}
        {' '}Alla andmine loetakse kaotuseks, ükskõik mis on seis.
      </p>
      <div className='pk-controls'>
        <button ref={no} type='button' className='pk-button pk-primary' onClick={onNo}>Jätka mängimist</button>
        {offered
          ? <button type='button' className='pk-button' disabled={busy} onClick={onWithdraw}>Võta pakkumine tagasi</button>
          : <button type='button' className='pk-button' disabled={busy} onClick={onAgree}>{local ? 'Lõpetame, seis otsustab' : 'Paku lõpetamist'}</button>}
        <button type='button' className='pk-button pk-danger' disabled={busy} onClick={onSurrender}>Anna alla</button>
      </div>
    </div>
  );
}

// The other player offers to stop. Placing a dot also means "no".
export function EndOfferDialog({ who, names, scores, busy, onYes, onNo }: { who: string; names: readonly [string, string]; scores: readonly [number, number]; busy?: boolean; onYes: () => void; onNo: () => void }) {
  const result = scores[0] === scores[1] ? 'Tuleb viik.' : `Võidab ${names[scores[0] > scores[1] ? 0 : 1]}.`;
  return (
    <div className='pk-sheet pk-sheet-top' role='alertdialog' aria-label='Pakkumine mäng lõpetada'>
      <p><strong>{who} pakub mängu lõpetada</strong></p>
      <p className='pk-muted'>Seis on {names[0]} {scores[0]} : {scores[1]} {names[1]}. {result}</p>
      <div className='pk-controls'>
        <button type='button' className='pk-button pk-primary' disabled={busy} onClick={onNo}>Ei, mängime edasi</button>
        <button type='button' className='pk-button' disabled={busy} onClick={onYes}>Nõus, lõpetame</button>
      </div>
    </div>
  );
}

// The end of a game (KO 19.12): who won, both scores and the numbers of the
// game, and where to go next.
export function GameOverCard({ title, names, scores, detail, rows, again, replay, back, onClose }: {
  title: string;
  names: readonly [string, string];
  scores: readonly [number, number];
  detail: string;
  rows: Array<[string, string]>;
  again?: ReactNode;
  // The whole game once more, fast.
  replay?: ReactNode;
  back: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className='pk-sheet pk-sheet-top pk-sheet-end' role='dialog' aria-label='Mäng läbi'>
      <p className='pk-end-title'>{title}</p>
      <p className='pk-end-score'>
        <span className='pk-score-0'>{names[0]} <strong>{scores[0]}</strong></span>
        <span className='pk-muted'>:</span>
        <span className='pk-score-1'><strong>{scores[1]}</strong> {names[1]}</span>
      </p>
      <p className='pk-muted pk-end-detail'>{detail}</p>
      <dl className='pk-end-stats'>
        {rows.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <div className='pk-controls'>
        {again}
        {back}
        {replay}
        <button type='button' className='pk-button' onClick={onClose}>Vaata lauda</button>
      </div>
    </div>
  );
}

// A number in [0, 1) that is the same on every render for the same piece.
function scatter(index: number, salt: number) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

const BURST_SPOTS: ReadonlyArray<readonly [number, number]> = [[50, 38], [24, 26], [76, 30], [32, 62], [70, 60]];
const BURST_FILLS = ['pk-fx-own', 'pk-fx-gold', 'pk-fx-white'] as const;

// The screen-wide part of a capture effect, over the board (the board draws
// the part that belongs to the paper). From 5 dots the "+N" flies to the
// catcher's score; from 10 the edges glow and fireworks go off, more of them
// from 15. Confetti is kept for the end of a game (KO 24.12).
export function CaptureOverlay({ flash }: { flash: CaptureFlash | null }) {
  if (!flash || flash.tier < 3) return null;
  const { tier, by, n, key } = flash;
  const bursts = tier === 5 ? 5 : tier === 4 ? 3 : 0;
  return (
    <div key={key} className={`pk-fx-overlay pk-score-${by}`} data-tier={tier} aria-hidden='true'>
      {tier >= 4 && <span className='pk-edge-glow' />}
      {BURST_SPOTS.slice(0, bursts).map(([left, top], index) => (
        <span key={`b${index}`} className='pk-burst' style={{ left: `${left}%`, top: `${top}%`, '--delay': `${(0.15 + index * 0.22).toFixed(2)}s` } as CSSProperties}>
          {Array.from({ length: 18 }, (_, piece) => (
            <i key={piece} className={BURST_FILLS[piece % 3]} style={{ '--a': `${Math.round((piece / 18) * 360 + index * 17)}deg`, '--d': `${Math.round(60 + scatter(piece, index) * 70)}px` } as CSSProperties} />
          ))}
        </span>
      ))}
      <span className={`pk-fly pk-fly-${by}${tier >= 4 ? ' pk-fly-big' : ''}`}>+{n}</span>
    </div>
  );
}
