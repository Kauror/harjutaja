import { type Migration } from '@/lib/migrations/helpers';
import { replay, type PunktidMove, type RecordedMove, type Seat } from '@/lib/punktid/engine';

// Punktid grows from 45 × 45 to 60 × 60 (KO 20.12). New games start at 60
// (PUNKTID_SIZE); this moves the RUNNING games to 60 as well, so nobody has
// to finish an old game first. Finished games keep their size.
//
// Why a running game can grow: the new rows and columns are added on the
// right and at the bottom, so no move's x, y changes. The board edge is not
// a wall: the edge flood reaches every point of the old edge that is not a
// wall dot either way (on the bigger board through the new empty points), so
// every move encloses and captures exactly what it did on the smaller board.
// Each game is replayed at 60 and checked against its stored scores, turn
// and move count before it is changed; a game that does not match (none is
// expected) stays at its old size.
const FROM = 45;
const TO = 60;

type Row = { id: string; target: number | null; turn: Seat; moveCount: number; score0: number; score1: number; passesInRow: number };

export const migration: Migration = {
  id: 32,
  name: 'punktid_board_60',
  checksumSource: 'punktid_board_60:v1:2026-12-20',
  up: (connection) => {
    const games = connection.prepare(`SELECT id, target, turn, moveCount, score0, score1, passesInRow FROM punktid_games WHERE status = 'running' AND size = ?`).all(FROM) as Row[];
    const movesOf = connection.prepare('SELECT seat, kind, x, y FROM punktid_moves WHERE gameId = ? ORDER BY moveNo');
    const update = connection.prepare('UPDATE punktid_games SET size = ?, positionJson = ? WHERE id = ? AND status = \'running\' AND size = ?');
    for (const game of games) {
      const rows = movesOf.all(game.id) as Array<{ seat: Seat; kind: PunktidMove['kind']; x: number | null; y: number | null }>;
      const moves: RecordedMove[] = rows.map((row) => ({ seat: row.seat, move: row.kind === 'dot' ? { kind: 'dot', x: row.x!, y: row.y! } : { kind: row.kind } as PunktidMove }));
      let position;
      try {
        position = replay(moves, { size: TO, target: game.target });
      } catch {
        continue;
      }
      const same = position.result === null
        && position.moveCount === game.moveCount
        && position.turn === game.turn
        && position.passesInRow === game.passesInRow
        && position.scores[0] === game.score0
        && position.scores[1] === game.score1;
      if (!same) continue;
      const stored = { cells: position.cells, captures: position.captures, lastDot: position.lastDot };
      update.run(TO, JSON.stringify(stored), game.id, FROM);
    }
  }
};
