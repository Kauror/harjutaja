// Punktid: what the server and the pages share — players, colours, routes and
// the shapes of the answers. No server code here.

import type { CaptureEvent, EndReason, Seat } from '@/lib/punktid/engine';

export type PunktidPlayer = 'kaspar' | 'janne' | 'henrik' | 'eneli';
export const PUNKTID_PLAYERS: PunktidPlayer[] = ['kaspar', 'janne', 'henrik', 'eneli'];
export const PUNKTID_NAMES: Record<PunktidPlayer, string> = { kaspar: 'Kaspar', janne: 'Janne', henrik: 'Henrik', eneli: 'Eneli' };

export function isPunktidPlayer(value: unknown): value is PunktidPlayer {
  return typeof value === 'string' && (PUNKTID_PLAYERS as string[]).includes(value);
}

// The pair key a family game is stored under: both ids, sorted.
export function pairKeyOf(a: PunktidPlayer, b: PunktidPlayer) {
  return [a, b].sort().join(':');
}

// The dot colours a player can pick. Each value is a CSS token in globals.css
// (--pk-dot-<id>); `contrast` is shown for the opponent when both players of
// a game picked the same colour.
export const PUNKTID_COLORS = ['blue', 'pink', 'green', 'orange', 'purple', 'red', 'teal', 'yellow'] as const;
export type PunktidColor = (typeof PUNKTID_COLORS)[number];
export const PUNKTID_COLOR_NAMES: Record<PunktidColor, string> = {
  blue: 'Sinine',
  pink: 'Roosa',
  green: 'Roheline',
  orange: 'Oranž',
  purple: 'Lilla',
  red: 'Punane',
  teal: 'Türkiis',
  yellow: 'Kollane'
};
const CONTRAST: Record<PunktidColor, PunktidColor> = {
  blue: 'orange',
  pink: 'teal',
  green: 'pink',
  orange: 'blue',
  purple: 'yellow',
  red: 'teal',
  teal: 'red',
  yellow: 'purple'
};
export const DEFAULT_COLORS: Record<PunktidPlayer, PunktidColor> = { kaspar: 'blue', janne: 'pink', henrik: 'green', eneli: 'purple' };

// The shape of a player's marks on the board (KO 24.12). Each picks their own
// and both may pick the same one: the colours always differ.
export const PUNKTID_MARKS = ['circle', 'cross'] as const;
export type PunktidMark = (typeof PUNKTID_MARKS)[number];
export const PUNKTID_MARK_NAMES: Record<PunktidMark, string> = { circle: 'Ring', cross: 'Rist' };
export const DEFAULT_MARK: PunktidMark = 'circle';

export function isPunktidMark(value: unknown): value is PunktidMark {
  return typeof value === 'string' && (PUNKTID_MARKS as readonly string[]).includes(value);
}

// The colours `seat` may not pick: each is worn by someone `seat` has a
// running game with (KO 19.12: the two players of a game never share a
// colour). Maps the colour to who wears it.
export function takenColors(
  colors: Record<PunktidPlayer, PunktidColor>,
  opponents: Iterable<PunktidPlayer | null>
): Map<PunktidColor, PunktidPlayer> {
  const taken = new Map<PunktidColor, PunktidPlayer>();
  for (const opponent of opponents) if (opponent) taken.set(colors[opponent], opponent);
  return taken;
}

export function isPunktidColor(value: unknown): value is PunktidColor {
  return typeof value === 'string' && (PUNKTID_COLORS as readonly string[]).includes(value);
}

// The colours a board shows for its two seats, from where `viewer` sits: the
// viewer keeps their own colour and a clashing opponent gets the contrast. A
// viewer outside the game keeps seat 0's colour.
export function boardColors(colors: [PunktidColor, PunktidColor], viewerSeat: Seat | null): [PunktidColor, PunktidColor] {
  if (colors[0] !== colors[1]) return colors;
  return viewerSeat === 1 ? [CONTRAST[colors[0]], colors[1]] : [colors[0], CONTRAST[colors[1]]];
}

export const PUNKTID_MODES = ['endless', 'target'] as const;
export type PunktidMode = (typeof PUNKTID_MODES)[number];
export const TARGET_MIN = 1;
export const TARGET_MAX = 999;
export const LOCAL_NAME_MAX = 20;
export const LOCAL_DEFAULT_NAME = 'Sõber';
export const POLL_MS = 4000;
// On your own turn only an offer to stop, a surrender or a new colour can come.
export const POLL_MY_TURN_MS = 15_000;

export const END_REASON_LABELS: Record<EndReason, string> = {
  target: 'eesmärk täis',
  // Both agreed to stop; stored as two passes in a row.
  passes: 'kokkuleppel',
  full: 'laud täis',
  surrender: 'alla andnud'
};

// Where a Punktid page runs: the parent area (/vanem/punktid, any seat, a
// parent session) or a child's own page (/kaspar/punktid, /janne/punktid, the
// family session, that child's seat only).
export type PunktidScope = 'parent' | 'child';
export type ChildPunktidPlayer = 'kaspar' | 'janne';
export const CHILD_PUNKTID_PLAYERS: ChildPunktidPlayer[] = ['kaspar', 'janne'];

export function isChildPunktidPlayer(value: unknown): value is ChildPunktidPlayer {
  return value === 'kaspar' || value === 'janne';
}

// The child whose Punktid page this path is, or null for any other page.
export function childSeatOfPath(pathname: string): ChildPunktidPlayer | null {
  const match = /^\/(kaspar|janne)\/punktid(?:\/|$)/u.exec(pathname);
  return match && isChildPunktidPlayer(match[1]) ? match[1] : null;
}

// In the browser the scope follows the page, so the dashboard and the board
// need no prop for it; on the server it is the parent's.
export function currentPunktidScope(): PunktidScope {
  if (typeof window === 'undefined') return 'parent';
  return childSeatOfPath(window.location.pathname) ? 'child' : 'parent';
}

const apiBase = (scope: PunktidScope) => (scope === 'child' ? '/api/punktid' : '/api/parent/punktid');

export const PUNKTID_API = {
  dashboard: (seat: PunktidPlayer, scope = currentPunktidScope()) => `${apiBase(scope)}?seat=${seat}`,
  games: (seat: PunktidPlayer, scope = currentPunktidScope()) => `${apiBase(scope)}/games?seat=${seat}`,
  game: (seat: PunktidPlayer, gameId: string, since?: string, scope = currentPunktidScope()) =>
    `${apiBase(scope)}/games/${encodeURIComponent(gameId)}?seat=${seat}${since === undefined ? '' : `&since=${encodeURIComponent(since)}`}`,
  move: (seat: PunktidPlayer, gameId: string, scope = currentPunktidScope()) => `${apiBase(scope)}/games/${encodeURIComponent(gameId)}/moves?seat=${seat}`,
  color: (seat: PunktidPlayer, scope = currentPunktidScope()) => `${apiBase(scope)}/color?seat=${seat}`,
  mark: (seat: PunktidPlayer, scope = currentPunktidScope()) => `${apiBase(scope)}/mark?seat=${seat}`,
  notices: (seat: PunktidPlayer, scope = currentPunktidScope()) => `${apiBase(scope)}/notices?seat=${seat}`,
  // The red dot: how many running games wait for a move. The child asks for
  // its own seat; the parent area for everyone at once.
  childWaiting: (seat: ChildPunktidPlayer) => `/api/punktid/waiting?seat=${seat}`,
  parentWaiting: () => '/api/parent/punktid/waiting',
  // POST { open: boolean }: show Punktid to the children or hide it.
  childrenOpen: () => '/api/parent/punktid/children'
};

export const PUNKTID_PAGES = {
  dashboard: (seat?: PunktidPlayer, scope = currentPunktidScope()) => {
    if (scope === 'child' && isChildPunktidPlayer(seat)) return `/${seat}/punktid`;
    return seat ? `/vanem/punktid?seat=${seat}` : '/vanem/punktid';
  },
  stats: (seat: PunktidPlayer, scope = currentPunktidScope()) =>
    (scope === 'child' && isChildPunktidPlayer(seat) ? `/${seat}/punktid/statistika` : `/vanem/punktid/statistika?seat=${seat}`),
  game: (gameId: string, seat: PunktidPlayer, scope = currentPunktidScope()) => {
    if (scope === 'child' && isChildPunktidPlayer(seat)) return `/${seat}/punktid/${encodeURIComponent(gameId)}`;
    return `/vanem/punktid/${encodeURIComponent(gameId)}?seat=${seat}`;
  }
};

export const GAME_ID_PATTERN = /^pk_[0-9a-f-]{36}$/u;

export type PunktidErrorCode = 'invalid_request' | 'not_found' | 'forbidden' | 'pair_busy' | 'stale' | 'rule' | 'color_taken';
export const PUNKTID_ERROR_STATUS: Record<PunktidErrorCode, number> = {
  invalid_request: 400,
  not_found: 404,
  forbidden: 403,
  pair_busy: 409,
  stale: 409,
  rule: 422,
  color_taken: 409
};

export type GameSummary = {
  id: string;
  // family: two family members, each on their own phone. local: two people
  // on one phone (KO 19.12): the owner and a friend by name; the owner's
  // account moves both sides, and the game counts in no scoreboard.
  kind: 'family' | 'local';
  // For a local game both are the owner.
  players: [PunktidPlayer, PunktidPlayer];
  // The names on the board, seat 0 first: the friend's typed name in a local game.
  names: [string, string];
  // The seat the caller sits in, or null when they are not in the game.
  mySeat: Seat | null;
  opponent: PunktidPlayer | null;
  mode: PunktidMode;
  target: number | null;
  status: 'running' | 'finished';
  turn: Seat;
  myTurn: boolean;
  moveCount: number;
  scores: [number, number];
  startedAt: string;
  lastMoveAt: string | null;
  finishedAt: string | null;
  winnerSeat: Seat | null;
  endReason: EndReason | null;
  // The seat that has offered to stop the game now, by score; null: no offer.
  endOffer: Seat | null;
};

// What the front page needs to draw a running game small (KO 25.12).
export type BoardPicture = {
  size: number;
  cells: string;
  captures: CaptureEvent[];
};
export type RunningGame = GameSummary & { board: BoardPicture };

export type ScoreLine = {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  captured: number;
  // Largest winning margin, in dots; null with no win.
  biggestWin: number | null;
};

export type PairScore = { pair: [PunktidPlayer, PunktidPlayer]; lines: [ScoreLine, ScoreLine] };

export type DashboardResponse = {
  seat: PunktidPlayer;
  colors: Record<PunktidPlayer, PunktidColor>;
  marks: Record<PunktidPlayer, PunktidMark>;
  // Who wants phone notifications from Punktid, and whether any phone of the
  // seat's has notifications switched on at all (Vanem → Seaded → See seade).
  notices: Record<PunktidPlayer, boolean>;
  noticePhone: boolean;
  running: RunningGame[];
  // The seat's own one-phone games, running first.
  local: GameSummary[];
  // Members the seat has no running game with.
  challengeable: PunktidPlayer[];
  scoreboard: {
    players: Array<{ player: PunktidPlayer; line: ScoreLine }>;
    pairs: PairScore[];
  };
  finished: GameSummary[];
};

export type GameView = GameSummary & {
  size: number;
  cells: string;
  captures: CaptureEvent[];
  lastDot: { x: number; y: number; seat: Seat } | null;
  colors: [PunktidColor, PunktidColor];
  marks: [PunktidMark, PunktidMark];
  // Changes with anything the board shows: a move, an offer, a colour, a mark.
  rev: string;
  // Only in a finished game: every dot in the order it was placed, as
  // [seat, x, y], for the fast replay on the end card (KO 24.12).
  moves?: Array<[Seat, number, number]>;
};

// Ending by agreement: offer, then the other side accepts or declines; the
// one who offered takes it back with 'decline'.
export const PUNKTID_END_ACTIONS = ['offer', 'accept', 'decline'] as const;
export type PunktidEndAction = (typeof PUNKTID_END_ACTIONS)[number];

export function isPunktidEndAction(value: unknown): value is PunktidEndAction {
  return typeof value === 'string' && (PUNKTID_END_ACTIONS as readonly string[]).includes(value);
}

export type GameResponse = { game: GameView } | { unchanged: true; rev: string };
export type PunktidErrorResponse = { code: PunktidErrorCode; message: string; game?: GameView };

// open: whether the parent has opened Punktid to the children; while it is
// off the child's button stays hidden.
export type ChildWaitingResponse = { open: boolean; count: number };
export type ParentWaitingResponse = { counts: Record<PunktidPlayer, number>; childrenOpen: boolean };
export type ChildrenOpenResponse = { childrenOpen: boolean };
