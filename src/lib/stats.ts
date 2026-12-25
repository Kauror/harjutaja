import db from '@/lib/db';
import { addAppDays, appDateRange, isoToAppDate, todayDateString } from '@/lib/appDate';
import { isJanneAttempt } from '@/lib/history';
import { appDayTextBracket, notDatePrefixed } from '@/lib/appDayWindow';
import { getLeaderboardHistory } from '@/lib/leaderboard';
import { sprintAttemptQualifies } from '@/lib/sprintReward';
import { type Learner } from '@/lib/tasks';

export type DailyWinner = Learner | 'tie' | null;

export type StatsChildDay = {
  exercises: number;
  correct: number;
  questions: number;
};

export type StatsDay = {
  date: string;
  kaspar: StatsChildDay;
  janne: StatsChildDay;
  winner: DailyWinner;
  kasparTrophiesToDate: number;
  janneTrophiesToDate: number;
};

export type StatsChildTotals = {
  exercises: number;
  accuracyPercent: number; // 0-100, 0 when no questions answered
  trophies: number;
};

export type StatsOverview = {
  from: string;
  to: string;
  days: StatsDay[];
  maxExercisesInADay: number;
  totals: Record<Learner, StatsChildTotals>;
};

type AttemptRow = {
  id: number;
  createdAt: string;
  category: string;
  learner: string | null;
  subject: string | null;
  topic: string | null;
  score: number;
  questionCount: number;
};

function emptyChildDay(): StatsChildDay {
  return { exercises: 0, correct: 0, questions: 0 };
}

function accuracy(correct: number, questions: number) {
  return questions > 0 ? Math.round((correct / questions) * 100) : 0;
}

// The day's winner as the trophies record it: the stored daily_leaderboard row,
// the one source the dashboard trophies and the monthly prize are counted from.
// A day with no row, or a 0–0 row, had no competition.
function storedWinners(from: string, to: string) {
  const winners = new Map<string, DailyWinner>();
  for (const row of getLeaderboardHistory().days) {
    if (row.date < from || row.date > to) continue;
    winners.set(row.date, row.kasparCount === 0 && row.janneCount === 0 ? null : row.winner);
  }
  return winners;
}

// Parent trophy adjustments (± karikas) made on each day of the window. The
// monthly standing applies them to the month they were made in; a rolling
// window applies them on the day they were made, which for a window covering
// the month to date is the same total.
function trophyAdjustmentsByDay(from: string, to: string) {
  const bounds = appDayTextBracket(from, to);
  const rows = db
    .prepare(`SELECT learner, amount, createdAt FROM trophy_adjustments WHERE (createdAt >= ? AND createdAt < ?) OR ${notDatePrefixed('createdAt')}`)
    .all(bounds.fromInclusive, bounds.toExclusive) as Array<{ learner: string; amount: number; createdAt: string }>;
  const byDay = new Map<string, Record<Learner, number>>();
  for (const row of rows) {
    if (row.learner !== 'kaspar' && row.learner !== 'janne') continue;
    const day = isoToAppDate(row.createdAt);
    if (!day || day < from || day > to) continue;
    const entry = byDay.get(day) ?? { kaspar: 0, janne: 0 };
    entry[row.learner] += row.amount;
    byDay.set(day, entry);
  }
  return byDay;
}

// Per-day exercise counts, accuracy and the running karikas race for the last
// `windowDays` calendar days (Tallinn time), ending today. A day with no
// activity still appears as an explicit zero.
//
// Counted exactly like the trophies (SRV-05): an attempt counts only when it is
// authoritative — a protocol-v2 attempt held for review or withheld does not —
// and only a sprint that clears Kaspar's threshold. Each day's winner is the
// stored daily_leaderboard winner, a day's trophy is only final once the day is
// over (today's win is shown but not yet counted, as on the dashboard), and
// parent trophy adjustments are included. Over a window that covers the
// current month to date, the totals equal getMonthlyTrophies().
export function getStatsOverview(windowDays = 30, today = todayDateString()): StatsOverview {
  const from = addAppDays(today, -(windowDays - 1));
  const dates = appDateRange(from, today);
  const byDate = new Map<string, { kaspar: StatsChildDay; janne: StatsChildDay }>();
  for (const date of dates) byDate.set(date, { kaspar: emptyChildDay(), janne: emptyChildDay() });
  const queryBounds = appDayTextBracket(from, today);

  // Two queries rather than one OR, so the bracket keeps its createdAt index
  // seek; the second only scans that index for text not starting with a date.
  const columns = 'id, createdAt, category, learner, subject, topic, score, questionCount';
  const eligible = "(protocolVersion <> 2 OR rewardSettlementStatus = 'eligible')";
  const attempts = [
    ...db.prepare(`SELECT ${columns} FROM attempts WHERE createdAt >= ? AND createdAt < ? AND ${eligible}`)
      .all(queryBounds.fromInclusive, queryBounds.toExclusive) as AttemptRow[],
    ...db.prepare(`SELECT ${columns} FROM attempts WHERE ${notDatePrefixed('createdAt')} AND ${eligible}`).all() as AttemptRow[]
  ];

  for (const attempt of attempts) {
    // A sprint run that does not clear Kaspar's threshold earns no trophy, so it
    // is not counted here either — this mirrors the daily leaderboard.
    if (!sprintAttemptQualifies({ id: attempt.id, subject: attempt.subject, topic: attempt.topic, score: attempt.score })) continue;
    const day = isoToAppDate(attempt.createdAt);
    if (!day) continue;
    const bucket = byDate.get(day);
    if (!bucket) continue;
    const child = isJanneAttempt(attempt.category, attempt.learner) ? bucket.janne : bucket.kaspar;
    child.exercises += 1;
    child.correct += attempt.score;
    child.questions += attempt.questionCount;
  }

  const winners = storedWinners(from, today);
  const adjustments = trophyAdjustmentsByDay(from, today);
  let kasparTrophies = 0;
  let janneTrophies = 0;
  let maxExercisesInADay = 0;
  const totals: Record<Learner, StatsChildTotals> = {
    kaspar: { exercises: 0, accuracyPercent: 0, trophies: 0 },
    janne: { exercises: 0, accuracyPercent: 0, trophies: 0 }
  };
  const kasparCorrectQ = { correct: 0, questions: 0 };
  const janneCorrectQ = { correct: 0, questions: 0 };

  const days: StatsDay[] = dates.map((date) => {
    const bucket = byDate.get(date) ?? { kaspar: emptyChildDay(), janne: emptyChildDay() };
    const winner = winners.get(date) ?? null;
    if (date !== today) {
      if (winner === 'kaspar') kasparTrophies += 1;
      else if (winner === 'janne') janneTrophies += 1;
    }
    const adjustment = adjustments.get(date);
    if (adjustment) {
      kasparTrophies += adjustment.kaspar;
      janneTrophies += adjustment.janne;
    }

    totals.kaspar.exercises += bucket.kaspar.exercises;
    totals.janne.exercises += bucket.janne.exercises;
    kasparCorrectQ.correct += bucket.kaspar.correct;
    kasparCorrectQ.questions += bucket.kaspar.questions;
    janneCorrectQ.correct += bucket.janne.correct;
    janneCorrectQ.questions += bucket.janne.questions;
    maxExercisesInADay = Math.max(maxExercisesInADay, bucket.kaspar.exercises, bucket.janne.exercises);

    return {
      date,
      kaspar: bucket.kaspar,
      janne: bucket.janne,
      winner,
      // A removed trophy can take the running sum below zero for a while; like
      // the monthly standing, the count shown never does.
      kasparTrophiesToDate: Math.max(0, kasparTrophies),
      janneTrophiesToDate: Math.max(0, janneTrophies)
    };
  });

  totals.kaspar.trophies = Math.max(0, kasparTrophies);
  totals.janne.trophies = Math.max(0, janneTrophies);
  totals.kaspar.accuracyPercent = accuracy(kasparCorrectQ.correct, kasparCorrectQ.questions);
  totals.janne.accuracyPercent = accuracy(janneCorrectQ.correct, janneCorrectQ.questions);

  return { from, to: today, days, maxExercisesInADay, totals };
}
