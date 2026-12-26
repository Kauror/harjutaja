import { addAppDays, isoToAppDate, todayDateString } from '@/lib/appDate';
import { ledgerRowsForAppDays, appDayTextBracket, notDatePrefixed } from '@/lib/appDayWindow';
import { childExerciseCards } from '@/lib/childExerciseCards';
import db from '@/lib/db';
import { cardsFinishedBy } from '@/lib/exerciseCompletion';
import { compactTopicLabel, subjectLabel } from '@/lib/history';
import { getLeaderboardHistory } from '@/lib/leaderboard';
import { getLearningExerciseCatalog } from '@/lib/learningExercises';
import { historyLearnerClause } from '@/lib/server/historyLearnerFilter';
import { LEARNERS, type Learner } from '@/lib/shared/types';
import { stickerById } from '@/lib/stickers';
import { frozenDates } from '@/lib/streakFreeze';
import { studyDates } from '@/lib/studyDays';
import { nowIso } from '@/lib/tasks';
import { isYearReviewSeason, longestRun, mostImproved, reviewYear, YEAR_REVIEW_DAYS, type YearReview, type YearReviewNotice, type YearReviewSwitch, type YearReviewSwitches } from '@/lib/yearReview';

// ---- The parent's switch and the child's week ----

// One parent_settings row per child; no row, another year's row or a week that
// has run out all mean "off". Switching it on again writes a fresh row, so the
// child gets the invitation and a full week once more.
type Stored = { year: number; enabledAt: string; firstOpened: string | null };
const settingKey = (learner: Learner) => `year_review:${learner}`;

function readStored(learner: Learner, today: string): Stored | null {
  const row = db.prepare('SELECT value FROM parent_settings WHERE key = ?').get(settingKey(learner)) as { value: string } | undefined;
  if (!row) return null;
  try {
    const stored = JSON.parse(row.value) as Stored | null;
    if (!stored || stored.year !== reviewYear(today)) return null;
    return stored.firstOpened && today > lastDay(stored.firstOpened) ? null : stored;
  } catch {
    return null;
  }
}

function writeStored(learner: Learner, stored: Stored) {
  db.prepare(`
    INSERT INTO parent_settings (key, value, updatedAt) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
  `).run(settingKey(learner), JSON.stringify(stored), nowIso());
}

const lastDay = (firstOpened: string) => addAppDays(firstOpened, YEAR_REVIEW_DAYS - 1);

function switchState(learner: Learner, today: string): YearReviewSwitch {
  const stored = readStored(learner, today);
  const firstOpened = stored?.firstOpened ?? null;
  return { on: stored !== null, firstOpened, lastDay: firstOpened ? lastDay(firstOpened) : null };
}

export function yearReviewSwitches(today = todayDateString()): YearReviewSwitches {
  const children = Object.fromEntries(LEARNERS.map((learner) => [learner, switchState(learner, today)])) as YearReviewSwitches['children'];
  return { year: reviewYear(today), season: isYearReviewSeason(today) || LEARNERS.some((learner) => children[learner].on), children };
}

export function setYearReviewOn(learner: Learner, on: boolean, today = todayDateString()) {
  if (!on) db.prepare('DELETE FROM parent_settings WHERE key = ?').run(settingKey(learner));
  else if (!readStored(learner, today)) writeStored(learner, { year: reviewYear(today), enabledAt: nowIso(), firstOpened: null });
}

export function yearReviewNotice(learner: Learner, today = todayDateString()): YearReviewNotice {
  const stored = readStored(learner, today);
  if (!stored) return { open: false };
  let daysLeft: number | null = null;
  if (stored.firstOpened) {
    const end = lastDay(stored.firstOpened);
    daysLeft = Math.round((Date.parse(end) - Date.parse(today)) / 86_400_000) + 1;
  }
  return { open: true, year: stored.year, key: stored.enabledAt, seen: stored.firstOpened !== null, daysLeft };
}

// The child opened the review: the week starts now, once.
export function markYearReviewOpened(learner: Learner, today = todayDateString()) {
  const stored = readStored(learner, today);
  if (stored && !stored.firstOpened) writeStored(learner, { ...stored, firstOpened: today });
  return yearReviewNotice(learner, today);
}

// ---- The numbers ----

type AttemptRow = {
  id: number; createdAt: string; completionDate: string | null; category: string; learner: string | null; subject: string | null;
  topic: string | null; exerciseId: string | null; score: number; questionCount: number; protocolVersion: number;
};

// Every finished exercise of the child in the year, oldest first: the same rows
// as the 🎯 milestone on the child's page (learnerAttemptCounts).
function yearAttempts(learner: Learner, from: string, to: string) {
  const filter = historyLearnerClause(learner, 'a');
  const bracket = appDayTextBracket(from, to);
  const rows = db.prepare(`
    SELECT a.id, a.createdAt, a.completionDate, a.category, a.learner, a.subject, a.topic, a.exerciseId, a.score, a.questionCount, a.protocolVersion
    FROM attempts a
    WHERE ${filter.sql} AND ((a.createdAt >= ? AND a.createdAt < ?) OR a.completionDate BETWEEN ? AND ? OR ${notDatePrefixed('a.createdAt')})
    ORDER BY a.createdAt, a.id
  `).all(...filter.params, bracket.fromInclusive, bracket.toExclusive, from, to) as AttemptRow[];
  return rows.flatMap((row) => {
    const date = row.completionDate ?? isoToAppDate(row.createdAt);
    return date && date >= from && date <= to ? [{ ...row, date }] : [];
  });
}

// An exercise is named as on its card, also when the parent has hidden it since.
function exerciseTitles(learner: Learner) {
  const cards = childExerciseCards(learner, getLearningExerciseCatalog()
    .filter((exercise) => exercise.childStatus[learner] !== null)
    .map((exercise) => ({ ...exercise, childStatus: { ...exercise.childStatus, [learner]: 'permanent' as const } })));
  return (attempt: AttemptRow) => {
    const finished = cardsFinishedBy(attempt, cards);
    if (finished.length === 1) return finished[0].title;
    if (attempt.subject === 'loodusopetus' || attempt.subject === 'inglise-keel') return subjectLabel(attempt.subject);
    return compactTopicLabel(attempt.topic, attempt.category) || subjectLabel(attempt.subject);
  };
}

function top<T>(items: Iterable<T>): Array<[T, number]> {
  const counts = new Map<T, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

// Stars the child earned: everything gained except the sibling's gifts. Later
// corrections of an exercise's stars (reward_v2 revisions) are netted, spending
// is not subtracted.
const SPENDING_OR_GIFT = new Set(['store_purchase', 'store_refund', 'sticker_purchase', 'sticker_gift', 'streak_freeze', 'point_gift']);
function earned(learner: Learner, from: string, to: string) {
  let stars = 0;
  let tasks = 0;
  for (const row of ledgerRowsForAppDays(learner, from, to)) {
    if (SPENDING_OR_GIFT.has(row.source) || (row.amount <= 0 && row.source !== 'reward_v2')) continue;
    stars += row.amount;
    if (row.source === 'real_world_task') tasks += 1;
  }
  return { stars: Math.max(0, Math.round(stars * 10) / 10), tasks };
}

// Daily cups as the trophies count them: a day is won once it is over, and the
// parent's corrections are included.
function trophies(learner: Learner, from: string, to: string, today: string) {
  const won = getLeaderboardHistory().days.filter((day) => day.date >= from && day.date <= to && day.date < today && day.winner === learner).length;
  const adjustments = db.prepare('SELECT amount, createdAt FROM trophy_adjustments WHERE learner = ?').all(learner) as Array<{ amount: number; createdAt: string }>;
  return Math.max(0, adjustments.reduce((sum, row) => {
    const date = isoToAppDate(row.createdAt);
    return date && date >= from && date <= to ? sum + row.amount : sum;
  }, won));
}

const inYear = (iso: string | null, from: string, to: string) => {
  const date = iso ? isoToAppDate(iso) : null;
  return date !== null && date >= from && date <= to;
};

function countInYear(sql: string, params: unknown[], from: string, to: string) {
  return (db.prepare(sql).all(...params) as Array<{ at: string | null }>).filter((row) => inYear(row.at, from, to)).length;
}

function familyExercises(from: string, to: string) {
  return LEARNERS.reduce((sum, learner) => sum + yearAttempts(learner, from, to).length, 0);
}

export function getYearReview(learner: Learner, today = todayDateString()): YearReview {
  const year = reviewYear(today);
  const from = `${year}-01-01`;
  const to = today < `${year}-12-31` ? today : `${year}-12-31`;
  const attempts = yearAttempts(learner, from, to);
  const titleOf = exerciseTitles(learner);
  const titled = attempts.map((attempt) => ({ ...attempt, title: titleOf(attempt) }));

  const perMonth = new Map(top(attempts.map((attempt) => Number(attempt.date.slice(5, 7)))));
  const active = [...perMonth.keys()].sort((a, b) => a - b);
  const lastMonth = Number(to.slice(5, 7));
  const months = active.length > 0
    ? Array.from({ length: lastMonth - active[0] + 1 }, (_, index) => ({ month: active[0] + index, exercises: perMonth.get(active[0] + index) ?? 0 }))
    : [];
  const [bestDay] = top(attempts.map((attempt) => attempt.date));

  // The streak's own days, plus the days before protocol v2, which the shown
  // streak no longer reads but on which the child did practise.
  const days = new Set([...studyDates(learner), ...frozenDates(learner), ...attempts.filter((attempt) => attempt.protocolVersion !== 2 && attempt.score > 0).map((attempt) => attempt.date)]);

  const stickers = (db.prepare('SELECT stickerId, acquiredAt FROM child_stickers WHERE learner = ? ORDER BY acquiredAt DESC, id DESC').all(learner) as Array<{ stickerId: string; acquiredAt: string }>)
    .filter((row) => inYear(row.acquiredAt, from, to))
    .flatMap((row) => stickerById(row.stickerId) ?? []);

  return {
    learner,
    year,
    exercises: attempts.length,
    questions: attempts.reduce((sum, attempt) => sum + attempt.questionCount, 0),
    correct: Math.round(attempts.reduce((sum, attempt) => sum + attempt.score, 0)),
    months,
    bestDay: bestDay ? { date: bestDay[0], exercises: bestDay[1] } : null,
    streak: longestRun(days, from, to),
    favourites: top(titled.map((attempt) => attempt.title)).slice(0, 3).map(([title, times]) => ({ title, times })),
    improved: mostImproved(titled),
    ...earned(learner, from, to),
    trophies: trophies(learner, from, to, today),
    games: {
      places: countInYear('SELECT learnedAt AS at FROM kaardimang_target_stats WHERE learner = ? AND learnedAt IS NOT NULL', [learner], from, to),
      facts: countInYear("SELECT learntAt AS at FROM korrutusmang_facts WHERE learner = ? AND learntAt IS NOT NULL AND op IN ('mul', 'div')", [learner], from, to),
      sums: countInYear("SELECT learntAt AS at FROM korrutusmang_facts WHERE learner = ? AND learntAt IS NOT NULL AND op IN ('add', 'sub')", [learner], from, to),
      punktidWins: countInYear("SELECT finishedAt AS at FROM punktid_games WHERE kind = 'family' AND status = 'finished' AND ((winnerSeat = 0 AND player0 = ?) OR (winnerSeat = 1 AND player1 = ?))", [learner, learner], from, to)
    },
    stickers: { total: stickers.length, golden: stickers.filter((sticker) => sticker.golden).length, sample: stickers.slice(0, 6).map((sticker) => sticker.id) },
    family: {
      exercises: familyExercises(from, to),
      goals: (db.prepare('SELECT COUNT(*) AS n FROM team_goal_awards WHERE weekStart >= ? AND weekStart <= ?').get(addAppDays(from, -6), to) as { n: number }).n
    }
  };
}
