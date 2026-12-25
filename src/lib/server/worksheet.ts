import db from '@/lib/db';
import { addAppDays, todayDateString } from '@/lib/appDate';
import { ENGLISH_VOCABULARY } from '@/lib/englishVocabulary';
import { generateJanneSession } from '@/lib/exercises/janneMath';
import { generateKasparMathSession } from '@/lib/exercises/kasparMath';
import { generateSiblingQuestion, questionContentKey } from '@/lib/exercises/siblingQuestion';
import { buildFirstSoundSession, JANNE_FIRST_SOUND_TASKS } from '@/lib/janneFirstSoundTasks';
import { JANNE_PICTURE_LOOKALIKES, JANNE_READING_PAIRS } from '@/lib/janneReadingPairs';
import { KASPAR_MATH_TOPICS, normalizeKasparMathTopicId } from '@/lib/kasparMathTopics';
import { kasparTextProblemPoolV5 } from '@/lib/kasparTextProblems';
import { KORRUTUSMANG_EXERCISE_ID } from '@/lib/korrutusmang/exercise';
import { getActiveLearningExerciseIds } from '@/lib/learningExercises';
import { seededRng, seedFromString, shuffleWithRng, shuffleWithSeed, type RNG } from '@/lib/random';
import { getMathLevel } from '@/lib/server/mathLevels';
import type { Learner } from '@/lib/shared/types';
import type { GeneratedQuestion } from '@/lib/types';
import { fillSection, mathWorksheetItem, worksheetHeight, type WorksheetItem } from '@/lib/worksheet/items';

// Prinditav tööleht (KO 23.12): one page of paper practice from the topics a
// child gets wrong most, with the answers on a second page. Built fresh from
// the stored attempts; nothing is saved and no stars are given.

export const WORKSHEET_WINDOW_DAYS = 60;
export const WORKSHEET_TOPICS = 3;
// The exercises' share of an A4 page: 297 mm less the margins, the header, the
// three section headings and some slack for printers with wider margins.
const BODY_MM = 198;
// Wrong questions repeated (with new numbers) before fresh ones of the topic.
const MAX_FROM_MISTAKES = 6;
const RECENT_MISTAKES = 15;

type SavedQuestion = Partial<GeneratedQuestion> & { isCorrect?: boolean; vocabularyId?: string };
type Evidence = { answered: number; wrong: number; mistakes: SavedQuestion[]; seen: SavedQuestion[] };

type Topic = {
  id: string;
  title: string;
  instruction: string;
  max: number;
  // Any of these switched on for the child puts the topic in play.
  exerciseIds: string[];
  build: (evidence: Evidence, seed: number) => WorksheetItem[];
};

export type WorksheetSection = {
  id: string;
  title: string;
  instruction: string;
  items: WorksheetItem[];
  // Null when the child has not practised it in the window.
  correctPercent: number | null;
  weak: boolean;
};
export type Worksheet = { learner: Learner; date: string; sheet: number; sections: WorksheetSection[] };

/* ---------------------------------------------------------------- topics */

const JANNE_SKILLS = [
  { id: 'loendamine', title: 'Loendamine', mode: 'Loendamine', exerciseId: 'janne.math.counting-20', instruction: 'Loe kokku ja kirjuta arv.' },
  { id: 'arvutamine-10', title: 'Arvutamine 10 piires', mode: 'Arvutamine 10 piires', exerciseId: 'janne.math.arvutamine.1', instruction: 'Arvuta.' },
  { id: 'arvutamine-20', title: 'Arvutamine 20 piires', mode: 'Arvutamine 20 piires', exerciseId: 'janne.math.arvutamine.2', instruction: 'Arvuta.' },
  { id: 'vordlemine', title: 'Suurem või väiksem', mode: 'Suurem või väiksem kuni 100', exerciseId: 'janne.math.arvutamine.3', instruction: 'Kirjuta arvude vahele <, > või =.' },
  { id: 'kellaaeg', title: 'Kellaaeg', mode: 'Kellaaeg', exerciseId: 'janne.math.kellaaeg', instruction: 'Mis kell on? Kirjuta kellaaeg.' }
] as const;
const JANNE_MIXED_EXERCISE = 'janne.math.arvutamine.4';
const JANNE_MIXED_SKILLS = new Set(['arvutamine-10', 'arvutamine-20', 'vordlemine']);

const KASPAR_INSTRUCTIONS: Record<string, string> = {
  korrutamine: 'Arvuta.',
  tekstulesanded: 'Lahenda ülesanded. Kirjuta tehe ja vastus.'
};
const KASPAR_MAX: Record<string, number> = { korrutamine: 18, tekstulesanded: 4 };

// The latest wrong answers, in another order on every sheet, so «Uued
// ülesanded» does not start with the same ones again.
function recentMistakes(evidence: Evidence, seed: number) {
  return shuffleWithSeed(evidence.mistakes.slice(0, RECENT_MISTAKES), seed);
}

function mathItems(evidence: Evidence, seed: number, sibling: (question: SavedQuestion, index: number, used: ReadonlySet<string>) => GeneratedQuestion | null, fresh: GeneratedQuestion[], workSpace = false) {
  const used = new Set<string>();
  const questions: GeneratedQuestion[] = [];
  for (const [index, mistake] of recentMistakes(evidence, seed).slice(0, MAX_FROM_MISTAKES).entries()) {
    const question = sibling(mistake, index, used);
    if (!question) continue;
    used.add(questionContentKey(question));
    questions.push(question);
  }
  return [...questions, ...fresh].map((question) => mathWorksheetItem(question, seed, { workSpace }));
}

function textProblem(mistake: SavedQuestion): GeneratedQuestion | null {
  const task = kasparTextProblemPoolV5.find((item) => item.id === String(mistake.id ?? '').replace(/-\d+$/u, ''));
  if (!task) return null;
  return { id: task.id, type: 'text-problem', category: 'Tekstülesanded', difficulty: 'Lihtne', question: task.question, kind: 'text', correctAnswer: 0, correctAnswerText: task.answer };
}

function kasparMathTopic({ id, name }: (typeof KASPAR_MATH_TOPICS)[number]): Topic {
  return {
    id,
    title: name,
    instruction: KASPAR_INSTRUCTIONS[id] ?? 'Kirjuta vastus joonele. Kui vastused on ette antud, tõmba õigele ring ümber.',
    max: KASPAR_MAX[id] ?? 12,
    exerciseIds: [`kaspar.math.${id}`],
    build: (evidence, seed) => mathItems(
      evidence,
      seed,
      (question, index, used) => id === 'tekstulesanded'
        ? textProblem(question)
        // A times-table fact is practised as itself, not as another fact.
        : id === 'korrutamine' && question.question && typeof question.correctAnswer === 'number'
        ? question as GeneratedQuestion
        : generateSiblingQuestion({ learner: 'kaspar', topic: id, category: 'Segaharjutus', question: question as GeneratedQuestion }, seed + index, used),
      generateKasparMathSession(id, 'Segaharjutus', getMathLevel('kaspar', id).level, 15, seed),
      // Four-digit sums are worked out in columns.
      id === 'arvud-10000-piires'
    )
  };
}

function janneMathTopic(skill: (typeof JANNE_SKILLS)[number]): Topic {
  return {
    id: skill.id,
    title: skill.title,
    instruction: skill.instruction,
    max: skill.id === 'loendamine' ? 6 : skill.id === 'kellaaeg' ? 12 : 18,
    exerciseIds: JANNE_MIXED_SKILLS.has(skill.id) ? [skill.exerciseId, JANNE_MIXED_EXERCISE] : [skill.exerciseId],
    build: (evidence, seed) => mathItems(
      evidence,
      seed,
      (question, index, used) => generateSiblingQuestion({ learner: 'janne', topic: skill.id, category: skill.mode, question: question as GeneratedQuestion }, seed + index, used),
      generateJanneSession(skill.mode, 24, seed)
    )
  };
}

// The words the child got wrong, then others they have met in the window.
function metWords<T extends { id: string }>(evidence: Evidence, pool: readonly T[], seed: number): T[] {
  const byId = new Map(pool.map((entry) => [entry.id, entry]));
  const pick = (questions: SavedQuestion[]) => questions.map((question) => byId.get(question.vocabularyId ?? String(question.id ?? '')));
  return [...new Set([...pick(recentMistakes(evidence, seed)), ...shuffleWithSeed(pick(evidence.seen), seed)])].filter((entry): entry is T => entry !== undefined);
}

const ENGLISH_TOPIC: Topic = {
  id: 'inglise-keel',
  title: 'Inglise keele sõnad',
  instruction: 'Kirjuta sõna eesti keeles.',
  max: 10,
  exerciseIds: ['kaspar.english.sprint'],
  build: (evidence, seed) => metWords(evidence, ENGLISH_VOCABULARY.filter((word) => !word.retired), seed)
    .map((word): WorksheetItem => ({ key: word.id, prompt: word.english, blank: 'line', answer: word.estonian, layout: 'short' }))
};

const FIRST_SOUND_TOPIC: Topic = {
  id: 'esimene-haalik',
  title: 'Esimene häälik',
  instruction: 'Mis häälikuga sõna algab? Tõmba õigele tähele ring ümber.',
  max: 12,
  exerciseIds: ['janne.reading.esimene-haalik'],
  build: (evidence, seed) => {
    const rng = seededRng(seed);
    return [...metWords(evidence, JANNE_FIRST_SOUND_TASKS, seed), ...buildFirstSoundSession(seed, 15)].map((task): WorksheetItem => ({
      key: task.id, prompt: '', blank: 'none', picture: { emoji: task.image, count: 1 }, options: shuffleWithRng(rng, task.options), answer: `${task.correctLetter} (${task.word})`, layout: 'picture'
    }));
  }
};

function pictureWordOptions(pair: (typeof JANNE_READING_PAIRS)[number], rng: RNG) {
  const clashes = (id: string) => JANNE_PICTURE_LOOKALIKES.some(([a, b]) => (a === pair.id && b === id) || (b === pair.id && a === id));
  const others = shuffleWithRng(rng, JANNE_READING_PAIRS.filter((other) => other.id !== pair.id && !clashes(other.id))).slice(0, 2);
  return shuffleWithRng(rng, [pair, ...others].map((other) => other.word));
}

const PICTURE_WORD_TOPIC: Topic = {
  id: 'pilt-ja-sona',
  title: 'Pilt ja sõna',
  instruction: 'Tõmba pildiga sobivale sõnale ring ümber.',
  max: 12,
  exerciseIds: ['janne.reading.pilt-ja-sona'],
  build: (evidence, seed) => {
    const rng = seededRng(seed);
    return [...metWords(evidence, JANNE_READING_PAIRS, seed), ...shuffleWithSeed(JANNE_READING_PAIRS, seed)].map((pair): WorksheetItem => ({
      key: pair.id, prompt: '', blank: 'none', picture: { emoji: pair.image, count: 1 }, options: pictureWordOptions(pair, rng), answer: pair.word, layout: 'picture'
    }));
  }
};

// Korrutusmäng keeps its own count per fact. For Kaspar it adds to the
// Korrutamine topic; for Janne, whose maths has none, it is one. The same table
// holds the sums of Arvutusmäng, which are not part of this topic.
type FactRow = { a: number; b: number; op: 'mul' | 'div'; seen: number; wrong: number };

function factItems(facts: FactRow[]) {
  return facts.map(({ a, b, op }) => mathWorksheetItem({
    id: `${a}${op}${b}`, category: 'Korrutamine', difficulty: 'Lihtne', question: op === 'mul' ? `${a} × ${b} = ?` : `${a} : ${b} = ?`, correctAnswer: op === 'mul' ? a * b : a / b
  }, 0));
}

const JANNE_FACTS_TOPIC: Topic = { id: 'korrutamine', title: 'Korrutamine', instruction: 'Arvuta.', max: 12, exerciseIds: [KORRUTUSMANG_EXERCISE_ID], build: () => [] };

const TOPICS: Record<Learner, Topic[]> = {
  kaspar: [...KASPAR_MATH_TOPICS.map(kasparMathTopic), ENGLISH_TOPIC],
  janne: [...JANNE_SKILLS.map(janneMathTopic), JANNE_FACTS_TOPIC, FIRST_SOUND_TOPIC, PICTURE_WORD_TOPIC]
};

/* -------------------------------------------------------------- evidence */

type AttemptRow = { subject: string | null; topic: string | null; category: string; questions: string };

function topicOf(learner: Learner, row: AttemptRow, question: SavedQuestion): string | null {
  if (row.subject === 'inglise-keel') return row.topic === 'sprint' ? ENGLISH_TOPIC.id : null;
  if (row.subject === 'lugemine') return learner === 'janne' ? row.topic : null;
  if (row.subject !== 'matemaatika') return null;
  if (learner === 'kaspar') return row.topic === 'arvud-10000' ? 'arvud-10000-piires' : normalizeKasparMathTopicId(row.topic);
  // A mixed session is counted by what each question practises.
  if (row.category === 'Segaülesanded') return question.kind === 'choice' ? 'vordlemine' : question.difficulty === 'Keskmine' ? 'arvutamine-20' : 'arvutamine-10';
  return JANNE_SKILLS.find((skill) => skill.mode === row.category)?.id ?? null;
}

function savedQuestions(json: string): SavedQuestion[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((question): question is SavedQuestion => typeof question === 'object' && question !== null) : [];
  } catch {
    return [];
  }
}

const emptyEvidence = (): Evidence => ({ answered: 0, wrong: 0, mistakes: [], seen: [] });

function collectEvidence(learner: Learner, since: string) {
  const evidence = new Map<string, Evidence>();
  const rows = db.prepare(`
    SELECT subject, topic, category, questions FROM attempts
    WHERE learner = ? AND deletedAt IS NULL AND createdAt >= ?
    ORDER BY createdAt DESC, id DESC
  `).all(learner, since) as AttemptRow[];
  for (const row of rows) {
    for (const question of savedQuestions(row.questions)) {
      const topic = topicOf(learner, row, question);
      if (!topic || typeof question.isCorrect !== 'boolean') continue;
      const entry = evidence.get(topic) ?? emptyEvidence();
      evidence.set(topic, entry);
      entry.answered += 1;
      entry.seen.push(question);
      if (question.isCorrect) continue;
      entry.wrong += 1;
      entry.mistakes.push(question);
    }
  }
  return evidence;
}

/* ----------------------------------------------------------------- build */

// The share of wrong answers, held back while there are only a few of them:
// one slip in two questions is not yet the child's weakest topic.
function weakness({ answered, wrong }: Evidence) {
  return wrong / (answered + 8);
}

export function buildWorksheet(learner: Learner, sheet: number, date = todayDateString()): Worksheet {
  const since = addAppDays(date, -WORKSHEET_WINDOW_DAYS);
  const active = getActiveLearningExerciseIds(learner);
  const evidence = collectEvidence(learner, since);
  const facts = active.has(KORRUTUSMANG_EXERCISE_ID)
    ? db.prepare("SELECT a, b, op, seen, wrong FROM korrutusmang_facts WHERE learner = ? AND lastSeenAt >= ? AND op IN ('mul', 'div') ORDER BY CAST(wrong AS REAL) / (seen + 2) DESC, factKey").all(learner, since) as FactRow[]
    : [];
  if (facts.length > 0) {
    const entry = evidence.get('korrutamine') ?? emptyEvidence();
    evidence.set('korrutamine', entry);
    for (const fact of facts) {
      entry.answered += fact.seen;
      entry.wrong += Math.min(fact.wrong, fact.seen);
    }
  }

  const candidates = TOPICS[learner]
    .filter((topic) => topic.exerciseIds.some((id) => active.has(id)) || (topic.id === 'korrutamine' && facts.length > 0))
    .map((topic) => ({ topic, evidence: evidence.get(topic.id) ?? emptyEvidence() }))
    // Stable sort: the weakest first, then the practised, then the rest.
    .sort((a, b) => weakness(b.evidence) - weakness(a.evidence) || Number(b.evidence.answered > 0) - Number(a.evidence.answered > 0));

  const sections: WorksheetSection[] = [];
  let remaining = BODY_MM;
  for (const { topic, evidence: found } of candidates) {
    if (sections.length === WORKSHEET_TOPICS) break;
    const seed = seedFromString(`${learner}:${date}:${sheet}:${topic.id}`);
    const weakFacts = topic.id === 'korrutamine' ? factItems(shuffleWithSeed(facts.filter((fact) => fact.wrong > 0).slice(0, 12), seed)) : [];
    const knownFacts = topic.id === 'korrutamine' && learner === 'janne' ? factItems(shuffleWithSeed(facts.filter((fact) => fact.wrong === 0), seed)) : [];
    const items = fillSection([...weakFacts, ...topic.build(found, seed), ...knownFacts], remaining / (WORKSHEET_TOPICS - sections.length), topic.max);
    if (items.length === 0) continue;
    // What a section leaves over goes to the ones after it.
    remaining -= worksheetHeight(items);
    sections.push({
      id: topic.id,
      title: topic.title,
      instruction: topic.instruction,
      items,
      correctPercent: found.answered > 0 ? Math.round(((found.answered - found.wrong) / found.answered) * 100) : null,
      weak: found.wrong > 0
    });
  }
  return { learner, date, sheet, sections };
}
