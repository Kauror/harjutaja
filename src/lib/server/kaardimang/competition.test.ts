import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import db, { runMigrations } from '@/lib/db';
import { type RoundState } from '@/lib/kaardimang/engine';
import {
  activeCompetition,
  cancelCompetition,
  competitionHistory,
  competitionView,
  createCompetition,
  deleteCompetition,
  endCompetitionNow,
  extendCompetition,
  markNoticeSeen,
  medalsOf,
  pendingNotices,
  playerLevel,
  setPlayerLevel,
  standingsFor
} from '@/lib/server/kaardimang/competition';
import { answer as answerWithToken, competitionSummaryFor, getOverview, getRound, markShown, optionTokenForTests, startRound, type KaardimangContext } from '@/lib/server/kaardimang/rounds';

// Button answers go in as the round's opaque option tokens (B5); these tests
// name the place, so translate it the way the client's button would.
function answer(context: KaardimangContext, roundId: string, input: Parameters<typeof answerWithToken>[2]) {
  const answerId = typeof input.questionIndex === 'number' && typeof input.answerId === 'string'
    ? optionTokenForTests(roundId, input.questionIndex, input.answerId)
    : input.answerId;
  return answerWithToken(context, roundId, { ...input, answerId });
}
import { getBalance } from '@/lib/tasks';

// The family competition on a real (test) database: counted rounds, points,
// learned places, prizes and the competition's life cycle (backlog KM-02).

const as = (learner: 'kaspar' | 'janne' | 'eneli' | 'henrik'): KaardimangContext => ({ scope: learner === 'eneli' || learner === 'henrik' ? 'parent' : 'child', learner });
let counter = 0;
const aid = () => `comp-action-${++counter}-xx`;
const frozen = (roundId: string) => JSON.parse((db.prepare('SELECT stateJson FROM kaardimang_rounds WHERE id = ?').get(roundId) as { stateJson: string }).stateJson) as RoundState;

function at(iso: string) {
  vi.setSystemTime(new Date(iso));
}

// Answers every question; `wrongFirst` of them get one wrong answer first.
function play(context: KaardimangContext, roundId: string, options: { wrongFirst?: number; secondsEach?: number } = {}) {
  let wrongLeft = options.wrongFirst ?? 0;
  for (;;) {
    const view = getRound(context, roundId);
    if (view.status !== 'active') return view;
    const index = view.cursor;
    markShown(context, roundId, index);
    if (options.secondsEach) vi.setSystemTime(new Date(Date.now() + options.secondsEach * 1000));
    const question = frozen(roundId).questions[index];
    if (wrongLeft-- > 0) {
      const wrong = question.options ? question.options.find((option) => option.id !== question.answerId)!.id : (question.answerId === 'ee-harju' ? 'ee-tartu' : 'ee-harju');
      answer(context, roundId, { actionId: aid(), revision: getRound(context, roundId).revision, questionIndex: index, answerId: wrong });
    }
    answer(context, roundId, { actionId: aid(), revision: getRound(context, roundId).revision, questionIndex: index, answerId: question.answerId });
  }
}

function start(context: KaardimangContext, viewId = 'estonia') {
  return startRound(context, { actionId: aid(), viewId, setId: null, level: 'explorer' });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-10-23T09:00:00.000Z');
  db.pragma('foreign_keys = OFF');
  db.exec(`
    DELETE FROM kaardimang_points; DELETE FROM kaardimang_awards; DELETE FROM kaardimang_competitions; DELETE FROM kaardimang_notices;
    DELETE FROM kaardimang_rounds; DELETE FROM kaardimang_target_stats; DELETE FROM kaardimang_player_settings;
    DELETE FROM point_ledger;
  `);
  db.pragma('foreign_keys = ON');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Kaardimäng family competition', () => {
  it('lets the parent open one competition at a time, on chosen maps, for a number of days', () => {
    const created = createCompetition({ title: 'Eesti nädal', views: ['estonia'], days: 7 });
    expect(created).toMatchObject({ title: 'Eesti nädal', views: ['estonia'], startDate: '2026-10-23', endDate: '2026-10-29', rewards: [20, 10, 5], status: 'active' });
    expect(() => createCompetition({ title: 'Teine', views: ['estonia'], days: 3 })).toThrow('Üks võistlus juba käib');
    expect(() => createCompetition({ title: '', views: ['estonia'], days: 3 })).toThrow();
  });

  it('plays each player at the level the parent set', () => {
    expect([playerLevel('janne'), playerLevel('kaspar'), playerLevel('henrik')]).toEqual(['explorer', 'traveler', 'geographer']);
    setPlayerLevel('kaspar', 'geographer');
    const round = start(as('kaspar'));
    expect(round.level).toBe('geographer');
    expect(getOverview(as('kaspar')).level).toBe('geographer');
  });

  it('counts only the first three rounds of a day on a competition map', () => {
    createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    const counted = [start(as('janne')), start(as('janne')), start(as('janne'))];
    expect(counted.every((round) => round.competition?.title === 'Eesti')).toBe(true);
    expect(start(as('janne')).competition).toBeNull();
    // Other maps are closed while it runs (Henrik, 23.10).
    expect(() => start(as('janne'), 'europe-baltics')).toThrow('Võistluse ajal on lahti ainult võistluse kaardid.');
    expect(getOverview(as('janne')).competition?.countedLeftToday).toBe(0);
    at('2026-10-24T09:00:00.000Z');
    expect(getOverview(as('janne')).competition?.countedLeftToday).toBe(3);
    expect(start(as('janne')).competition).not.toBeNull();
  });

  it('scores new places 3, after the hint 1, and a quick answer +1; practice scores nothing', () => {
    const competition = createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    const round = start(as('janne'));
    const total = round.total;
    play(as('janne'), round.roundId, { wrongFirst: 1, secondsEach: 30 });
    const points = db.prepare('SELECT points, speedBonus FROM kaardimang_points WHERE roundId = ? ORDER BY questionIndex').all(round.roundId) as Array<{ points: number; speedBonus: number }>;
    expect(points).toHaveLength(total);
    expect(points[0]).toEqual({ points: 1, speedBonus: 0 });
    // Avastaja asks six counties, some twice: a repeat is "learning" (2), a new one 3; 30 s is too slow for a bonus.
    expect(points.slice(1).every((row) => (row.points === 3 || row.points === 2) && row.speedBonus === 0)).toBe(true);
    const fast = start(as('henrik'));
    setPlayerLevel('henrik', 'geographer');
    play(as('henrik'), fast.roundId, { secondsEach: 3 });
    const henrik = db.prepare('SELECT SUM(speedBonus) AS bonus, COUNT(*) AS n FROM kaardimang_points WHERE roundId = ?').get(fast.roundId) as { bonus: number; n: number };
    expect(henrik.bonus).toBe(henrik.n);
    // Practice: Kaspar's fourth round of the day on the competition map scores nothing.
    start(as('kaspar')); start(as('kaspar')); start(as('kaspar'));
    const practice = start(as('kaspar'));
    expect(practice.competition).toBeNull();
    play(as('kaspar'), practice.roundId);
    expect(standingsFor(competition.id).find((row) => row.player === 'kaspar')!.points).toBe(0);
  });

  it('learns a place on its second day of first-try answers, and scores a learned place 1', () => {
    createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    play(as('janne'), start(as('janne')).roundId);
    expect((db.prepare("SELECT COUNT(*) AS n FROM kaardimang_target_stats WHERE learner = 'janne' AND learnedAt IS NOT NULL").get() as { n: number }).n).toBe(0);
    at('2026-10-24T09:00:00.000Z');
    const second = start(as('janne'));
    play(as('janne'), second.roundId);
    const rows = db.prepare('SELECT targetKey, points, newlyLearned FROM kaardimang_points WHERE roundId = ?').all(second.roundId) as Array<{ targetKey: string; points: number; newlyLearned: number }>;
    expect(rows.some((row) => row.newlyLearned === 1)).toBe(true);
    expect(standingsFor(activeCompetition()!.id).find((row) => row.player === 'janne')!.learnedTotal).toBeGreaterThan(0);
    at('2026-10-25T09:00:00.000Z');
    const third = start(as('janne'));
    play(as('janne'), third.roundId);
    const learnedKeys = new Set((db.prepare("SELECT targetKey FROM kaardimang_target_stats WHERE learner = 'janne' AND learnedAt < '2026-10-25'").all() as Array<{ targetKey: string }>).map((row) => row.targetKey));
    const scores = db.prepare('SELECT targetKey, points FROM kaardimang_points WHERE roundId = ?').all(third.roundId) as Array<{ targetKey: string; points: number }>;
    expect(scores.filter((row) => learnedKeys.has(row.targetKey)).every((row) => row.points === 1)).toBe(true);
  });

  it('pays the children their place\'s stars when it ends; a parent on the podium gets a medal only', () => {
    const competition = createCompetition({ title: 'Eesti', views: ['estonia'], days: 2, rewards: [20, 10, 5] });
    play(as('henrik'), start(as('henrik')).roundId, { secondsEach: 2 });
    play(as('kaspar'), start(as('kaspar')).roundId, { secondsEach: 2 });
    play(as('janne'), start(as('janne')).roundId, { wrongFirst: 3, secondsEach: 40 });
    const table = standingsFor(competition.id).filter((row) => row.points > 0);
    expect(table.map((row) => row.player)).toEqual(expect.arrayContaining(['henrik', 'kaspar', 'janne']));
    // It ends by itself after its last day: the next read settles it once.
    at('2026-10-25T06:00:00.000Z');
    expect(activeCompetition()).toBeNull();
    expect(activeCompetition()).toBeNull();
    const medals = Object.fromEntries((['kaspar', 'janne', 'henrik'] as const).map((player) => [player, medalsOf(player)]));
    for (const row of table) {
      expect(medals[row.player as 'kaspar'][0]?.place, row.player).toBe(row.rank);
    }
    const prizeOf = (player: 'kaspar' | 'janne') => (db.prepare("SELECT COALESCE(SUM(amount), 0) AS sum FROM point_ledger WHERE learner = ? AND source = 'kaardimang_prize'").get(player) as { sum: number }).sum;
    const rank = (player: string) => table.find((row) => row.player === player)!.rank;
    expect(prizeOf('kaspar')).toBe([20, 10, 5][rank('kaspar') - 1]);
    expect(prizeOf('janne')).toBe([20, 10, 5][rank('janne') - 1] ?? 0);
    expect(medalsOf('henrik')[0].stars).toBe(0);
    expect(getBalance('kaspar')).toBe(prizeOf('kaspar'));
  });

  it('can be ended early or extended while it runs', () => {
    const competition = createCompetition({ title: 'Eesti', views: ['estonia'], days: 3 });
    expect(extendCompetition(competition.id, 4).endDate).toBe('2026-10-29');
    play(as('kaspar'), start(as('kaspar')).roundId);
    const ended = endCompetitionNow(competition.id);
    expect(ended.status).toBe('ended');
    expect(medalsOf('kaspar')[0]).toMatchObject({ place: 1, stars: 20 });
    expect(() => endCompetitionNow(competition.id)).toThrow('Seda võistlust ei käi.');
    expect((db.prepare("SELECT COUNT(*) AS n FROM point_ledger WHERE source = 'kaardimang_prize'").get() as { n: number }).n).toBe(1);
  });

  it('builds the player, parent and history views of a competition from one view', () => {
    const competition = createCompetition({ title: 'Eesti', views: ['estonia'], days: 3 });
    play(as('kaspar'), start(as('kaspar')).roundId);
    const row = () => db.prepare('SELECT * FROM kaardimang_competitions WHERE id = ?').get(competition.id) as Parameters<typeof competitionView>[0];
    const { daysLeftEt, countedLeftToday, ...overviewBase } = getOverview(as('kaspar')).competition!;
    expect(overviewBase).toEqual(competitionView(row()));
    expect(countedLeftToday).toBe(2);
    expect(competitionSummaryFor(competition.id)).toEqual({ ...competitionView(row()), daysLeftEt, countedLeftToday: null });
    endCompetitionNow(competition.id);
    // Ended: the frozen table, even after its rounds change.
    const frozenTable = competitionView(row()).standings;
    db.prepare('DELETE FROM kaardimang_points').run();
    expect(competitionSummaryFor(competition.id).standings).toEqual(frozenTable);
    expect(competitionHistory()[0]).toEqual(competitionView(row()));
  });
});

describe('Kaardimäng one-shot notices', () => {
  it('announces the results once per player after the competition ends, each with their own place and stars', () => {
    const competition = createCompetition({ title: 'Eesti', views: ['estonia'], days: 7, rewards: [20, 10, 5] });
    play(as('kaspar'), start(as('kaspar')).roundId, { secondsEach: 2 });
    play(as('janne'), start(as('janne')).roundId, { wrongFirst: 3, secondsEach: 40 });
    // Nothing while it runs with days to spare.
    expect(pendingNotices('kaspar')).toEqual([]);
    // It ends by itself after 29.10; the next read announces it.
    at('2026-10-30T06:00:00.000Z');
    expect(pendingNotices('kaspar')).toEqual([expect.objectContaining({ kind: 'results', competitionId: competition.id, title: 'Eesti', endDate: '2026-10-29', me: { rank: 1, points: expect.any(Number), stars: 20 } })]);
    expect(pendingNotices('janne')[0]).toMatchObject({ kind: 'results', me: { rank: 2, stars: 10 } });
    expect(pendingNotices('henrik')[0]).toMatchObject({ kind: 'results', me: { points: 0, stars: 0 } });
    expect((pendingNotices('henrik')[0] as { standings: unknown[] }).standings).toHaveLength(4);
    expect(getOverview(as('kaspar')).notices).toHaveLength(1);
    expect(getOverview({ scope: 'preview', learner: 'preview' }).notices).toEqual([]);

    // Closing it is per player and final; closing again is harmless.
    markNoticeSeen('kaspar', competition.id, 'results');
    markNoticeSeen('kaspar', competition.id, 'results');
    expect(pendingNotices('kaspar')).toEqual([]);
    expect(pendingNotices('janne')).toHaveLength(1);
    expect(() => markNoticeSeen('kaspar', competition.id, 'later')).toThrow('Sellist teadet ei ole.');
    expect(() => markNoticeSeen('kaspar', 999, 'results')).toThrow('Seda võistlust ei ole.');

    // A new competition already in its last days: the results come first, then the reminder.
    const next = createCompetition({ title: 'Maailm', views: ['world'], days: 2 });
    expect(pendingNotices('janne').map((notice) => notice.kind)).toEqual(['results', 'last_days']);
    expect(pendingNotices('janne')[1]).toMatchObject({ competitionId: next.id, daysLeftEt: 'veel 1 päev' });
    // An empty competition ending later does not hide the real results...
    at('2026-11-01T06:00:00.000Z');
    expect(pendingNotices('janne')).toEqual([expect.objectContaining({ kind: 'results', competitionId: competition.id })]);
    // ...but two weeks after the end they are old news.
    at('2026-11-14T06:00:00.000Z');
    expect(pendingNotices('janne')).toEqual([]);
  });

  it('announces nothing for a cancelled competition', () => {
    const competition = createCompetition({ title: 'Katki', views: ['estonia'], days: 7 });
    play(as('kaspar'), start(as('kaspar')).roundId);
    cancelCompetition(competition.id);
    expect(pendingNotices('kaspar')).toEqual([]);
    expect(pendingNotices('janne')).toEqual([]);
  });

  it('reminds every player once when two days are left, and again after an extension brings new last days', () => {
    const competition = createCompetition({ title: 'Eesti', views: ['estonia'], days: 5 });
    expect(pendingNotices('kaspar')).toEqual([]);
    at('2026-10-24T09:00:00.000Z');
    expect(pendingNotices('kaspar')).toEqual([]);
    at('2026-10-25T09:00:00.000Z');
    expect(pendingNotices('kaspar')).toEqual([expect.objectContaining({ kind: 'last_days', competitionId: competition.id, title: 'Eesti', endDate: '2026-10-27', daysLeftEt: 'veel 2 päeva', me: { rank: 1, points: 0 } })]);
    expect(pendingNotices('eneli')).toHaveLength(1);
    expect(getOverview(as('henrik')).notices).toHaveLength(1);
    expect(getOverview({ scope: 'preview', learner: 'preview' }).notices).toEqual([]);

    markNoticeSeen('kaspar', competition.id, 'last_days');
    expect(pendingNotices('kaspar')).toEqual([]);
    at('2026-10-27T09:00:00.000Z');
    expect(pendingNotices('kaspar')).toEqual([]);
    expect(pendingNotices('eneli')[0]).toMatchObject({ kind: 'last_days', daysLeftEt: 'täna viimane päev' });

    // Extended by five days: quiet again, then the reminder returns for its new last days.
    extendCompetition(competition.id, 5);
    expect(pendingNotices('eneli')).toEqual([]);
    at('2026-10-30T09:00:00.000Z');
    expect(pendingNotices('kaspar')).toEqual([expect.objectContaining({ kind: 'last_days', endDate: '2026-11-01', daysLeftEt: 'veel 2 päeva' })]);
    expect(pendingNotices('eneli')).toHaveLength(1);

    // Deleting the competition takes its notices with it.
    deleteCompetition(competition.id);
    expect(db.prepare('SELECT COUNT(*) AS n FROM kaardimang_notices').get()).toEqual({ n: 0 });
  });

  it('migration 16 adds the notices table, one row per competition, player and kind', () => {
    const connection = new Database(':memory:');
    runMigrations(connection, 15);
    expect(() => connection.prepare('SELECT 1 FROM kaardimang_notices').get()).toThrow();
    runMigrations(connection);
    const insert = (kind: string) => connection.prepare("INSERT INTO kaardimang_notices (competitionId, player, kind, seenAt) VALUES (1, 'kaspar', ?, 't')").run(kind);
    insert('results');
    expect(() => insert('results')).toThrow();
    expect(() => insert('other')).toThrow();
    insert('last_days');
    expect(connection.prepare('SELECT COUNT(*) AS n FROM kaardimang_notices').get()).toEqual({ n: 2 });
    connection.close();
  });
});

describe('migration 14', () => {
  it('copies every map-game round and statistic from before, and lets Eneli and Henrik play', () => {
    const connection = new Database(':memory:');
    runMigrations(connection, 13);
    connection.prepare(`INSERT INTO kaardimang_rounds (id, learner, viewId, level, dataVersion, status, stateJson, startActionId, correct, total, startedAt, updatedAt, completedAt)
      VALUES ('km_old', 'preview', 'europe-baltics', 'traveler', '2026-10-17.1', 'completed', '{"x":1}', 'a1', 6, 8, '2026-10-18T10:00:00Z', '2026-10-18T10:05:00Z', '2026-10-18T10:05:00Z')`).run();
    connection.prepare(`INSERT INTO kaardimang_target_stats (learner, targetKey, seen, firstTryCorrect, missCount, lastSeenAt, lastMissedAt)
      VALUES ('preview', 'country:EST', 4, 3, 1, '2026-10-18T10:05:00Z', '2026-10-18T10:01:00Z')`).run();
    runMigrations(connection);
    expect(connection.prepare("SELECT id, learner, viewId, correct, total, stateJson, completedAt, competitionId FROM kaardimang_rounds").all()).toEqual([
      { id: 'km_old', learner: 'preview', viewId: 'europe-baltics', correct: 6, total: 8, stateJson: '{"x":1}', completedAt: '2026-10-18T10:05:00Z', competitionId: null }
    ]);
    expect(connection.prepare("SELECT learner, targetKey, seen, firstTryCorrect, missCount, firstTryDays, learnedAt FROM kaardimang_target_stats").all()).toEqual([
      { learner: 'preview', targetKey: 'country:EST', seen: 4, firstTryCorrect: 3, missCount: 1, firstTryDays: 0, learnedAt: null }
    ]);
    const insert = (id: string, learner: string) => connection.prepare(`INSERT INTO kaardimang_rounds (id, learner, viewId, level, dataVersion, status, stateJson, startActionId, total, startedAt, updatedAt)
      VALUES (?, ?, 'estonia', 'explorer', 'v', 'completed', '{}', ?, 8, 't', 't')`).run(id, learner, id);
    insert('km_eneli', 'eneli');
    insert('km_henrik', 'henrik');
    expect(() => insert('km_stranger', 'stranger')).toThrow();
    // One open round per player still holds.
    connection.prepare("UPDATE kaardimang_rounds SET status = 'active' WHERE id = 'km_eneli'").run();
    expect(() => connection.prepare("INSERT INTO kaardimang_rounds (id, learner, viewId, level, dataVersion, status, stateJson, startActionId, total, startedAt, updatedAt) VALUES ('km_k2', 'eneli', 'estonia', 'explorer', 'v', 'active', '{}', 'k2', 8, 't', 't')").run()).toThrow();
    connection.close();
  });
});

describe('maps during a competition', () => {
  it('opens only the competition maps for players, every map without one, and every map in the preview', () => {
    expect(start(as('kaspar'), 'europe-baltics').viewId).toBe('europe-baltics');
    createCompetition({ title: 'Baltikum', views: ['europe-baltics'], days: 3 });
    expect(() => start(as('eneli'), 'estonia')).toThrow('Võistluse ajal on lahti ainult võistluse kaardid.');
    expect(start(as('eneli'), 'europe-baltics').competition).not.toBeNull();
    expect(startRound({ scope: 'preview', learner: 'preview' }, { actionId: aid(), viewId: 'africa', setId: null, level: 'explorer' }).viewId).toBe('africa');
  });
});

describe('cancelling a competition (Henrik, 23.10)', () => {
  it('cancels without prizes: no stars, no medals, the table kept as cancelled', () => {
    const competition = createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    play(as('kaspar'), start(as('kaspar')).roundId);
    const cancelled = cancelCompetition(competition.id);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.standings.find((row) => row.player === 'kaspar')!.points).toBeGreaterThan(0);
    expect(medalsOf('kaspar')).toEqual([]);
    expect((db.prepare("SELECT COUNT(*) AS n FROM point_ledger WHERE source = 'kaardimang_prize'").get() as { n: number }).n).toBe(0);
    expect(activeCompetition()).toBeNull();
    // A new one can start right away, and the maps are open again.
    expect(start(as('kaspar'), 'europe-baltics').viewId).toBe('europe-baltics');
    expect(competitionHistory().map((item) => item.status)).toEqual(['cancelled']);
  });

  it('deletes fully: points and table gone, rounds kept as practice, learned places kept', () => {
    const competition = createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    const round = start(as('janne'));
    play(as('janne'), round.roundId);
    const seen = (db.prepare("SELECT COUNT(*) AS n FROM kaardimang_target_stats WHERE learner = 'janne'").get() as { n: number }).n;
    deleteCompetition(competition.id);
    expect(competitionHistory()).toEqual([]);
    expect((db.prepare('SELECT COUNT(*) AS n FROM kaardimang_points').get() as { n: number }).n).toBe(0);
    expect(getRound(as('janne'), round.roundId)).toMatchObject({ status: 'completed', competition: null });
    expect((db.prepare("SELECT COUNT(*) AS n FROM kaardimang_target_stats WHERE learner = 'janne'").get() as { n: number }).n).toBe(seen);
  });

  it('cannot delete a competition that already paid its prizes', () => {
    const competition = createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    play(as('kaspar'), start(as('kaspar')).roundId);
    endCompetitionNow(competition.id);
    expect(() => deleteCompetition(competition.id)).toThrow('Lõppenud võistlust ei saa kustutada');
  });

  it('migration 15 keeps every competition and allows the cancelled status', () => {
    const connection = new Database(':memory:');
    runMigrations(connection, 14);
    connection.prepare(`INSERT INTO kaardimang_competitions (title, viewsJson, startDate, endDate, rewardsJson, status, createdAt, endedAt, resultsJson)
      VALUES ('Vana', '["estonia"]', '2026-10-01', '2026-10-07', '[20,10,5]', 'ended', 't', 't', '[]')`).run();
    runMigrations(connection);
    expect(connection.prepare('SELECT id, title, status, resultsJson FROM kaardimang_competitions').all()).toEqual([{ id: 1, title: 'Vana', status: 'ended', resultsJson: '[]' }]);
    connection.prepare("UPDATE kaardimang_competitions SET status = 'cancelled' WHERE id = 1").run();
    expect(() => connection.prepare("UPDATE kaardimang_competitions SET status = 'paused' WHERE id = 1").run()).toThrow();
    connection.close();
  });
});

// Audit 4.12 #13: a counted round's speed clock is the server's. It hands out
// one question at a time and starts the clock as it does, so devtools can
// neither read the next question early nor start its clock late.
describe('server-timed competition questions', () => {
  const janne = as('janne');
  const later = (seconds: number) => vi.setSystemTime(new Date(Date.now() + seconds * 1000));
  const rightAnswer = (roundId: string, index: number) => frozen(roundId).questions[index].answerId;
  const answerNow = (roundId: string, index: number) => answer(janne, roundId, { actionId: aid(), revision: getRound(janne, roundId).revision, questionIndex: index, answerId: rightAnswer(roundId, index) });
  const bonusOf = (roundId: string, index: number) => (db.prepare('SELECT speedBonus FROM kaardimang_points WHERE roundId = ? AND questionIndex = ?').get(roundId, index) as { speedBonus: number }).speedBonus;
  const errorCode = (fn: () => unknown) => {
    try {
      fn();
    } catch (error) {
      return (error as { code?: string }).code;
    }
    return null;
  };

  it('sends a counted round without its questions; practice and the preview still get all of them', () => {
    createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    const counted = start(janne);
    expect(counted.competition).not.toBeNull();
    expect(counted.total).toBeGreaterThanOrEqual(6);
    expect(counted.questions).toEqual([]);
    expect(frozen(counted.roundId).serverTimed).toBe(true);
    start(janne); start(janne);
    const practice = start(janne);
    expect(practice.competition).toBeNull();
    expect(practice.questions).toHaveLength(practice.total);
    expect(frozen(practice.roundId).serverTimed).toBeUndefined();
    const preview = startRound({ scope: 'preview', learner: 'preview' }, { actionId: aid(), viewId: 'estonia', setId: null, level: 'explorer' });
    expect(preview.questions).toHaveLength(preview.total);
  });

  it('hands out the current question on …/shown only, never one ahead, and a repeat changes nothing', () => {
    createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    const round = start(janne);
    // Asking for a later question (an early /shown) neither reveals it nor starts its clock.
    expect(markShown(janne, round.roundId, 1).round.questions).toEqual([]);
    expect(frozen(round.roundId).states[1].shownAt).toBeUndefined();
    const first = markShown(janne, round.roundId, 0).round;
    expect(first.questions).toHaveLength(1);
    expect(first.questions[0].prompt).toBe(frozen(round.roundId).questions[0].prompt);
    expect(first.questions[0].correctId).toBeNull();
    const shownAt = frozen(round.roundId).states[0].shownAt;
    later(5);
    markShown(janne, round.roundId, 0);
    expect(frozen(round.roundId).states[0].shownAt).toBe(shownAt);
    // Getting the round again shows the same, still nothing ahead.
    expect(getRound(janne, round.roundId).questions).toHaveLength(1);
    // After the answer: the answered question and nothing more until the next /shown.
    const answered = answerNow(round.roundId, 0).round;
    expect(answered.questions).toHaveLength(1);
    expect(answered.questions[0].state.resolved).toBe('correct');
    expect(markShown(janne, round.roundId, 1).round.questions).toHaveLength(2);
  });

  it('refuses an answer to a question not handed out yet', () => {
    createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    const round = start(janne);
    expect(errorCode(() => answerNow(round.roundId, 0))).toBe('not_current_question');
    expect(db.prepare('SELECT COUNT(*) AS n FROM kaardimang_points WHERE roundId = ?').get(round.roundId)).toEqual({ n: 0 });
  });

  it('a late /shown cannot shorten the clock: it runs from the first hand-out', () => {
    createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    const round = start(janne);
    markShown(janne, round.roundId, 0);
    // Devtools sit on the question for 30 s, then send /shown again right before answering.
    later(30);
    markShown(janne, round.roundId, 0);
    later(1);
    answerNow(round.roundId, 0);
    expect(bonusOf(round.roundId, 0)).toBe(0);
  });

  it('times each question from its own hand-out, not from the previous answer', () => {
    createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    const round = start(janne);
    markShown(janne, round.roundId, 0);
    later(3);
    answerNow(round.roundId, 0);
    expect(bonusOf(round.roundId, 0)).toBe(1);
    // A long look at the feedback before "Järgmine" does not count against the next question…
    later(60);
    markShown(janne, round.roundId, 1);
    later(4);
    answerNow(round.roundId, 1);
    expect(bonusOf(round.roundId, 1)).toBe(1);
    // …and an early /shown for the next one (sent with the answer) only starts its clock early.
    markShown(janne, round.roundId, 2);
    later(25);
    answerNow(round.roundId, 2);
    expect(bonusOf(round.roundId, 2)).toBe(0);
  });

  it('finishes a counted round started before the change the old way: all questions sent, the client\'s mark times them', () => {
    createCompetition({ title: 'Eesti', views: ['estonia'], days: 7 });
    const round = start(janne);
    const state = frozen(round.roundId);
    delete state.serverTimed;
    db.prepare('UPDATE kaardimang_rounds SET stateJson = ? WHERE id = ?').run(JSON.stringify(state), round.roundId);
    const view = getRound(janne, round.roundId);
    expect(view.questions).toHaveLength(view.total);
    // No /shown at all: timed from the round's start, as before.
    later(2);
    answerNow(round.roundId, 0);
    expect(bonusOf(round.roundId, 0)).toBe(1);
    const done = play(janne, round.roundId, { secondsEach: 3 });
    expect(done.status).toBe('completed');
    expect(done.questions).toHaveLength(done.total);
  });
});
