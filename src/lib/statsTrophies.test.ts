import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import db from '@/lib/db';
import { recordDailyLeaderboard } from '@/lib/leaderboard';
import { adjustTrophies, getMonthlyTrophies } from '@/lib/monthlyCompetition';
import { getStatsOverview } from '@/lib/stats';
import { getWeeklyDigest } from '@/lib/weeklyDigest';

// SRV-05: Statistika and the weekly digest count karikad from the same source
// as the dashboard and the monthly prize — the stored daily_leaderboard winner,
// the same eligibility filter, final days only, plus parent adjustments.

const TODAY = '2026-07-07';

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00.000Z`));
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  db.exec('DELETE FROM attempts; DELETE FROM daily_leaderboard; DELETE FROM trophy_adjustments;');
});

let seq = 0;
function attempt(learner: 'kaspar' | 'janne', date: string, status: 'eligible' | 'needs_review' | 'v1' = 'eligible', score = 8) {
  seq += 1;
  const v2 = status !== 'v1';
  db.prepare(`
    INSERT INTO attempts (createdAt, category, difficulty, questionCount, score, elapsedSeconds, questions, learner, subject, topic,
      protocolVersion, rewardSettlementStatus)
    VALUES (?, 'Korrutamine', 'Lihtne', 10, ?, 60, '[]', ?, 'matemaatika', 'korrutamine', ?, ?)
  `).run(`${date}T09:${String(seq % 60).padStart(2, '0')}:00.000Z`, score, learner, v2 ? 2 : 1, v2 ? status : 'eligible');
}

// The previous getStatsOverview, verbatim in its counting: every attempt, the
// winner recounted from the exercise counts, today's win included.
function legacyRecount(windowDays: number, today: string) {
  const days: Array<{ date: string; kaspar: { exercises: number; correct: number; questions: number }; janne: { exercises: number; correct: number; questions: number }; winner: string | null }> = [];
  const totals = { kaspar: { exercises: 0, correct: 0, questions: 0, trophies: 0, accuracyPercent: 0 }, janne: { exercises: 0, correct: 0, questions: 0, trophies: 0, accuracyPercent: 0 } };
  const rows = db.prepare('SELECT createdAt, learner, score, questionCount FROM attempts').all() as Array<{ createdAt: string; learner: 'kaspar' | 'janne'; score: number; questionCount: number }>;
  let maxExercisesInADay = 0;
  for (let offset = windowDays - 1; offset >= 0; offset--) {
    const cursor = new Date(`${today}T12:00:00Z`);
    cursor.setUTCDate(cursor.getUTCDate() - offset);
    const date = cursor.toISOString().slice(0, 10);
    const day = { date, kaspar: { exercises: 0, correct: 0, questions: 0 }, janne: { exercises: 0, correct: 0, questions: 0 }, winner: null as string | null };
    for (const row of rows) {
      if (new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Tallinn' }).format(new Date(row.createdAt)) !== date) continue;
      day[row.learner].exercises += 1;
      day[row.learner].correct += row.score;
      day[row.learner].questions += row.questionCount;
    }
    const { kaspar, janne } = day;
    day.winner = kaspar.exercises === 0 && janne.exercises === 0 ? null : kaspar.exercises === janne.exercises ? 'tie' : kaspar.exercises > janne.exercises ? 'kaspar' : 'janne';
    if (day.winner === 'kaspar' || day.winner === 'janne') totals[day.winner].trophies += 1;
    for (const learner of ['kaspar', 'janne'] as const) {
      totals[learner].exercises += day[learner].exercises;
      totals[learner].correct += day[learner].correct;
      totals[learner].questions += day[learner].questions;
    }
    maxExercisesInADay = Math.max(maxExercisesInADay, kaspar.exercises, janne.exercises);
    days.push(day);
  }
  for (const learner of ['kaspar', 'janne'] as const) {
    const total = totals[learner];
    total.accuracyPercent = total.questions > 0 ? Math.round((total.correct / total.questions) * 100) : 0;
  }
  return { days, totals, maxExercisesInADay };
}

function seedMonth() {
  attempt('kaspar', '2026-07-03');
  attempt('kaspar', '2026-07-03', 'v1');
  attempt('janne', '2026-07-03');
  // A tie once the held attempt is left out, as the trophies leave it out.
  attempt('kaspar', '2026-07-05');
  attempt('janne', '2026-07-05');
  attempt('kaspar', '2026-07-05', 'needs_review', 2);
  attempt('janne', '2026-07-06');
  // Today: Kaspar leads, but the day is not over.
  attempt('kaspar', TODAY);
  for (const date of ['2026-07-03', '2026-07-05', '2026-07-06', TODAY]) recordDailyLeaderboard(date);
  adjustTrophies('janne', 1, 'Aitas');
  adjustTrophies('kaspar', 2, 'Tubli');
}

describe('karikad in Statistika and the weekly digest', () => {
  it('equal the dashboard trophies for the same data, with a held attempt and an adjustment', () => {
    seedMonth();
    const monthly = { kaspar: getMonthlyTrophies('kaspar', TODAY), janne: getMonthlyTrophies('janne', TODAY) };
    expect(monthly).toEqual({ kaspar: 3, janne: 2 });

    const stats = getStatsOverview(30, TODAY);
    expect({ kaspar: stats.totals.kaspar.trophies, janne: stats.totals.janne.trophies }).toEqual(monthly);

    const digest = getWeeklyDigest(TODAY);
    expect({ kaspar: digest.learners.kaspar.trophies, janne: digest.learners.janne.trophies }).toEqual(monthly);
  });

  it('takes each day from the stored leaderboard and leaves held attempts out of every count', () => {
    seedMonth();
    const stats = getStatsOverview(7, TODAY);
    const day = (date: string) => stats.days.find((entry) => entry.date === date)!;
    expect(day('2026-07-05')).toMatchObject({ winner: 'tie', kaspar: { exercises: 1, correct: 8, questions: 10 } });
    expect(day('2026-07-03').winner).toBe('kaspar');
    expect(day('2026-07-04').winner).toBeNull();
    // Today's winner is shown, but its trophy only counts once the day is over.
    expect(day(TODAY)).toMatchObject({ winner: 'kaspar', kasparTrophiesToDate: 3, janneTrophiesToDate: 2 });
    expect(day('2026-07-06')).toMatchObject({ kasparTrophiesToDate: 1, janneTrophiesToDate: 1 });
    expect(stats.totals.kaspar.exercises).toBe(4);
  });

  it('follows a stored winner even where a recount would differ', () => {
    attempt('kaspar', '2026-07-03');
    recordDailyLeaderboard('2026-07-03');
    // A row the leaderboard has not been told about yet: the trophies do not
    // count it, so the statistics must not either.
    attempt('janne', '2026-07-03');
    attempt('janne', '2026-07-03');
    const stats = getStatsOverview(30, TODAY);
    expect(stats.days.find((entry) => entry.date === '2026-07-03')!.winner).toBe('kaspar');
    expect(stats.totals.kaspar.trophies).toBe(getMonthlyTrophies('kaspar', TODAY));
    expect(stats.totals.janne.trophies).toBe(getMonthlyTrophies('janne', TODAY));
  });

  // Differential: with no held attempts and no adjustments, everything matches
  // the previous recount exactly, except that today's still-open win is no
  // longer counted as a trophy (the one intended change besides the two above).
  it('matches the previous recount everywhere else', () => {
    let state = 7;
    const random = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
    const dates: string[] = [];
    for (let offset = 0; offset < 30; offset++) {
      const date = new Date(Date.UTC(2026, 5, 10 + offset)).toISOString().slice(0, 10);
      dates.push(date);
      for (const learner of ['kaspar', 'janne'] as const) {
        const count = Math.floor(random() * 4);
        for (let index = 0; index < count; index++) attempt(learner, date, random() < 0.3 ? 'v1' : 'eligible', Math.floor(random() * 11));
      }
    }
    for (const date of dates) recordDailyLeaderboard(date);

    const legacy = legacyRecount(30, TODAY);
    const current = getStatsOverview(30, TODAY);
    expect(current.days.map(({ date, kaspar, janne, winner }) => ({ date, kaspar, janne, winner })))
      .toEqual(legacy.days.map(({ date, kaspar, janne, winner }) => ({ date, kaspar, janne, winner })));
    expect(current.maxExercisesInADay).toBe(legacy.maxExercisesInADay);
    for (const learner of ['kaspar', 'janne'] as const) {
      expect(current.totals[learner].exercises).toBe(legacy.totals[learner].exercises);
      expect(current.totals[learner].accuracyPercent).toBe(legacy.totals[learner].accuracyPercent);
      const todayWin = legacy.days.at(-1)!.winner === learner ? 1 : 0;
      expect(current.totals[learner].trophies).toBe(legacy.totals[learner].trophies - todayWin);
    }
  });

  it('counts an attempt stamped in a non-Tallinn offset on its Tallinn day', () => {
    // 2026-07-05 03:30 in Tallinn, written at UTC-05:00 and at UTC-11:00.
    for (const createdAt of ['2026-07-04T19:30:00-05:00', '2026-07-04T13:30:00-11:00']) {
      db.prepare(`
        INSERT INTO attempts (createdAt, category, difficulty, questionCount, score, elapsedSeconds, questions, learner, subject, topic, protocolVersion, rewardSettlementStatus)
        VALUES (?, 'Korrutamine', 'Lihtne', 10, 8, 60, '[]', 'janne', 'matemaatika', 'korrutamine', 2, 'eligible')
      `).run(createdAt);
    }
    const stats = getStatsOverview(7, TODAY);
    expect(stats.days.find((entry) => entry.date === '2026-07-05')!.janne.exercises).toBe(2);
    expect(stats.days.find((entry) => entry.date === '2026-07-04')!.janne.exercises).toBe(0);
  });

  it('never shows a negative count after a removed trophy', () => {
    attempt('kaspar', '2026-07-03');
    recordDailyLeaderboard('2026-07-03');
    adjustTrophies('janne', -2, 'Viga');
    const stats = getStatsOverview(30, TODAY);
    expect(stats.totals.janne.trophies).toBe(0);
    expect(getMonthlyTrophies('janne', TODAY)).toBe(0);
    expect(stats.days.every((entry) => entry.janneTrophiesToDate >= 0)).toBe(true);
  });
});
