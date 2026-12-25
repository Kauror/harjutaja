import { isArchivedExercise } from '@/lib/childExerciseCards';
import db from '@/lib/db';
import { KASPAR_MATH_TOPICS } from '@/lib/kasparMathTopics';
import { ARVUTUSMANG_EXERCISE_ID, ARVUTUSMANG_ROUTE, KORRUTUSMANG_EXERCISE_ID } from '@/lib/korrutusmang/exercise';
import { LOGIC_CATEGORY, LOGIC_SUBJECT, LOGIC_TOPIC, logicExerciseId, logicRoute } from '@/lib/logic/puzzles';
import { nowIso, todayDateString, type Learner } from '@/lib/tasks';
import { isLearner } from '@/lib/shared/types';
import { DAILY_EXERCISE_LIMIT, selectTodaysLearningExercises as selectTodaysLearningExercisesPure } from '@/lib/shared/rotation';
import type { LearningExerciseStatus, LearningExerciseSubject } from '@/lib/shared/types';

// 'rotation' = in the daily rotation pool; 'permanent' = always shown; 'hidden'
// = not shown. Legacy rows stored as 'active' are read as 'rotation'.
export type { LearningExerciseStatus, LearningExerciseSubject } from '@/lib/shared/types';
export { DAILY_EXERCISE_LIMIT } from '@/lib/shared/rotation';

export type LearningExerciseCatalogEntry = {
  id: string;
  title: string;
  learnerScope: Learner[];
  subject: LearningExerciseSubject;
  topic: string;
  category: string;
  routePath: string;
  sortOrder: number;
};

export type LearningExerciseRow = LearningExerciseCatalogEntry & {
  childStatus: Record<Learner, LearningExerciseStatus | null>;
};

type LearningExerciseDbRow = {
  id: string;
  title: string;
  learnerScopeJson: string;
  subject: LearningExerciseSubject;
  topic: string | null;
  category: string | null;
  routePath: string;
  sortOrder: number;
  kasparStatus: LearningExerciseStatus | null;
  janneStatus: LearningExerciseStatus | null;
};

let catalogSynced = false;

const JANNE_MATH_MODES = [
  'Arvutamine 10 piires',
  'Arvutamine 20 piires',
  'Suurem või väiksem kuni 100',
  'Segaülesanded'
] as const;

const STATIC_LEARNING_EXERCISES: LearningExerciseCatalogEntry[] = [
  ...KASPAR_MATH_TOPICS.map((topic, index) => ({
    id: `kaspar.math.${topic.id}`,
    title: topic.name,
    learnerScope: ['kaspar'] as Learner[],
    subject: 'matemaatika' as const,
    topic: topic.id,
    category: topic.defaultCategory,
    routePath: '/kaspar/matemaatika',
    sortOrder: 100 + index
  })),
  ...JANNE_MATH_MODES.map((mode, index) => ({
    id: `janne.math.arvutamine.${index + 1}`,
    title: mode,
    learnerScope: ['janne'] as Learner[],
    subject: 'matemaatika' as const,
    topic: 'arvutamine',
    category: mode,
    routePath: '/janne/matemaatika',
    sortOrder: 300 + index
  })),
  {
    id: 'janne.math.counting-20',
    title: 'Loendamine',
    learnerScope: ['janne'],
    subject: 'matemaatika',
    topic: 'loendamine',
    category: 'Loendamine',
    routePath: '/janne/matemaatika',
    sortOrder: 299
  },
  {
    id: 'janne.math.kellaaeg',
    title: 'Kellaaeg',
    learnerScope: ['janne'],
    subject: 'matemaatika',
    topic: 'kellaaeg',
    category: 'Kellaaeg',
    routePath: '/janne/matemaatika',
    sortOrder: 305
  },
  {
    id: 'kaspar.english.sprint',
    title: 'Sprint',
    learnerScope: ['kaspar'],
    subject: 'inglise-keel',
    topic: 'sprint',
    category: 'Inglise keel - sprint',
    routePath: '/kaspar/inglise-keel',
    sortOrder: 500
  },
  {
    id: 'kaspar.english.vocabulary',
    title: 'English',
    learnerScope: ['kaspar'],
    subject: 'inglise-keel',
    topic: 'sonavara',
    category: 'Inglise keel - sõnavara',
    routePath: '/kaspar/inglise-keel',
    sortOrder: 501
  },
  {
    id: 'kaspar.reading.loe-ja-vasta',
    title: 'Loe ja vasta',
    learnerScope: ['kaspar'],
    subject: 'lugemine',
    topic: 'loe-ja-vasta',
    category: 'Lugemine - loe ja vasta',
    routePath: '/kaspar/lugemine',
    sortOrder: 600
  },
  // Korrutusmäng, the multiplication and division game (Henrik 5.12). One entry
  // for both children; each child's card opens their own map. Starts hidden:
  // the parent turns it on per child.
  {
    id: KORRUTUSMANG_EXERCISE_ID,
    title: 'Korrutusmäng',
    learnerScope: ['kaspar', 'janne'],
    subject: 'matemaatika',
    topic: 'korrutusmang',
    category: 'Korrutusmäng',
    routePath: '/korrutusmang',
    sortOrder: 290
  },
  // Arvutusmäng (KO 23.12): adding and subtracting within 20 as a game on the
  // Korrutusmäng engine, for Janne. Starts hidden like Korrutusmäng.
  {
    id: ARVUTUSMANG_EXERCISE_ID,
    title: 'Arvutusmäng',
    learnerScope: ['janne'],
    subject: 'matemaatika',
    topic: 'arvutusmang',
    category: 'Arvutusmäng',
    routePath: ARVUTUSMANG_ROUTE,
    sortOrder: 285
  },
  // Archived (FIXED_CHILD_EXERCISES in childExerciseCards.ts): still synced so
  // its row and status survive, but left out of getLearningExerciseCatalog.
  {
    id: 'kaspar.science.loodusopetus',
    title: 'Loodusõpetus',
    learnerScope: ['kaspar'],
    subject: 'loodusopetus',
    topic: 'segaharjutus',
    category: 'Loodusõpetus',
    routePath: '/kaspar/loodusopetus',
    sortOrder: 610
  },
  {
    id: 'janne.reading.pilt-ja-sona',
    title: 'Pilt ja sõna',
    learnerScope: ['janne'],
    subject: 'lugemine',
    topic: 'pilt-ja-sona',
    category: 'Lugemine - pilt ja sõna',
    routePath: '/janne/lugemine',
    sortOrder: 700
  },
  {
    id: 'janne.reading.esimene-haalik',
    title: 'Esimene häälik',
    learnerScope: ['janne'],
    subject: 'lugemine',
    topic: 'esimene-haalik',
    category: 'Lugemine - esimene häälik',
    routePath: '/janne/lugemine',
    sortOrder: 701
  },
  // Nuputamine, the logic puzzles (Henrik 5.12): one exercise per child, each
  // with puzzles at that child's level. Both start hidden; the parent turns
  // them on in the exercise library.
  ...(['janne', 'kaspar'] as const).map((learner, index) => ({
    id: logicExerciseId(learner),
    title: 'Nuputamine',
    learnerScope: [learner] as Learner[],
    subject: LOGIC_SUBJECT,
    topic: LOGIC_TOPIC,
    category: LOGIC_CATEGORY,
    routePath: logicRoute(learner),
    sortOrder: 800 + index
  }))
];

// The status an exercise gets the first time it appears in the catalogue; the
// parent's later choice is never overwritten. Sõnavara starts hidden: it is
// empty until the parent imports and publishes textbook units, and an empty
// card would take one of the child's daily rotation slots.
const DEFAULT_STATUS: Record<string, LearningExerciseStatus> = {
  [logicExerciseId('janne')]: 'hidden',
  [logicExerciseId('kaspar')]: 'hidden',
  'kaspar.science.loodusopetus': 'permanent',
  'kaspar.english.vocabulary': 'hidden',
  [KORRUTUSMANG_EXERCISE_ID]: 'hidden',
  [ARVUTUSMANG_EXERCISE_ID]: 'hidden'
};

function parseLearnerScope(value: string): Learner[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(isLearner) : [];
  } catch {
    return [];
  }
}

function normalizeStatus(value: unknown): LearningExerciseStatus | null {
  if (value === 'active' || value === 'rotation') return 'rotation';
  if (value === 'permanent') return 'permanent';
  if (value === 'hidden') return 'hidden';
  return null;
}

function toRow(row: LearningExerciseDbRow): LearningExerciseRow {
  return {
    id: row.id,
    title: row.title,
    learnerScope: parseLearnerScope(row.learnerScopeJson),
    subject: row.subject,
    topic: row.topic || '',
    category: row.category || '',
    routePath: row.routePath,
    sortOrder: row.sortOrder,
    childStatus: {
      kaspar: normalizeStatus(row.kasparStatus),
      janne: normalizeStatus(row.janneStatus)
    }
  };
}

export function syncLearningExerciseCatalog() {
  if (catalogSynced) return;

  const updatedAt = nowIso();
  const tx = db.transaction(() => {
    for (const exercise of STATIC_LEARNING_EXERCISES) {
      db.prepare(`
        INSERT INTO learning_exercises (id, title, learnerScopeJson, subject, topic, category, routePath, sortOrder, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          learnerScopeJson = excluded.learnerScopeJson,
          subject = excluded.subject,
          topic = excluded.topic,
          category = excluded.category,
          routePath = excluded.routePath,
          sortOrder = excluded.sortOrder,
          updatedAt = excluded.updatedAt
      `).run(exercise.id, exercise.title, JSON.stringify(exercise.learnerScope), exercise.subject, exercise.topic, exercise.category, exercise.routePath, exercise.sortOrder, updatedAt);

      for (const learner of exercise.learnerScope) {
        db.prepare(`
          INSERT INTO child_learning_exercise_settings (exerciseId, learner, status, updatedAt)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(exerciseId, learner) DO NOTHING
        `).run(exercise.id, learner, DEFAULT_STATUS[exercise.id] ?? 'rotation', updatedAt);
      }
    }
  });
  tx();
  catalogSynced = true;
}

// The catalogue every consumer sees: child pages, the daily rotation, the
// parent's library and the offline catalogue. Archived exercises
// (FIXED_CHILD_EXERCISES `archived: true`) are left out, so they cannot be shown
// or re-enabled; their rows and the parent's last status stay in the database.
export function getLearningExerciseCatalog() {
  return getFullLearningExerciseCatalog().filter((exercise) => !isArchivedExercise(exercise.id));
}

// Including archived exercises: only for resolving which exercise a recorded
// attempt belongs to, so an archived exercise's attempts keep their identity.
function getFullLearningExerciseCatalog() {
  syncLearningExerciseCatalog();
  const rows = db.prepare(`
    SELECT
      e.*,
      kaspar.status as kasparStatus,
      janne.status as janneStatus
    FROM learning_exercises e
    LEFT JOIN child_learning_exercise_settings kaspar ON kaspar.exerciseId = e.id AND kaspar.learner = 'kaspar'
    LEFT JOIN child_learning_exercise_settings janne ON janne.exerciseId = e.id AND janne.learner = 'janne'
    ORDER BY e.sortOrder ASC, e.title ASC
  `).all() as LearningExerciseDbRow[];
  return rows.map(toRow);
}

// Exercises the parent has enabled for this child (rotation pool + permanent).
// These are all reachable/allowed; the dashboard separately limits how many are
// shown on a given day via selectTodaysLearningExercises.
export function getActiveLearningExercises(learner: Learner) {
  return getLearningExerciseCatalog().filter((exercise) => {
    const status = exercise.childStatus[learner];
    return status === 'rotation' || status === 'permanent';
  });
}

// Picks the exercises shown to a child today. Delegates to the shared,
// client-safe rotation so the server and the offline client always agree; keeps
// the todayDateString() default for existing server callers.
export function selectTodaysLearningExercises<T extends { id: string; sortOrder: number; childStatus: Record<Learner, LearningExerciseStatus | null> }>(
  exercises: T[],
  learner: Learner,
  date = todayDateString(),
  limit = DAILY_EXERCISE_LIMIT
): T[] {
  return selectTodaysLearningExercisesPure(exercises, learner, date, limit);
}

export function getActiveLearningExerciseIds(learner: Learner) {
  return new Set(getActiveLearningExercises(learner).map((exercise) => exercise.id));
}

export function hasActiveLearningExercise(learner: Learner, exerciseId: string) {
  return getActiveLearningExerciseIds(learner).has(exerciseId);
}

export function isLearningExerciseSubject(value: unknown): value is LearningExerciseSubject {
  return value === 'matemaatika' || value === 'inglise-keel' || value === 'lugemine' || value === 'loodusopetus' || value === 'loogika';
}

export function findLearningExerciseForAttempt(input: {
  learner: Learner;
  subject: LearningExerciseSubject;
  topic: string;
  category: string;
}) {
  return getFullLearningExerciseCatalog().find((exercise) => {
    if (!exercise.learnerScope.includes(input.learner)) return false;
    if (exercise.subject !== input.subject) return false;

    if (input.subject === 'matemaatika') {
      if (input.learner === 'janne') return exercise.topic === input.topic && exercise.category === input.category;
      return exercise.topic === input.topic;
    }

    return exercise.topic === input.topic || exercise.category === input.category;
  }) ?? null;
}

export function updateChildLearningExerciseStatus(exerciseId: string, learner: Learner, status: LearningExerciseStatus) {
  syncLearningExerciseCatalog();
  const exercise = getLearningExerciseCatalog().find((item) => item.id === exerciseId);
  if (!exercise) throw new Error('Harjutust ei leitud.');
  if (!exercise.learnerScope.includes(learner)) throw new Error('See harjutus ei ole sellele lapsele saadaval.');

  db.prepare(`
    INSERT INTO child_learning_exercise_settings (exerciseId, learner, status, updatedAt)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(exerciseId, learner) DO UPDATE SET
      status = excluded.status,
      updatedAt = excluded.updatedAt
  `).run(exerciseId, learner, status, nowIso());
}

export { isLearner };

export function isLearningExerciseStatus(value: unknown): value is LearningExerciseStatus {
  return value === 'hidden' || value === 'rotation' || value === 'permanent';
}
