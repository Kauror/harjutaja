import { randomUUID } from 'node:crypto';
import db from '@/lib/db';
import {
  applyMove,
  newPosition,
  parseMove,
  PUNKTID_SIZE,
  PunktidRuleError,
  replay,
  type EndReason,
  type PunktidMove,
  type PunktidPosition,
  type RecordedMove,
  type Seat
} from '@/lib/punktid/engine';
import {
  boardColors,
  DEFAULT_COLORS,
  DEFAULT_MARK,
  isPunktidColor,
  isPunktidMark,
  isPunktidEndAction,
  isPunktidPlayer,
  pairKeyOf,
  PUNKTID_COLORS,
  PUNKTID_NAMES,
  PUNKTID_PLAYERS,
  LOCAL_DEFAULT_NAME,
  LOCAL_NAME_MAX,
  takenColors,
  TARGET_MAX,
  TARGET_MIN,
  type BoardPicture,
  type DashboardResponse,
  type GameResponse,
  type GameSummary,
  type GameView,
  type PairScore,
  type PunktidColor,
  type PunktidMark,
  type PunktidEndAction,
  type PunktidErrorCode,
  type PunktidMode,
  type PunktidPlayer,
  type ScoreLine
} from '@/lib/punktid/api';
import { hasNoticePhone, punktidNotices } from '@/lib/server/punktid/notices';
import { notifyParentChallenge, notifyParentEndOffer, notifyParentTurn, type MoveFacts } from '@/lib/server/punktid/notify';

// Punktid on the server: the referee. A phone only sends "a dot here", "pass"
// or "surrender"; everything else — whose turn, legality, captures, the end —
// is decided here with lib/punktid/engine.ts, inside one immediate
// transaction per move. punktid_moves is the truth; the game row's
// positionJson is a cache rebuilt from it when it is missing or broken.
//
// Who may act for which player is the route's business (http.ts); every
// function here takes the player it acts for as already checked.

export class PunktidApiError extends Error {
  constructor(readonly code: PunktidErrorCode, message: string, readonly game?: GameView) {
    super(message);
  }
}

type GameRow = {
  id: string;
  kind: 'family' | 'local';
  owner: PunktidPlayer | null;
  opponentName: string | null;
  player0: PunktidPlayer;
  // NULL in a local game: seat 1 is the friend, named by opponentName.
  player1: PunktidPlayer;
  challenger: PunktidPlayer | null;
  pairKey: string | null;
  size: number;
  mode: PunktidMode;
  target: number | null;
  status: 'running' | 'finished';
  turn: Seat;
  moveCount: number;
  score0: number;
  score1: number;
  passesInRow: number;
  positionJson: string;
  winnerSeat: Seat | null;
  endReason: EndReason | null;
  startActionId: string;
  startedAt: string;
  lastMoveAt: string | null;
  finishedAt: string | null;
  endOfferSeat: Seat | null;
};

type StoredPosition = Pick<PunktidPosition, 'cells' | 'captures' | 'lastDot'>;

const now = () => new Date().toISOString();

// In a local game the owner sits on whichever side is to move: both sides
// play on the owner's phone.
function seatOf(row: GameRow, player: PunktidPlayer): Seat | null {
  if (row.kind === 'local') return row.owner === player ? row.turn : null;
  if (row.player0 === player) return 0;
  if (row.player1 === player) return 1;
  return null;
}

function readRow(gameId: string): GameRow {
  const row = db.prepare('SELECT * FROM punktid_games WHERE id = ?').get(gameId) as GameRow | undefined;
  if (!row) throw new PunktidApiError('not_found', 'Mängu ei leitud.');
  return row;
}

// A game `viewer` may see: any family game, but only their own local ones.
function visibleRow(gameId: string, viewer: PunktidPlayer): GameRow {
  const row = readRow(gameId);
  if (row.kind === 'local' && row.owner !== viewer) throw new PunktidApiError('not_found', 'Mängu ei leitud.');
  return row;
}

function movesOf(gameId: string): RecordedMove[] {
  const rows = db.prepare('SELECT seat, kind, x, y FROM punktid_moves WHERE gameId = ? ORDER BY moveNo').all(gameId) as Array<{ seat: Seat; kind: PunktidMove['kind']; x: number | null; y: number | null }>;
  return rows.map((row) => ({ seat: row.seat, move: row.kind === 'dot' ? { kind: 'dot', x: row.x!, y: row.y! } : { kind: row.kind } as PunktidMove }));
}

// The game's full position: the stored cache, or a replay of its moves when
// the cache is missing or does not match the row.
export function positionOf(row: GameRow): PunktidPosition {
  try {
    const stored = JSON.parse(row.positionJson) as StoredPosition;
    if (typeof stored.cells === 'string' && stored.cells.length === row.size * row.size && Array.isArray(stored.captures)) {
      return {
        size: row.size,
        cells: stored.cells,
        captures: stored.captures,
        lastDot: stored.lastDot ?? null,
        turn: row.turn,
        moveCount: row.moveCount,
        passesInRow: row.passesInRow,
        scores: [row.score0, row.score1],
        result: row.endReason ? { winner: row.winnerSeat, reason: row.endReason } : null
      };
    }
  } catch {
    // Fall through to the replay.
  }
  return replay(movesOf(row.id), { size: row.size, target: row.target });
}

function storedOf(position: PunktidPosition): string {
  const stored: StoredPosition = { cells: position.cells, captures: position.captures, lastDot: position.lastDot };
  return JSON.stringify(stored);
}

// ---- colours ---------------------------------------------------------------

export function playerColors(): Record<PunktidPlayer, PunktidColor> {
  const colors = { ...DEFAULT_COLORS };
  const rows = db.prepare('SELECT player, color FROM punktid_players').all() as Array<{ player: string; color: string }>;
  for (const row of rows) if (isPunktidPlayer(row.player) && isPunktidColor(row.color)) colors[row.player] = row.color;
  return colors;
}

// The players `player` has a running family game with.
function opponentsOf(player: PunktidPlayer): PunktidPlayer[] {
  const rows = db.prepare(`
    SELECT player0, player1 FROM punktid_games
    WHERE kind = 'family' AND status = 'running' AND (player0 = ? OR player1 = ?)
  `).all(player, player) as Array<{ player0: PunktidPlayer; player1: PunktidPlayer }>;
  return rows.map((row) => (row.player0 === player ? row.player1 : row.player0));
}

function storeColor(player: PunktidPlayer, color: PunktidColor) {
  db.prepare(`
    INSERT INTO punktid_players (player, color, updatedAt) VALUES (?, ?, ?)
    ON CONFLICT(player) DO UPDATE SET color = excluded.color, updatedAt = excluded.updatedAt
  `).run(player, color, now());
}

// The two players of a game never share a colour (KO 19.12): a colour worn by
// someone you have a running game with is refused.
export function setColor(player: PunktidPlayer, color: unknown) {
  if (!isPunktidColor(color)) throw new PunktidApiError('invalid_request', 'Vali värv.');
  db.transaction(() => {
    const owner = takenColors(playerColors(), opponentsOf(player)).get(color);
    if (owner) throw new PunktidApiError('color_taken', `See värv on ${PUNKTID_NAMES[owner]} oma ja teil on mäng pooleli. Vali teine värv.`);
    storeColor(player, color);
  }).immediate();
}

// A colour for `player` that no one else in the family wears, the nearest
// after their own in the palette. There are 8 colours for 4 players, so there
// always is one.
function freeColorFor(player: PunktidPlayer, colors: Record<PunktidPlayer, PunktidColor>): PunktidColor {
  const worn = new Set(PUNKTID_PLAYERS.filter((other) => other !== player).map((other) => colors[other]));
  const from = PUNKTID_COLORS.indexOf(colors[player]);
  for (let step = 1; step <= PUNKTID_COLORS.length; step += 1) {
    const color = PUNKTID_COLORS[(from + step) % PUNKTID_COLORS.length];
    if (!worn.has(color)) return color;
  }
  return colors[player];
}

// Running games whose two players wear one colour (from before the rule, or a
// challenge between two same-coloured players) get it fixed: whoever changed
// their colour last moves to a free one; someone who never picked counts as
// oldest, and on a tie the challenger (seat 1) moves. Only the colour choice
// changes, never a game, and nothing happens when there is no clash.
function runningPairs() {
  return db.prepare(`
    SELECT player0, player1 FROM punktid_games WHERE kind = 'family' AND status = 'running'
  `).all() as Array<{ player0: PunktidPlayer; player1: PunktidPlayer }>;
}

function resolveColorClashes() {
  const rows = runningPairs();
  for (let round = 0; round < rows.length; round += 1) {
    const colors = playerColors();
    const clash = rows.find((row) => colors[row.player0] === colors[row.player1]);
    if (!clash) return;
    const changed = new Map((db.prepare('SELECT player, updatedAt FROM punktid_players').all() as Array<{ player: PunktidPlayer; updatedAt: string }>)
      .map((row) => [row.player, row.updatedAt]));
    const at0 = changed.get(clash.player0) ?? '';
    const at1 = changed.get(clash.player1) ?? '';
    const mover = at0 > at1 ? clash.player0 : clash.player1;
    storeColor(mover, freeColorFor(mover, colors));
  }
}

// For the reads, which come every few seconds from an open board: takes the
// write lock only when there really is a clash to fix.
function fixColorClashes() {
  const colors = playerColors();
  if (runningPairs().some((row) => colors[row.player0] === colors[row.player1])) db.transaction(resolveColorClashes).immediate();
}

// ---- marks -----------------------------------------------------------------

export function playerMarks(): Record<PunktidPlayer, PunktidMark> {
  const marks: Record<PunktidPlayer, PunktidMark> = { kaspar: DEFAULT_MARK, janne: DEFAULT_MARK, henrik: DEFAULT_MARK, eneli: DEFAULT_MARK };
  const rows = db.prepare('SELECT player, mark FROM punktid_players').all() as Array<{ player: string; mark: string }>;
  for (const row of rows) if (isPunktidPlayer(row.player) && isPunktidMark(row.mark)) marks[row.player] = row.mark;
  return marks;
}

// updatedAt tells who changed their colour last, so a mark leaves it alone;
// someone who never picked a colour keeps the default one and counts as oldest.
export function setMark(player: PunktidPlayer, mark: unknown) {
  if (!isPunktidMark(mark)) throw new PunktidApiError('invalid_request', 'Vali ring või rist.');
  db.prepare(`
    INSERT INTO punktid_players (player, color, mark, updatedAt) VALUES (?, ?, ?, '')
    ON CONFLICT(player) DO UPDATE SET mark = excluded.mark
  `).run(player, DEFAULT_COLORS[player], mark);
}

// ---- reading ---------------------------------------------------------------

function summaryOf(row: GameRow, viewer: PunktidPlayer): GameSummary {
  const local = row.kind === 'local';
  const mySeat = local && row.status === 'finished' ? null : seatOf(row, viewer);
  return {
    id: row.id,
    kind: row.kind,
    players: local ? [row.player0, row.player0] : [row.player0, row.player1],
    names: local ? [PUNKTID_NAMES[row.player0], row.opponentName ?? LOCAL_DEFAULT_NAME] : [PUNKTID_NAMES[row.player0], PUNKTID_NAMES[row.player1]],
    mySeat,
    opponent: local || mySeat === null ? null : mySeat === 0 ? row.player1 : row.player0,
    mode: row.mode,
    target: row.target,
    status: row.status,
    turn: row.turn,
    myTurn: row.status === 'running' && mySeat === row.turn,
    moveCount: row.moveCount,
    scores: [row.score0, row.score1],
    startedAt: row.startedAt,
    lastMoveAt: row.lastMoveAt,
    finishedAt: row.finishedAt,
    winnerSeat: row.winnerSeat,
    endReason: row.endReason,
    endOffer: row.status === 'running' ? row.endOfferSeat : null
  };
}

// Without reading the position, so a poll with nothing new stays tiny.
function revOf(row: GameRow, viewer: PunktidPlayer, colors: Record<PunktidPlayer, PunktidColor>, marks: Record<PunktidPlayer, PunktidMark>): string {
  return [row.moveCount, row.endOfferSeat ?? '-', viewer, colors[row.player0], row.player1 ? colors[row.player1] : '-', marks[row.player0], row.player1 ? marks[row.player1] : '-'].join('.');
}

function viewOf(row: GameRow, viewer: PunktidPlayer, colors = playerColors(), marks = playerMarks()): GameView {
  const position = positionOf(row);
  const summary = summaryOf(row, viewer);
  // A local game: the owner's colour and its contrast for the friend.
  const shown = row.kind === 'local'
    ? boardColors([colors[row.player0], colors[row.player0]], 0)
    : boardColors([colors[row.player0], colors[row.player1]], summary.mySeat);
  return {
    ...summary,
    size: row.size,
    cells: position.cells,
    captures: position.captures,
    lastDot: position.lastDot,
    colors: shown,
    // The friend in a local game has no setting: always the circle.
    marks: [marks[row.player0], row.kind === 'local' ? DEFAULT_MARK : marks[row.player1]],
    rev: revOf(row, viewer, colors, marks),
    // A finished game carries its dots for the replay; a running one would
    // only grow every poll.
    ...(row.status === 'finished' ? { moves: dotsOf(row.id) } : {})
  };
}

function dotsOf(gameId: string): Array<[Seat, number, number]> {
  return movesOf(gameId).flatMap(({ seat, move }): Array<[Seat, number, number]> => (move.kind === 'dot' ? [[seat, move.x, move.y]] : []));
}

// A game for `viewer`; any family member may look at any family game (the
// board is the family's), but only its two players may move. `since` is the
// `rev` the page already shows: when nothing changed, the answer is
// a tiny "nothing new".
export function readGame(viewer: PunktidPlayer, gameId: string, since?: string): GameResponse {
  fixColorClashes();
  const row = visibleRow(gameId, viewer);
  const colors = playerColors();
  const marks = playerMarks();
  if (since !== undefined && since === revOf(row, viewer, colors, marks)) return { unchanged: true, rev: since };
  return { game: viewOf(row, viewer, colors, marks) };
}

function pictureOf(row: GameRow): BoardPicture {
  const { size, cells, captures } = positionOf(row);
  return { size, cells, captures };
}

function emptyLine(): ScoreLine {
  return { played: 0, wins: 0, losses: 0, draws: 0, captured: 0, biggestWin: null };
}

function addResult(line: ScoreLine, mine: number, theirs: number, winner: boolean | null) {
  line.played += 1;
  line.captured += mine;
  if (winner === null) line.draws += 1;
  else if (winner) {
    line.wins += 1;
    const margin = mine - theirs;
    if (line.biggestWin === null || margin > line.biggestWin) line.biggestWin = margin;
  } else line.losses += 1;
}

export function dashboard(seat: PunktidPlayer): DashboardResponse {
  fixColorClashes();
  const rows = db.prepare("SELECT * FROM punktid_games WHERE kind = 'family' ORDER BY COALESCE(finishedAt, lastMoveAt, startedAt) DESC").all() as GameRow[];
  const running = rows.filter((row) => row.status === 'running' && seatOf(row, seat) !== null).map((row) => ({ ...summaryOf(row, seat), board: pictureOf(row) }));
  // Waiting for your move first, then the most recently moved.
  running.sort((a, b) => Number(b.myTurn) - Number(a.myTurn) || (b.lastMoveAt ?? b.startedAt).localeCompare(a.lastMoveAt ?? a.startedAt));
  const busy = new Set(running.map((game) => game.opponent));
  const challengeable = PUNKTID_PLAYERS.filter((player) => player !== seat && !busy.has(player));

  const finishedRows = rows.filter((row) => row.status === 'finished');
  const players = new Map<PunktidPlayer, ScoreLine>(PUNKTID_PLAYERS.map((player) => [player, emptyLine()]));
  const pairs = new Map<string, PairScore>();
  for (const row of finishedRows) {
    const key = pairKeyOf(row.player0, row.player1);
    const [first, second] = key.split(':') as [PunktidPlayer, PunktidPlayer];
    let pair = pairs.get(key);
    if (!pair) {
      pair = { pair: [first, second], lines: [emptyLine(), emptyLine()] };
      pairs.set(key, pair);
    }
    const scores = [row.score0, row.score1];
    for (const seatIndex of [0, 1] as const) {
      const player = seatIndex === 0 ? row.player0 : row.player1;
      const won = row.winnerSeat === null ? null : row.winnerSeat === seatIndex;
      addResult(players.get(player)!, scores[seatIndex], scores[1 - seatIndex], won);
      addResult(pair.lines[player === first ? 0 : 1], scores[seatIndex], scores[1 - seatIndex], won);
    }
  }
  return {
    seat,
    colors: playerColors(),
    marks: playerMarks(),
    notices: punktidNotices(),
    noticePhone: hasNoticePhone(seat),
    running,
    challengeable,
    scoreboard: {
      players: PUNKTID_PLAYERS.map((player) => ({ player, line: players.get(player)! })),
      pairs: [...pairs.values()]
    },
    finished: finishedRows.map((row) => summaryOf(row, seat)),
    local: localGames(seat)
  };
}

// Whether Kaspar and Janne see Punktid (KO 19.12: the parent turns it on when
// the family is ready to play). Off until a parent turns it on; the parent
// area plays every seat either way.
const CHILDREN_OPEN_KEY = 'punktid_children_open';

export function isPunktidOpenForChildren(): boolean {
  const row = db.prepare('SELECT value FROM parent_settings WHERE key = ?').get(CHILDREN_OPEN_KEY) as { value: string } | undefined;
  return row?.value === '1';
}

export function setPunktidOpenForChildren(open: boolean) {
  db.prepare(`
    INSERT INTO parent_settings (key, value, updatedAt) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
  `).run(CHILDREN_OPEN_KEY, open ? '1' : '0', now());
}

// The red dot on the Punktid buttons: for each player, how many running games
// wait for their move. A new challenge counts too, since the challenged
// player moves first, and so does the opponent's offer to stop.
export function waitingCounts(): Record<PunktidPlayer, number> {
  const counts = Object.fromEntries(PUNKTID_PLAYERS.map((player) => [player, 0])) as Record<PunktidPlayer, number>;
  const rows = db.prepare(`
    SELECT player, COUNT(*) AS waiting FROM (
      SELECT player0 AS player FROM punktid_games WHERE kind = 'family' AND status = 'running' AND (turn = 0 OR endOfferSeat = 1)
      UNION ALL
      SELECT player1 AS player FROM punktid_games WHERE kind = 'family' AND status = 'running' AND (turn = 1 OR endOfferSeat = 0)
    ) GROUP BY player
  `).all() as Array<{ player: string; waiting: number }>;
  for (const row of rows) if (isPunktidPlayer(row.player)) counts[row.player] = row.waiting;
  return counts;
}

// ---- starting --------------------------------------------------------------

export type StartInput = { opponent: unknown; mode: unknown; target: unknown; actionId: string };

function isUniqueViolation(error: unknown) {
  return error instanceof Error && (error as { code?: string }).code?.startsWith('SQLITE_CONSTRAINT') === true;
}

// The challenger starts a game at once; the challenged player moves first.
function rulesOf(mode: unknown, rawTarget: unknown): { mode: PunktidMode; target: number | null } {
  if (mode !== 'endless' && mode !== 'target') throw new PunktidApiError('invalid_request', 'Vali mänguviis.');
  if (mode === 'endless') return { mode, target: null };
  const value = typeof rawTarget === 'string' ? Number(rawTarget) : rawTarget;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < TARGET_MIN || value > TARGET_MAX) {
    throw new PunktidApiError('invalid_request', `Eesmärk peab olema täisarv ${TARGET_MIN}–${TARGET_MAX}.`);
  }
  return { mode, target: value };
}

// `quiet`: no notice to the parent devices, because the parent area itself is
// playing the child's seat.
export function startGame(challenger: PunktidPlayer, input: StartInput, { quiet = false }: { quiet?: boolean } = {}): GameView {
  const { opponent } = input;
  if (!isPunktidPlayer(opponent) || opponent === challenger) throw new PunktidApiError('invalid_request', 'Vali, kellega mängida.');
  const { mode, target } = rulesOf(input.mode, input.target);
  const started: { gameId: string | null } = { gameId: null };
  const view = db.transaction(() => {
    const again = db.prepare('SELECT * FROM punktid_games WHERE startActionId = ?').get(input.actionId) as GameRow | undefined;
    if (again) {
      if (again.challenger !== challenger) throw new PunktidApiError('invalid_request', 'Tegevuse tunnus on juba kasutusel.');
      return viewOf(again, challenger);
    }
    const id = `pk_${randomUUID()}`;
    const startedAt = now();
    const position = newPosition(PUNKTID_SIZE);
    try {
      db.prepare(`
        INSERT INTO punktid_games (
          id, kind, player0, player1, challenger, pairKey, size, mode, target, status, turn,
          moveCount, score0, score1, passesInRow, positionJson, startActionId, startedAt
        ) VALUES (?, 'family', ?, ?, ?, ?, ?, ?, ?, 'running', 0, 0, 0, 0, 0, ?, ?, ?)
      `).run(id, opponent, challenger, challenger, pairKeyOf(challenger, opponent), PUNKTID_SIZE, mode, target, storedOf(position), input.actionId, startedAt);
    } catch (error) {
      if (isUniqueViolation(error)) throw new PunktidApiError('pair_busy', 'Teil on juba üks pooleli mäng. Lõpetage see enne uut.');
      throw error;
    }
    // Same colour as the one challenged: the challenger takes a free one.
    resolveColorClashes();
    started.gameId = id;
    return viewOf(readRow(id), challenger);
  }).immediate();
  if (started.gameId && !quiet) notifyParentChallenge(started.gameId, challenger, opponent);
  return view;
}

// ---- one phone, two people -------------------------------------------------

export type LocalStartInput = { name: unknown; mode: unknown; target: unknown; actionId: string };

function localNameOf(value: unknown): string {
  if (value !== undefined && value !== null && typeof value !== 'string') throw new PunktidApiError('invalid_request', 'Kirjuta sõbra nimi.');
  const name = (value ?? '').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/gu, ' ').trim();
  if (name.length > LOCAL_NAME_MAX) throw new PunktidApiError('invalid_request', `Nimi võib olla kuni ${LOCAL_NAME_MAX} märki.`);
  return name || LOCAL_DEFAULT_NAME;
}

// A game on the owner's phone against a friend by name (KO 19.12): the owner
// moves first, then the phone goes back and forth. Saved like a family game,
// so it can be continued later, also from another device of the owner's;
// several at once are fine, and it counts in no scoreboard or red dot.
export function startLocalGame(owner: PunktidPlayer, input: LocalStartInput): GameView {
  const name = localNameOf(input.name);
  const { mode, target } = rulesOf(input.mode, input.target);
  return db.transaction(() => {
    const again = db.prepare('SELECT * FROM punktid_games WHERE startActionId = ?').get(input.actionId) as GameRow | undefined;
    if (again) {
      if (again.kind !== 'local' || again.owner !== owner) throw new PunktidApiError('invalid_request', 'Tegevuse tunnus on juba kasutusel.');
      return viewOf(again, owner);
    }
    const id = `pk_${randomUUID()}`;
    db.prepare(`
      INSERT INTO punktid_games (
        id, kind, owner, opponentName, player0, size, mode, target, status, turn,
        moveCount, score0, score1, passesInRow, positionJson, startActionId, startedAt
      ) VALUES (?, 'local', ?, ?, ?, ?, ?, ?, 'running', 0, 0, 0, 0, 0, ?, ?, ?)
    `).run(id, owner, name, owner, PUNKTID_SIZE, mode, target, storedOf(newPosition(PUNKTID_SIZE)), input.actionId, now());
    return viewOf(readRow(id), owner);
  }).immediate();
}

// Only the owner may delete, and only a local game: family games stay.
export function deleteLocalGame(owner: PunktidPlayer, gameId: string) {
  db.transaction(() => {
    const row = visibleRow(gameId, owner);
    if (row.kind !== 'local') throw new PunktidApiError('forbidden', 'Pere mänge ei saa kustutada.');
    db.prepare('DELETE FROM punktid_moves WHERE gameId = ?').run(gameId);
    db.prepare('DELETE FROM punktid_games WHERE id = ?').run(gameId);
  }).immediate();
}

function localGames(owner: PunktidPlayer): GameSummary[] {
  const rows = db.prepare(`
    SELECT * FROM punktid_games WHERE kind = 'local' AND owner = ?
    ORDER BY status = 'finished', COALESCE(finishedAt, lastMoveAt, startedAt) DESC
  `).all(owner) as GameRow[];
  return rows.map((row) => summaryOf(row, owner));
}

// ---- moving ----------------------------------------------------------------

export type MoveInput = { move: unknown; moveCount: unknown; actionId: string };

export function makeMove(player: PunktidPlayer, gameId: string, input: MoveInput, { quiet = false }: { quiet?: boolean } = {}): GameView {
  const move = parseMove(input.move);
  if (!move) throw new PunktidApiError('invalid_request', 'Käik on vigane.');
  // Filled in by a new move (not a resent one), read after the commit.
  const made: { facts: MoveFacts | null } = { facts: null };
  const view = db.transaction(() => {
    const row = visibleRow(gameId, player);
    const seat = seatOf(row, player);
    if (seat === null) throw new PunktidApiError('forbidden', 'Sa ei mängi selles mängus.');
    // A resent move (lost answer): applied once, answered with the game now.
    const done = db.prepare('SELECT seat FROM punktid_moves WHERE gameId = ? AND actionId = ?').get(gameId, input.actionId) as { seat: Seat } | undefined;
    if (done) {
      // (In a local game the owner made it for either side.)
      if (row.kind === 'family' && done.seat !== seat) throw new PunktidApiError('invalid_request', 'Tegevuse tunnus on juba kasutusel.');
      return viewOf(row, player);
    }
    if (input.moveCount !== row.moveCount) throw new PunktidApiError('stale', 'Laual on vahepeal midagi muutunud.', viewOf(row, player));
    const position = positionOf(row);
    let outcome;
    try {
      outcome = applyMove(position, seat, move, { size: row.size, target: row.target });
    } catch (error) {
      if (error instanceof PunktidRuleError) throw new PunktidApiError('rule', error.message, viewOf(row, player));
      throw error;
    }
    const next = outcome.position;
    const at = now();
    db.prepare(`
      INSERT INTO punktid_moves (gameId, moveNo, seat, player, kind, x, y, captured, actionId, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(gameId, next.moveCount, seat, player, move.kind, move.kind === 'dot' ? move.x : null, move.kind === 'dot' ? move.y : null, outcome.captured, input.actionId, at);
    const finished = next.result !== null;
    db.prepare(`
      UPDATE punktid_games SET
        turn = ?, moveCount = ?, score0 = ?, score1 = ?, passesInRow = ?, positionJson = ?,
        status = ?, winnerSeat = ?, endReason = ?, lastMoveAt = ?, finishedAt = ?,
        reminderMoveCount = NULL, remindersSent = 0,
        endOfferSeat = CASE WHEN ? THEN NULL ELSE endOfferSeat END
      WHERE id = ? AND moveCount = ?
    `).run(
      next.turn, next.moveCount, next.scores[0], next.scores[1], next.passesInRow, storedOf(next),
      finished ? 'finished' : 'running', next.result?.winner ?? null, next.result?.reason ?? null, at, finished ? at : null,
      // Playing on answers the other side's offer to stop with a no.
      finished || row.kind === 'local' || row.endOfferSeat !== seat ? 1 : 0,
      gameId, row.moveCount
    );
    made.facts = { gameId, kind: row.kind, players: [row.player0, row.player1], mover: player, move, turn: next.turn, finished };
    return viewOf(readRow(gameId), player);
  }).immediate();
  // After the commit: a resent move never gets here, and a push is sent
  // later (queuePush), never slowing or failing the move.
  if (made.facts && !quiet) notifyParentTurn(made.facts);
  return view;
}

// ---- ending by agreement ---------------------------------------------------

export type EndInput = { action: unknown; moveCount: unknown; actionId: string };

// KO 22.12: a game can end before the board is full without anyone giving up.
// Either player offers, at any time; when the other accepts (or offers too),
// the game ends and the score decides. In the moves it is two passes in a row,
// one per seat, so a replay ends the same way. In a game on one phone both
// people are there, so the offer ends it at once.
export function endGame(player: PunktidPlayer, gameId: string, input: EndInput, { quiet = false }: { quiet?: boolean } = {}): GameView {
  if (!isPunktidEndAction(input.action)) throw new PunktidApiError('invalid_request', 'Tundmatu tegevus.');
  const action: PunktidEndAction = input.action;
  const offered: { to: PunktidPlayer | null } = { to: null };
  const view = db.transaction(() => {
    const row = visibleRow(gameId, player);
    // A resent "yes" (lost answer) finds the game it already ended.
    if (db.prepare('SELECT 1 FROM punktid_moves WHERE gameId = ? AND actionId = ?').get(gameId, input.actionId)) return viewOf(row, player);
    const seat = seatOf(row, player);
    if (seat === null) throw new PunktidApiError('forbidden', 'Sa ei mängi selles mängus.');
    if (row.status !== 'running') throw new PunktidApiError('rule', 'Mäng on läbi.', viewOf(row, player));
    const setOffer = (value: Seat | null) => db.prepare('UPDATE punktid_games SET endOfferSeat = ? WHERE id = ?').run(value, gameId);
    if (action === 'decline') {
      setOffer(null);
      return viewOf(readRow(gameId), player);
    }
    // The score is what both agree to: it must be the one on the screen.
    if (input.moveCount !== row.moveCount) throw new PunktidApiError('stale', 'Laual on vahepeal midagi muutunud.', viewOf(row, player));
    const theirs = row.endOfferSeat !== null && row.endOfferSeat !== seat;
    if (row.kind === 'family' && !theirs) {
      if (action === 'accept') throw new PunktidApiError('stale', 'Lõpetamise pakkumine on tagasi võetud.', viewOf(row, player));
      if (row.endOfferSeat === null) {
        setOffer(seat);
        offered.to = seat === 0 ? row.player1 : row.player0;
      }
      return viewOf(readRow(gameId), player);
    }
    const at = now();
    let position = positionOf(row);
    const insert = db.prepare(`
      INSERT INTO punktid_moves (gameId, moveNo, seat, player, kind, x, y, captured, actionId, createdAt)
      VALUES (?, ?, ?, ?, 'pass', NULL, NULL, 0, ?, ?)
    `);
    for (let pass = 0; position.result === null; pass += 1) {
      const passer = position.turn;
      position = applyMove(position, passer, { kind: 'pass' }, { size: row.size, target: row.target }).position;
      const who = row.kind === 'local' ? player : passer === 0 ? row.player0 : row.player1;
      insert.run(gameId, position.moveCount, passer, who, pass === 0 ? input.actionId : `${input.actionId}:${pass + 1}`, at);
    }
    db.prepare(`
      UPDATE punktid_games SET
        turn = ?, moveCount = ?, passesInRow = ?, positionJson = ?, status = 'finished', winnerSeat = ?, endReason = ?,
        lastMoveAt = ?, finishedAt = ?, endOfferSeat = NULL, reminderMoveCount = NULL, remindersSent = 0
      WHERE id = ?
    `).run(position.turn, position.moveCount, position.passesInRow, storedOf(position), position.result.winner, position.result.reason, at, at, gameId);
    return viewOf(readRow(gameId), player);
  }).immediate();
  if (offered.to && !quiet) notifyParentEndOffer(gameId, player, offered.to);
  return view;
}

// Rebuilds the position cache of a game from its moves (support tool; the
// read path already falls back to a replay when the cache is broken).
export function rebuildPosition(gameId: string) {
  const row = readRow(gameId);
  const position = replay(movesOf(gameId), { size: row.size, target: row.target });
  db.prepare('UPDATE punktid_games SET positionJson = ? WHERE id = ?').run(storedOf(position), gameId);
  return position;
}
