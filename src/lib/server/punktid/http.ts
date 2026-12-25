import { NextRequest, NextResponse } from 'next/server';
import { actionIdFrom, readJsonObject, runJsonRoute, serverErrorResponse } from '@/lib/server/http/responses';
import { deviceDecision } from '@/lib/server/deviceAccess';
import { requireParentSession } from '@/lib/server/http/parentGuard';
import { ACTION_ID_PATTERN } from '@/lib/textbook/api';
import { GAME_ID_PATTERN, isChildPunktidPlayer, isPunktidPlayer, PUNKTID_ERROR_STATUS, type PunktidErrorResponse, type ChildrenOpenResponse, type ChildWaitingResponse, type ParentWaitingResponse, type PunktidPlayer, type PunktidScope } from '@/lib/punktid/api';
import { setPunktidNotices } from '@/lib/server/punktid/notices';
import { markWatching } from '@/lib/server/punktid/presence';
import { dashboard, deleteLocalGame, endGame, isPunktidOpenForChildren, makeMove, PunktidApiError, readGame, setColor, setMark, setPunktidOpenForChildren, startGame, startLocalGame, waitingCounts } from '@/lib/server/punktid/games';

// HTTP glue for Punktid, in two scopes with the same handlers:
// - parent: /api/parent/punktid…, a parent session; the parent area may sit in
//   any of the four seats, named by ?seat=, so KO can play a whole game alone.
//   The middleware enforces the parent session and CSRF for writes.
// - child: /api/punktid…, the family session; ?seat= is kaspar or janne, and a
//   write is refused when the device is bound to the other child (as in
//   Kaardimäng). The middleware refuses child writes while a parent peeks.
//   Every child route is refused while the parent has not opened Punktid to
//   the children (the switch on the parent's Täna view).

async function seatOf(req: NextRequest, scope: PunktidScope, write: boolean): Promise<PunktidPlayer> {
  const seat = new URL(req.url).searchParams.get('seat');
  if (scope === 'parent') {
    await requireParentSession();
    if (!isPunktidPlayer(seat)) throw new PunktidApiError('invalid_request', 'Vali, kelle kohal sa mängid.');
    return seat;
  }
  if (!isChildPunktidPlayer(seat)) throw new PunktidApiError('invalid_request', 'Vali, kes mängib.');
  if (!isPunktidOpenForChildren()) throw new PunktidApiError('forbidden', 'Punktid pole lastele veel lahti.');
  if (write) {
    const decision = await deviceDecision(req, seat);
    if (!decision.ok) throw new PunktidApiError('forbidden', decision.message);
  }
  return seat;
}

function errorResponse(error: unknown) {
  if (error instanceof PunktidApiError) {
    const body: PunktidErrorResponse = { code: error.code, message: error.message, ...(error.game ? { game: error.game } : {}) };
    return NextResponse.json(body, { status: PUNKTID_ERROR_STATUS[error.code] });
  }
  return serverErrorResponse('Punktid', error);
}

const run = (work: () => Promise<unknown> | unknown) => runJsonRoute(work, errorResponse);
const invalid = (message: string) => new PunktidApiError('invalid_request', message);
const readJson = (req: NextRequest) => readJsonObject(req, invalid);
const actionIdOf = (body: Record<string, unknown>) => actionIdFrom(body, ACTION_ID_PATTERN, invalid);

function gameIdOf(value: string | undefined): string {
  if (typeof value !== 'string' || !GAME_ID_PATTERN.test(value)) throw new PunktidApiError('not_found', 'Mängu ei leitud.');
  return value;
}

const sinceOf = (req: NextRequest): string | undefined => new URL(req.url).searchParams.get('since') ?? undefined;

type GameParams = { params: Promise<{ gameId: string }> };

function handlersFor(scope: PunktidScope) {
  const reader = (req: NextRequest) => seatOf(req, scope, false);
  const writer = (req: NextRequest) => seatOf(req, scope, true);
  // The parent playing a child's seat needs no notice about their own move.
  // Only a player's own screen counts as having the game open, not the parent
  // area sitting in a child's seat.
  const watched = (seat: PunktidPlayer, gameId: string) => {
    if (isChildPunktidPlayer(seat) === (scope === 'child')) markWatching(gameId, seat);
  };
  const options = { quiet: scope === 'parent' };
  return {
    // GET ?seat=: running games, who can be challenged, scoreboard, colours.
    dashboard: {
      GET: (req: NextRequest) => run(async () => dashboard(await reader(req)))
    },
    // POST ?seat= { opponent, mode: 'endless' | 'target', target?, actionId }
    // or, for two people on this phone, { local: true, name, mode, target?, actionId }.
    start: {
      POST: (req: NextRequest) => run(async () => {
        const seat = await writer(req);
        const body = await readJson(req);
        if (body.local === true) return { game: startLocalGame(seat, { name: body.name, mode: body.mode, target: body.target, actionId: actionIdOf(body) }) };
        return { game: startGame(seat, { opponent: body.opponent, mode: body.mode, target: body.target, actionId: actionIdOf(body) }, options) };
      })
    },
    // GET ?seat=&since=: the game, or { unchanged } when `since` is current.
    game: {
      GET: (req: NextRequest, { params }: GameParams) => run(async () => {
        const seat = await reader(req);
        const { gameId } = await params;
        const answer = readGame(seat, gameIdOf(gameId), sinceOf(req));
        watched(seat, gameId);
        return answer;
      }),
      // DELETE ?seat=: a local game of the seat's own; answers the dashboard.
      DELETE: (req: NextRequest, { params }: GameParams) => run(async () => {
        const seat = await writer(req);
        const { gameId } = await params;
        deleteLocalGame(seat, gameIdOf(gameId));
        return dashboard(seat);
      })
    },
    // POST ?seat= { move: { kind: 'dot', x, y } | { kind: 'pass' } | { kind: 'surrender' }, moveCount, actionId }
    // or, to stop by agreement, { end: 'offer' | 'accept' | 'decline', moveCount, actionId }.
    move: {
      POST: (req: NextRequest, { params }: GameParams) => run(async () => {
        const seat = await writer(req);
        const { gameId } = await params;
        const id = gameIdOf(gameId);
        const body = await readJson(req);
        if (body.end !== undefined) return { game: endGame(seat, id, { action: body.end, moveCount: body.moveCount, actionId: actionIdOf(body) }, options) };
        const game = makeMove(seat, id, { move: body.move, moveCount: body.moveCount, actionId: actionIdOf(body) }, options);
        watched(seat, id);
        return { game };
      })
    },
    // POST ?seat= { color }
    color: {
      POST: (req: NextRequest) => run(async () => {
        const seat = await writer(req);
        const body = await readJson(req);
        setColor(seat, body.color);
        return dashboard(seat);
      })
    },
    // POST ?seat= { mark: 'circle' | 'cross' }
    mark: {
      POST: (req: NextRequest) => run(async () => {
        const seat = await writer(req);
        const body = await readJson(req);
        setMark(seat, body.mark);
        return dashboard(seat);
      })
    },
    // POST ?seat= { on: boolean }: this player's Punktid notifications.
    notices: {
      POST: (req: NextRequest) => run(async () => {
        const seat = await writer(req);
        const body = await readJson(req);
        if (typeof body.on !== 'boolean') throw invalid('Ütle, kas Punktide teavitused on sees.');
        setPunktidNotices(seat, body.on);
        return dashboard(seat);
      })
    }
  };
}

export const punktidHandlers = handlersFor('parent');
export const childPunktidHandlers = handlersFor('child');

// The red dots. GET /api/punktid/waiting?seat=kaspar: that child's own count,
// and whether Punktid is open to the children at all (the button hides when
// it is not). GET /api/parent/punktid/waiting: everyone's, for the Henrik and
// Eneli buttons, and the state of the switch.
export const punktidWaitingHandlers = {
  child: {
    GET: (req: NextRequest) => run(async (): Promise<ChildWaitingResponse> => {
      const seat = new URL(req.url).searchParams.get('seat');
      if (!isChildPunktidPlayer(seat)) throw new PunktidApiError('invalid_request', 'Vali, kes mängib.');
      if (!isPunktidOpenForChildren()) return { open: false, count: 0 };
      return { open: true, count: waitingCounts()[seat] };
    })
  },
  parent: {
    GET: () => run(async (): Promise<ParentWaitingResponse> => {
      await requireParentSession();
      return { counts: waitingCounts(), childrenOpen: isPunktidOpenForChildren() };
    })
  }
};

// POST /api/parent/punktid/children { open: boolean }: the parent shows
// Punktid to the children or hides it again. Games in progress stay.
export const punktidChildrenOpenHandlers = {
  POST: (req: NextRequest) => run(async (): Promise<ChildrenOpenResponse> => {
    await requireParentSession();
    const body = await readJson(req);
    if (typeof body.open !== 'boolean') throw invalid('Ütle, kas Punktid on lastele lahti.');
    setPunktidOpenForChildren(body.open);
    return { childrenOpen: isPunktidOpenForChildren() };
  })
};
