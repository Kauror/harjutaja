import db from '@/lib/db';
import { isoToAppDate, todayDateString } from '@/lib/appDate';
import { computeRunway, runwayNoticeDue, type Runway, type RunwayInput, type RunwayNoticeRecord } from '@/lib/contentRunway';
import { ARVUTUSMANG_EXERCISE_ID, KORRUTUSMANG_EXERCISE_ID } from '@/lib/korrutusmang/exercise';
import { AM_WORLDS, KM_WORLDS } from '@/lib/korrutusmang/worlds';
import type { KmWorld } from '@/lib/korrutusmang/types';
import { getValidKasparReadingTasks } from '@/lib/kasparReadingTasks';
import { kasparTextProblemPoolV5 } from '@/lib/kasparTextProblems';
import { hasActiveLearningExercise } from '@/lib/learningExercises';
import type { ChildId } from '@/lib/profiles';
import { notifyParentsContentRunway } from '@/lib/server/push/parentNotices';
import { allCourses } from '@/lib/server/textbook/courses';
import { textbookExerciseId } from '@/lib/server/textbook/rewards';
import { VOCAB_EXERCISE_ID } from '@/lib/vocabulary/constants';

// The facts behind "content running out" (lib/contentRunway.ts decides). Read
// only from what the app already stores; nothing here is cached.
//
// Covered, per child, when the parent has the exercise switched on:
//   Korrutusmäng      levels (a crown = done), grouped by world;
//   Inglise sõnavara  published units (test passed = done);   (Kaspar)
//   Õpik              published units of each course (test passed = done);
//   Loe ja vasta      reading questions seen at least once;     (Kaspar)
//   Tekstülesanded    text problems seen at least once.         (Kaspar)
// Left out on purpose: generated content (math, Nuputamine), Janne's picture
// and first-sound drills (a small word set repeated by design), the archived
// loodusõpetus runner, games and the sticker album.

export const LEARNERS: ChildId[] = ['kaspar', 'janne'];
const READING_EXERCISE_ID = 'kaspar.reading.loe-ja-vasta';
const TEXT_PROBLEM_EXERCISE_ID = 'kaspar.math.tekstulesanded';

function tableExists(name: string) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
}

function attemptDates(learner: ChildId, where: string, params: unknown[]): string[] {
  const rows = db.prepare(`SELECT DISTINCT completionDate AS date FROM attempts WHERE learner = ? AND completionDate IS NOT NULL AND (${where})`).all(learner, ...params) as Array<{ date: string }>;
  return rows.map((row) => row.date);
}

function earliest(map: Map<string, string | null>, id: string, date: string | null) {
  if (!map.has(id)) { map.set(id, date); return; }
  const before = map.get(id);
  if (date && (!before || date < before)) map.set(id, date);
}

// One map of the Korrutusmäng engine: its levels, when each was first won and
// the days the child played on that map.
function gameMap(learner: ChildId, exerciseId: string, allWorlds: KmWorld[], set: { setId: string; label: string; emoji: string }): RunwayInput | null {
  if (!hasActiveLearningExercise(learner, exerciseId) || !tableExists('korrutusmang_progress')) return null;
  const worlds = allWorlds.filter((world) => world.ready);
  const itemIds = worlds.flatMap((world) => world.levels.map((level) => level.id));
  const own = new Set(itemIds);
  const firstDone = new Map<string, string | null>();
  const crowned = db.prepare('SELECT levelId FROM korrutusmang_progress WHERE learner = ? AND bestCrowns > 0').all(learner) as Array<{ levelId: string }>;
  const dates = db.prepare('SELECT levelId, MIN(playDate) AS date FROM korrutusmang_rounds WHERE learner = ? AND crowns > 0 GROUP BY levelId').all(learner) as Array<{ levelId: string; date: string }>;
  const byLevel = new Map(dates.map((row) => [row.levelId, row.date]));
  for (const row of crowned) if (own.has(row.levelId)) firstDone.set(row.levelId, byLevel.get(row.levelId) ?? null);
  const played = db.prepare('SELECT DISTINCT playDate AS date, levelId FROM korrutusmang_rounds WHERE learner = ?').all(learner) as Array<{ date: string; levelId: string }>;
  // Duel rounds ('duel') belong to Korrutusmäng.
  const onThisMap = (levelId: string) => own.has(levelId) || (levelId === 'duel' && allWorlds === KM_WORLDS);
  return {
    learner,
    ...set,
    itemKind: 'level',
    itemIds,
    firstDone,
    activeDates: [...new Set(played.filter((row) => onThisMap(row.levelId)).map((row) => row.date))],
    blocks: worlds.map((world) => ({ id: `w${world.id}`, itemIds: world.levels.map((level) => level.id) }))
  };
}

function korrutusmang(learner: ChildId): RunwayInput | null {
  return gameMap(learner, KORRUTUSMANG_EXERCISE_ID, KM_WORLDS, { setId: 'korrutusmang', label: 'Korrutusmäng', emoji: '🏰' });
}

function arvutusmang(learner: ChildId): RunwayInput | null {
  return gameMap(learner, ARVUTUSMANG_EXERCISE_ID, AM_WORLDS, { setId: 'arvutusmang', label: 'Arvutusmäng', emoji: '🍓' });
}

// Question ids a child has seen in an exercise, with the first day. The
// runner stores them in questionIdsJson; older rows only in the questions JSON.
function seenQuestionIds(learner: ChildId, where: string, params: unknown[], baseId: (id: string) => string) {
  const rows = db.prepare(`
    SELECT completionDate AS date, questionIdsJson AS ids, questions FROM attempts
    WHERE learner = ? AND (${where})
  `).all(learner, ...params) as Array<{ date: string | null; ids: string | null; questions: string | null }>;
  const firstDone = new Map<string, string | null>();
  for (const row of rows) {
    let ids: unknown = null;
    try { ids = row.ids ? JSON.parse(row.ids) : null; } catch { ids = null; }
    if (!Array.isArray(ids)) {
      try {
        const questions = row.questions ? JSON.parse(row.questions) as unknown : null;
        ids = Array.isArray(questions) ? questions.map((question) => (question as { id?: unknown })?.id) : null;
      } catch { ids = null; }
    }
    if (!Array.isArray(ids)) continue;
    for (const id of ids) if (typeof id === 'string' && id) earliest(firstDone, baseId(id), row.date);
  }
  return firstDone;
}

function kasparReading(learner: ChildId): RunwayInput | null {
  if (learner !== 'kaspar' || !hasActiveLearningExercise(learner, READING_EXERCISE_ID)) return null;
  const where = "exerciseId = ? OR (exerciseId IS NULL AND topic = 'loe-ja-vasta')";
  return {
    learner,
    setId: 'loe-ja-vasta',
    label: 'Loe ja vasta',
    emoji: '📖',
    itemKind: 'reading-question',
    itemIds: getValidKasparReadingTasks().map((task) => task.id),
    firstDone: seenQuestionIds(learner, where, [READING_EXERCISE_ID], (id) => id),
    activeDates: attemptDates(learner, where, [READING_EXERCISE_ID])
  };
}

function kasparTextProblems(learner: ChildId): RunwayInput | null {
  if (learner !== 'kaspar' || !hasActiveLearningExercise(learner, TEXT_PROBLEM_EXERCISE_ID)) return null;
  const where = "exerciseId = ? OR (exerciseId IS NULL AND topic = 'tekstulesanded')";
  return {
    learner,
    setId: 'tekstulesanded',
    label: 'Tekstülesanded',
    emoji: '🧮',
    itemKind: 'problem',
    itemIds: kasparTextProblemPoolV5.map((task) => task.id),
    // A round's question id is "<task id>-<position>".
    firstDone: seenQuestionIds(learner, where, [TEXT_PROBLEM_EXERCISE_ID], (id) => id.replace(/-\d+$/, '')),
    activeDates: attemptDates(learner, where, [TEXT_PROBLEM_EXERCISE_ID])
  };
}

function englishVocabulary(learner: ChildId): RunwayInput | null {
  if (learner !== 'kaspar' || !hasActiveLearningExercise(learner, VOCAB_EXERCISE_ID) || !tableExists('english_vocab_units')) return null;
  const units = db.prepare('SELECT id FROM english_vocab_units WHERE published = 1 ORDER BY unitNumber').all() as Array<{ id: string }>;
  const passed = db.prepare('SELECT unitId, testPassedAt FROM english_vocab_progress WHERE learner = ? AND testPassedAt IS NOT NULL').all(learner) as Array<{ unitId: string; testPassedAt: string }>;
  return {
    learner,
    setId: 'inglise-sonavara',
    label: 'Inglise keele sõnavara',
    emoji: '🇬🇧',
    itemKind: 'unit',
    itemIds: units.map((unit) => unit.id),
    firstDone: new Map(passed.map((row) => [row.unitId, isoToAppDate(row.testPassedAt)])),
    activeDates: attemptDates(learner, 'exerciseId = ?', [VOCAB_EXERCISE_ID]),
    blocks: units.map((unit) => ({ id: unit.id, itemIds: [unit.id] }))
  };
}

function textbooks(learner: ChildId): RunwayInput[] {
  if (!tableExists('textbook_unit_publication')) return [];
  const out: RunwayInput[] = [];
  for (const course of allCourses()) {
    if (course.previewOnly || !course.learners.includes(learner)) continue;
    const published = new Set((db.prepare('SELECT unitId FROM textbook_unit_publication WHERE courseId = ? AND published = 1').all(course.id) as Array<{ unitId: string }>).map((row) => row.unitId));
    const units = course.units.filter((unit) => published.has(unit.id));
    if (units.length === 0) continue;
    const passed = db.prepare('SELECT unitId, firstPassedAt FROM textbook_unit_progress WHERE learner = ? AND courseId = ? AND firstPassedAt IS NOT NULL').all(learner, course.id) as Array<{ unitId: string; firstPassedAt: string }>;
    out.push({
      learner,
      setId: `opik-${course.id}`,
      label: course.title,
      emoji: '📘',
      itemKind: 'unit',
      itemIds: units.map((unit) => unit.id),
      firstDone: new Map(passed.map((row) => [row.unitId, isoToAppDate(row.firstPassedAt)])),
      activeDates: attemptDates(learner, 'exerciseId = ?', [textbookExerciseId(learner, course.id)]),
      blocks: units.map((unit) => ({ id: unit.id, itemIds: [unit.id] }))
    });
  }
  return out;
}

export function contentRunwayInputs(learner: ChildId): RunwayInput[] {
  return [korrutusmang(learner), arvutusmang(learner), englishVocabulary(learner), ...textbooks(learner), kasparReading(learner), kasparTextProblems(learner)]
    .filter((input): input is RunwayInput => input !== null);
}

export function contentRunways(learner: ChildId, today = todayDateString()): Runway[] {
  return contentRunwayInputs(learner).map((input) => computeRunway(input, today));
}

// The parent's Today card: only what is low or empty.
export function contentRunwaySummary(today = todayDateString()) {
  return { runways: LEARNERS.flatMap((learner) => contentRunways(learner, today)).filter((runway) => runway.status !== 'ok') };
}

/* ------------------------------------------------------------ notices */

function previousNotice(learner: ChildId, setId: string): RunwayNoticeRecord | null {
  const row = db.prepare('SELECT status, contentTotal FROM content_runway_notices WHERE learner = ? AND setId = ?').get(learner, setId) as RunwayNoticeRecord | undefined;
  return row ?? null;
}

function recordNotice(runway: Runway, now: string) {
  db.prepare(`
    INSERT INTO content_runway_notices (learner, setId, status, contentTotal, sentAt) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(learner, setId) DO UPDATE SET status = excluded.status, contentTotal = excluded.contentTotal, sentAt = excluded.sentAt
  `).run(runway.learner, runway.setId, runway.status, runway.total, now);
}

function pushOff() {
  return process.env.PUSH_NOTIFICATIONS?.trim().toLowerCase() === 'off';
}

// Sends each due warning to the parent's devices and remembers it. Returns
// the runways it warned about. With PUSH_NOTIFICATIONS=off nothing is sent or
// recorded (the Today card still shows the state).
export function checkContentRunway(learner: ChildId, now = new Date()): Runway[] {
  if (pushOff()) return [];
  const sent: Runway[] = [];
  for (const runway of contentRunways(learner, isoToAppDate(now.toISOString()) ?? todayDateString())) {
    if (!runwayNoticeDue(previousNotice(learner, runway.setId), runway)) continue;
    recordNotice(runway, now.toISOString());
    notifyParentsContentRunway(runway);
    sent.push(runway);
  }
  return sent;
}

/* ------------------------------------------------------- scheduling */

const LAST_RUN_KEY = 'content_runway_last';
const CHECK_EVERY_MS = 60 * 60 * 1000;

function lastRunDate(): string | null {
  const row = db.prepare('SELECT value FROM parent_settings WHERE key = ?').get(LAST_RUN_KEY) as { value: string } | undefined;
  return row?.value ?? null;
}

function markRun(date: string) {
  db.prepare(`
    INSERT INTO parent_settings (key, value, updatedAt) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
  `).run(LAST_RUN_KEY, date, new Date().toISOString());
}

// Once a Tallinn day for both children, so a warning also comes when pace or
// new content changes without the child finishing anything.
export function runDailyContentRunway(now = new Date()) {
  const today = isoToAppDate(now.toISOString()) ?? todayDateString();
  if (lastRunDate() === today) return null;
  markRun(today);
  return LEARNERS.flatMap((learner) => checkContentRunway(learner, now));
}

// Started from src/instrumentation.ts with the other production loops.
export function startContentRunwayLoop() {
  if (pushOff()) return null;
  const tick = () => {
    try {
      const sent = runDailyContentRunway();
      for (const runway of sent ?? []) console.log(`Content runway ${runway.learner} ${runway.setId}: ${runway.status}`);
    } catch (error) {
      console.error(`Content runway: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const timer = setInterval(tick, CHECK_EVERY_MS);
  timer.unref?.();
  setTimeout(tick, 60_000).unref?.();
  return timer;
}
