'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useOffline } from '@/app/components/offline/OfflineProvider';
import { punktidClient, rememberSeat } from '@/app/components/punktid/punktidClient';
import PunktidLineIcon from '@/app/components/punktid/PunktidLineIcon';
import PunktidMyDot from '@/app/components/punktid/PunktidMyDot';
import PunktidPicture from '@/app/components/punktid/PunktidPicture';
import { boardDots, type BoardDot } from '@/app/components/punktid/punktidPicture';
import { dayLabel, OF_NAME, resultLabel, whenLabel, WITH_NAME } from '@/app/components/punktid/punktidText';
import { usePunktidDashboard } from '@/app/components/punktid/usePunktidDashboard';
import {
  boardColors,
  DEFAULT_MARK,
  LOCAL_DEFAULT_NAME,
  LOCAL_NAME_MAX,
  PUNKTID_NAMES,
  PUNKTID_PAGES,
  PUNKTID_PLAYERS,
  TARGET_MAX,
  TARGET_MIN,
  type DashboardResponse,
  type PunktidMode,
  type PunktidPlayer,
  type RunningGame
} from '@/lib/punktid/api';

// Who the top part is about: one opponent, or two people on this phone.
type Tab = PunktidPlayer | 'local';

// The Punktid front page (KO 25.12): a tab for each opponent; under it the
// game with them, its board as a faded picture behind the score, or a new
// game to start; then the player's own settings. Scores are a page of their
// own (PunktidStats). In the parent area the header also picks the seat; on a
// child's own page (/kaspar/punktid) the seat is that child.
export default function PunktidDashboard() {
  const router = useRouter();
  const { online } = useOffline();
  const { childSeat, seat, setSeat, data: loaded, error, setError, busy, setBusy, load, save } = usePunktidDashboard();
  const [picked, setPicked] = useState<{ seat: PunktidPlayer; tab: Tab } | null>(null);
  const [mode, setMode] = useState<PunktidMode>('endless');
  const [target, setTarget] = useState('20');
  const [localName, setLocalName] = useState('');

  // The last game rules used are kept for the next game (KO 19.12).
  useEffect(() => {
    const saved = loadRules();
    setMode(saved.mode);
    setTarget(saved.target);
  }, []);
  useEffect(() => saveRules({ mode, target }), [mode, target]);

  // While another seat's answer is on its way the old one is not shown as theirs.
  const data = loaded && loaded.seat === seat ? loaded : null;
  const locked = busy || !online;

  // The rules' target as a number, or undefined (with the error shown) when it is not one.
  const goalOf = (): number | null | undefined => {
    if (mode === 'endless') return null;
    const goal = Number(target);
    if (Number.isInteger(goal) && goal >= TARGET_MIN && goal <= TARGET_MAX) return goal;
    setError(`Kirjuta eesmärgiks täisarv ${TARGET_MIN}–${TARGET_MAX}.`);
    return undefined;
  };

  // On one phone (KO 19.12) the seat moves first, then the phone goes back and forth.
  const start = async (tab: Tab) => {
    const goal = goalOf();
    if (!seat || goal === undefined) return;
    setBusy(true);
    const result = await (tab === 'local' ? punktidClient.startLocal(seat, localName.trim(), mode, goal) : punktidClient.start(seat, tab, mode, goal));
    setBusy(false);
    if (result.ok) router.push(PUNKTID_PAGES.game(result.data.game.id, seat));
    else {
      setError(result.error.message);
      void load(seat);
    }
  };

  const pickSeat = (next: PunktidPlayer) => {
    rememberSeat(next);
    setSeat(next);
    router.replace(PUNKTID_PAGES.dashboard(next), { scroll: false });
  };

  // Opens on the game that waits for you, or the newest one.
  const tab: Tab | null = !data ? null : picked?.seat === data.seat ? picked.tab : data.running[0]?.opponent ?? PUNKTID_PLAYERS.find((player) => player !== data.seat)!;
  const game = data?.running.find((entry) => entry.opponent === tab);

  return (
    <main className={`pk-page pk-list ${data ? `pk-s0-${data.colors[data.seat]} pk-score-0` : ''}`}>
      <div className='pk-shell'>
        <header className='pk-list-head'>
          <Link className='pk-list-icon' href={childSeat ? `/${childSeat}` : '/vanem'} aria-label={childSeat ? 'Avalehele' : 'Vanema ala'}><PunktidLineIcon name='back' /></Link>
          <h1>Punktid</h1>
          {seat && <Link className='pk-list-icon' href={PUNKTID_PAGES.stats(seat)} aria-label='Statistika' title='Statistika'><PunktidLineIcon name='stats' /></Link>}
          {!childSeat && seat && (
            <label className='pk-seat'>
              <span className='pk-sr'>Kelle kohal mängid</span>
              <select value={seat} onChange={(event) => pickSeat(event.target.value as PunktidPlayer)}>
                {PUNKTID_PLAYERS.map((player) => <option key={player} value={player}>{PUNKTID_NAMES[player]}</option>)}
              </select>
              <PunktidLineIcon name='down' />
            </label>
          )}
        </header>

        {!online && <p className='pk-note' role='status'>Võrguühendus puudub. Mänge saab vaadata, aga mitte käia ega alustada.</p>}
        {error && <p className='pk-error' role='alert'>{error}</p>}
        {!data && !error && <p className='pk-muted pk-wait'>Laadin…</p>}

        {data && tab && (
          <>
            <nav className='pk-tabs' aria-label='Kellega mängid'>
              {[...PUNKTID_PLAYERS.filter((player) => player !== data.seat), 'local' as const].map((entry) => {
                const waits = entry !== tab && data.running.some((running) => running.opponent === entry && needsYou(running));
                return (
                  <button key={entry} type='button' aria-pressed={entry === tab} className={entry === 'local' ? 'pk-tab-friend' : `pk-s1-${data.colors[entry]}`} onClick={() => { setPicked({ seat: data.seat, tab: entry }); setError(''); }}>
                    {entry === 'local' ? 'Kahekesi' : PUNKTID_NAMES[entry]}
                    {waits && <span className='pk-tab-dot'><span className='pk-sr'>, sinu kord</span></span>}
                  </button>
                );
              })}
            </nav>

            {game ? <GameTop data={data} game={game} /> : (
              <NewGameTop data={data} tab={tab}>
                {tab === 'local' && (
                  <label className='pk-friend'>
                    <span className='pk-sr'>Kellega mängid sellest telefonist?</span>
                    <input type='text' value={localName} maxLength={LOCAL_NAME_MAX} placeholder={`Teise mängija nimi (${LOCAL_DEFAULT_NAME})`} autoComplete='off' onChange={(event) => setLocalName(event.target.value)} />
                  </label>
                )}
                {mode === 'target' && (
                  <div className='pk-goal'>
                    <label htmlFor='pk-goal-input'>Võidab, kes püüab enne</label>
                    <span className='pk-stepper'>
                      <button type='button' aria-label={`${GOAL_STEP} vähem`} onClick={() => setTarget(stepGoal(target, -GOAL_STEP))}>−</button>
                      <input id='pk-goal-input' type='number' inputMode='numeric' min={TARGET_MIN} max={TARGET_MAX} value={target} onChange={(event) => setTarget(event.target.value)} />
                      <button type='button' aria-label={`${GOAL_STEP} rohkem`} onClick={() => setTarget(stepGoal(target, GOAL_STEP))}>+</button>
                    </span>
                  </div>
                )}
                <div className='pk-top-row'>
                  <div className='pk-seg' role='group' aria-label='Mängu pikkus'>
                    <button type='button' aria-pressed={mode === 'endless'} onClick={() => setMode('endless')}><span>Lõputu</span></button>
                    <button type='button' aria-pressed={mode === 'target'} onClick={() => setMode('target')}><span>Punktideni</span></button>
                  </div>
                  <button type='button' className='pk-go' disabled={locked} onClick={() => void start(tab)}><span>Alusta</span></button>
                </div>
              </NewGameTop>
            )}

            {tab === 'local' && data.local.length > 0 && <LocalGames data={data} locked={locked} save={save} />}

            <PunktidMyDot data={data} locked={locked} save={save} />
          </>
        )}
      </div>
    </main>
  );
}

const offersEnd = (game: RunningGame) => game.endOffer !== null && game.endOffer !== game.mySeat;
const needsYou = (game: RunningGame) => game.myTurn || offersEnd(game);

// The running game: its board behind, whose turn and the score on top.
function GameTop({ data, game }: { data: DashboardResponse; game: RunningGame }) {
  const mine = game.mySeat ?? 0;
  const theirs = mine === 0 ? 1 : 0;
  const opponent = game.opponent!;
  const dots = useMemo(() => boardDots(game.board.cells, game.board.size), [game.board.cells, game.board.size]);
  const [first, second] = game.players;
  const turn = offersEnd(game) ? `${PUNKTID_NAMES[opponent]} pakub lõpetada` : game.myTurn ? 'Sinu kord' : `${OF_NAME[opponent]} kord`;
  return (
    <section className='pk-top' aria-label={`Mäng ${WITH_NAME[opponent]}`}>
      <PunktidPicture size={game.board.size} dots={dots} captures={game.board.captures} colors={boardColors([data.colors[first], data.colors[second]], game.mySeat)} marks={[data.marks[first], data.marks[second]]} />
      <div className='pk-top-text pk-top-row'>
        <div>
          <p className='pk-top-turn' data-mine={needsYou(game) ? 'true' : 'false'}>{turn}{!needsYou(game) && <small>{whenLabel(game.lastMoveAt ?? game.startedAt)}</small>}</p>
          <p className={`pk-top-score pk-s1-${data.colors[opponent]}`}>
            <span className='pk-sr'>{`${PUNKTID_NAMES[data.seat]} ${game.scores[mine]}, ${PUNKTID_NAMES[opponent]} ${game.scores[theirs]}`}</span>
            <span aria-hidden='true'><b className='pk-score-0'>{game.scores[mine]}</b>:<b className='pk-score-1'>{game.scores[theirs]}</b></span>
          </p>
        </div>
        <Link className={`pk-go${needsYou(game) ? '' : ' pk-go-quiet'}`} href={PUNKTID_PAGES.game(game.id, data.seat)}><span>{needsYou(game) ? 'Mängi' : 'Vaata'}</span></Link>
      </div>
    </section>
  );
}

// No game with them: an empty board with the two dots side by side.
const EMPTY_SIZE = 60;
const FIRST_DOTS: BoardDot[] = [{ x: 29, y: 29, seat: 0, captured: false }, { x: 30, y: 29, seat: 1, captured: false }];

function NewGameTop({ data, tab, children }: { data: DashboardResponse; tab: Tab; children: React.ReactNode }) {
  const mine = data.colors[data.seat];
  const theirs = tab === 'local' ? mine : data.colors[tab];
  return (
    <section className='pk-top' aria-label='Uus mäng'>
      <PunktidPicture size={EMPTY_SIZE} dots={FIRST_DOTS} captures={[]} colors={boardColors([mine, theirs], 0)} marks={[data.marks[data.seat], tab === 'local' ? DEFAULT_MARK : data.marks[tab]]} />
      <div className='pk-top-text'>
        <p className='pk-top-turn'>
          {tab === 'local' ? 'Uus mäng ühes telefonis' : `Uus mäng ${WITH_NAME[tab]}`}
          <small>{tab === 'local' ? 'Sina alustad.' : `${PUNKTID_NAMES[tab]} alustab.${mine === theirs ? ' Kannate sama värvi: saad uue.' : ''}`}</small>
        </p>
        {children}
      </div>
    </section>
  );
}

// The games on this phone, each deleted only after a question.
function LocalGames({ data, locked, save }: { data: DashboardResponse; locked: boolean; save: ReturnType<typeof usePunktidDashboard>['save'] }) {
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const remove = async (gameId: string) => {
    await save(punktidClient.deleteLocal(data.seat, gameId));
    setConfirmDelete(null);
  };
  return (
    <section aria-labelledby='pk-local-title'>
      <h2 id='pk-local-title' className='pk-label'>Siin telefonis</h2>
      <ul className='pk-rows'>
        {data.local.map((game) => (
          <li key={game.id} className='pk-local-row'>
            {confirmDelete === game.id ? (
              <div className='pk-row' role='group' aria-label='Kustuta mäng'>
                <span className='pk-row-who'><b>Kustutan mängu {game.names[0]} – {game.names[1]}?</b><small>Seda ei saa tagasi võtta.</small></span>
                <button type='button' className='pk-pill' disabled={locked} onClick={() => void remove(game.id)}>Kustuta</button>
                <button type='button' className='pk-pill' onClick={() => setConfirmDelete(null)}>Ei</button>
              </div>
            ) : (
              <>
                <Link className='pk-row' href={PUNKTID_PAGES.game(game.id, data.seat)}>
                  <span className='pk-row-who'>
                    <b>{game.names[0]} – {game.names[1]}</b>
                    <small>{game.status === 'running' ? `${game.names[game.turn]} kord, ${whenLabel(game.lastMoveAt ?? game.startedAt)}` : `${resultLabel(game)}, ${dayLabel(game.finishedAt)}`}</small>
                  </span>
                  <span className='pk-row-score'>{game.scores[0]} : {game.scores[1]}</span>
                </Link>
                <button type='button' className='pk-row-delete' aria-label={`Kustuta mäng ${game.names[0]} – ${game.names[1]}`} disabled={locked} onClick={() => setConfirmDelete(game.id)}>✕</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// The − and + beside the goal; any other number can be typed.
const GOAL_STEP = 5;

function stepGoal(target: string, by: number): string {
  const from = Number(target);
  if (!Number.isInteger(from)) return '20';
  return String(Math.min(TARGET_MAX, Math.max(TARGET_MIN, from + by)));
}

const RULES_KEY = 'punktid-rules';

function loadRules(): { mode: PunktidMode; target: string } {
  try {
    const saved = JSON.parse(window.localStorage.getItem(RULES_KEY) ?? '') as { mode?: unknown; target?: unknown };
    if ((saved.mode === 'endless' || saved.mode === 'target') && typeof saved.target === 'string') return { mode: saved.mode, target: saved.target };
  } catch {
    // Nothing saved yet.
  }
  return { mode: 'endless', target: '20' };
}

function saveRules(rules: { mode: PunktidMode; target: string }) {
  try {
    window.localStorage.setItem(RULES_KEY, JSON.stringify(rules));
  } catch {
    // Not remembered; harmless.
  }
}
