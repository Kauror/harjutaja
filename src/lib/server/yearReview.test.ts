import { beforeEach, describe, expect, it } from 'vitest';
import db from '@/lib/db';
import { getYearReview, markYearReviewOpened, setYearReviewOn, yearReviewNotice, yearReviewSwitches } from '@/lib/server/yearReview';

const TODAY = '2026-12-31';

function attempt(date: string, options: { learner?: string; score?: number; category?: string; topic?: string } = {}) {
  const { learner = 'kaspar', score = 10, category = 'Korrutamine', topic = 'korrutamine' } = options;
  db.prepare(`
    INSERT INTO attempts (createdAt, category, difficulty, questionCount, score, elapsedSeconds, questions, learner, subject, topic)
    VALUES (?, ?, 'x', 10, ?, 60, '[]', ?, 'matemaatika', ?)
  `).run(`${date}T12:00:00.000Z`, category, score, learner, topic);
}

function stars(source: string, amount: number, date = '2026-11-10') {
  db.prepare("INSERT INTO point_ledger (learner, amount, source, description, createdAt) VALUES ('kaspar', ?, ?, 'x', ?)").run(amount, source, `${date}T12:00:00.000Z`);
}

beforeEach(() => {
  db.exec("DELETE FROM attempts; DELETE FROM korrutusmang_facts; DELETE FROM point_ledger; DELETE FROM daily_leaderboard; DELETE FROM child_stickers; DELETE FROM trophy_adjustments; DELETE FROM parent_settings WHERE key LIKE 'year_review:%';");
});

describe('the year review switch', () => {
  it('is off until the parent turns it on, for that child only', () => {
    expect(yearReviewNotice('kaspar', TODAY)).toEqual({ open: false });
    setYearReviewOn('kaspar', true, TODAY);
    expect(yearReviewNotice('kaspar', TODAY)).toMatchObject({ open: true, year: 2026, seen: false, daysLeft: null });
    expect(yearReviewNotice('janne', TODAY)).toEqual({ open: false });
  });

  it('waits for the child, then stays seven days from the first opening', () => {
    setYearReviewOn('kaspar', true, TODAY);
    expect(yearReviewNotice('kaspar', '2027-01-20').open).toBe(true);
    expect(markYearReviewOpened('kaspar', '2027-01-02')).toMatchObject({ open: true, year: 2026, seen: true, daysLeft: 7 });
    markYearReviewOpened('kaspar', '2027-01-05'); // looking again does not restart it
    expect(yearReviewNotice('kaspar', '2027-01-08')).toMatchObject({ open: true, daysLeft: 1 });
    expect(yearReviewNotice('kaspar', '2027-01-09')).toEqual({ open: false });
    expect(yearReviewSwitches('2027-01-09').children.kaspar).toEqual({ on: false, firstOpened: null, lastDay: null });
  });

  it('can be shown again after the week, and is gone when switched off', () => {
    setYearReviewOn('kaspar', true, TODAY);
    markYearReviewOpened('kaspar', TODAY);
    setYearReviewOn('kaspar', true, '2027-01-15');
    expect(yearReviewNotice('kaspar', '2027-01-15')).toMatchObject({ open: true, seen: false });
    setYearReviewOn('kaspar', false, '2027-01-15');
    expect(yearReviewNotice('kaspar', '2027-01-15')).toEqual({ open: false });
    expect(markYearReviewOpened('kaspar', '2027-01-15')).toEqual({ open: false });
  });
});

describe('the year review numbers', () => {
  it('counts the facts of Korrutusmäng and the sums of Arvutusmäng apart', () => {
    const insert = db.prepare("INSERT INTO korrutusmang_facts (learner, factKey, a, b, op, seen, wrong, learntAt, lastSeenAt) VALUES ('janne', ?, ?, ?, ?, 6, 0, '2026-12-20T10:00:00.000Z', '2026-12-20')");
    insert.run('3x4', 3, 4, 'mul');
    insert.run('3+8', 3, 8, 'add');
    insert.run('9-2', 9, 2, 'sub');
    expect(getYearReview('janne', TODAY).games).toMatchObject({ facts: 1, sums: 2 });
  });

  it('counts only this child and this year, by Tallinn date', () => {
    attempt('2025-12-30');
    attempt('2026-10-05');
    attempt('2026-11-05', { score: 7 });
    attempt('2026-11-06');
    attempt('2026-11-06');
    attempt('2026-11-06', { learner: 'janne' });
    // 22:30 UTC on 31.12.2025 is already 2026 in Tallinn.
    db.prepare("UPDATE attempts SET createdAt = '2025-12-31T22:30:00.000Z' WHERE createdAt LIKE '2025-12-30%'").run();
    const review = getYearReview('kaspar', TODAY);
    expect(review).toMatchObject({ year: 2026, exercises: 5, questions: 50, correct: 47, bestDay: { date: '2026-11-06', exercises: 2 }, streak: { days: 2, from: '2026-11-05', to: '2026-11-06' } });
    expect(review.months[0]).toEqual({ month: 1, exercises: 1 });
    expect(review.months).toHaveLength(12);
    expect(review.months[10]).toEqual({ month: 11, exercises: 3 });
    expect(review.favourites).toHaveLength(1);
    expect(review.favourites[0].times).toBe(5);
    expect(review.family.exercises).toBe(6);
  });

  it('is the same review in January as on New Year’s Eve', () => {
    attempt('2026-12-31');
    attempt('2027-01-01');
    expect(getYearReview('kaspar', '2027-01-04')).toMatchObject({ year: 2026, exercises: 1 });
  });

  it('adds up earned stars without spending or gifts, netting corrections', () => {
    stars('reward_v2', 2);
    stars('reward_v2', -0.5);
    stars('real_world_task', 3);
    stars('manual_adjustment', 1);
    stars('manual_adjustment', -1);
    stars('point_gift', 5);
    stars('store_purchase', -4);
    stars('real_world_task', 9, '2025-05-05');
    expect(getYearReview('kaspar', TODAY)).toMatchObject({ stars: 5.5, tasks: 1 });
  });

  it('counts won days once they are over, with the parent’s corrections', () => {
    const day = db.prepare("INSERT INTO daily_leaderboard (date, kasparCount, janneCount, winner, updatedAt) VALUES (?, 1, 0, ?, 'x')");
    day.run('2026-12-01', 'kaspar');
    day.run('2026-12-02', 'janne');
    day.run('2026-12-31', 'kaspar');
    db.prepare("INSERT INTO trophy_adjustments (learner, month, amount, createdAt) VALUES ('kaspar', '2026-12', 2, '2026-12-05T10:00:00.000Z')").run();
    expect(getYearReview('kaspar', TODAY).trophies).toBe(3);
    expect(getYearReview('kaspar', '2027-01-01').trophies).toBe(4);
  });
});
