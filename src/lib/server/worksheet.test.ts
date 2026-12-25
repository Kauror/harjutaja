import { beforeEach, describe, expect, it } from 'vitest';
import db from '@/lib/db';
import { generateJanneSession } from '@/lib/exercises/janneMath';
import { generateKasparMathSession } from '@/lib/exercises/kasparMath';
import { ENGLISH_VOCABULARY } from '@/lib/englishVocabulary';
import { getLearningExerciseCatalog, updateChildLearningExerciseStatus } from '@/lib/learningExercises';
import { KASPAR_MATH_TOPICS } from '@/lib/kasparMathTopics';
import type { Learner } from '@/lib/shared/types';
import { buildWorksheet, WORKSHEET_TOPICS } from '@/lib/server/worksheet';

// The parent's printable worksheet: which topics it takes, and that every
// question on it can be answered on paper and has its answer in the key.

const DATE = '2026-12-23';

function attempt(learner: Learner, subject: string, topic: string, category: string, questions: Array<Record<string, unknown>>, wrong: number, createdAt = '2026-12-20T10:00:00.000Z') {
  const saved = questions.map((question, index) => ({ ...question, isCorrect: index >= wrong, userAnswer: 'x' }));
  return db.prepare(`
    INSERT INTO attempts (createdAt, category, difficulty, questionCount, score, elapsedSeconds, questions, learner, subject, topic)
    VALUES (?, ?, 'Lihtne', ?, ?, 60, ?, ?, ?, ?)
  `).run(createdAt, category, saved.length, saved.length - wrong, JSON.stringify(saved), learner, subject, topic).lastInsertRowid;
}
const kasparMaths = (topic: string, wrong: number, createdAt?: string) => attempt('kaspar', 'matemaatika', topic, 'Segaharjutus', generateKasparMathSession(topic, 'Segaharjutus', 'Lihtne', 15, 5), wrong, createdAt);
const titles = (learner: Learner) => buildWorksheet(learner, 1, DATE).sections.map((section) => section.title);

beforeEach(() => {
  db.exec('DELETE FROM attempts; DELETE FROM korrutusmang_facts;');
  for (const learner of ['kaspar', 'janne'] as const) {
    for (const exercise of getLearningExerciseCatalog()) if (exercise.learnerScope.includes(learner)) updateChildLearningExerciseStatus(exercise.id, learner, 'rotation');
  }
});

describe('the worksheet topics', () => {
  it('are the ones with the largest share of wrong answers, weakest first', () => {
    kasparMaths('jagamine-kahekohaline-uhekohaline', 3);
    kasparMaths('ring-ja-ringjoon', 9);
    kasparMaths('mustrid', 6);
    kasparMaths('korrutamine', 0);
    kasparMaths('mootuhikud-pikkused', 1);
    const { sections } = buildWorksheet('kaspar', 1, DATE);
    expect(sections.map((section) => section.id)).toEqual(['ring-ja-ringjoon', 'mustrid', 'jagamine-kahekohaline-uhekohaline']);
    expect(sections[0]).toMatchObject({ correctPercent: 40, weak: true });
  });

  it('leave out what the parent has hidden from the child, old attempts and hidden results', () => {
    kasparMaths('ring-ja-ringjoon', 15);
    kasparMaths('mustrid', 15, '2026-09-01T10:00:00.000Z');
    db.prepare("UPDATE attempts SET deletedAt = '2026-12-21' WHERE id = ?").run(kasparMaths('korrutamine', 15));
    kasparMaths('tekstulesanded', 2);
    updateChildLearningExerciseStatus('kaspar.math.ring-ja-ringjoon', 'kaspar', 'hidden');
    const { sections } = buildWorksheet('kaspar', 1, DATE);
    expect(sections[0].id).toBe('tekstulesanded');
    expect(sections.map((section) => section.id)).not.toContain('ring-ja-ringjoon');
    expect(sections.slice(1).every((section) => section.correctPercent === null)).toBe(true);
  });

  it('counts a mixed session of Janne by what each question practises', () => {
    const mixed = generateJanneSession('Segaülesanded', 15, 3);
    const compareFirst = [...mixed].sort((a, b) => Number(b.kind === 'choice') - Number(a.kind === 'choice'));
    attempt('janne', 'matemaatika', 'arvutamine', 'Segaülesanded', compareFirst, 5);
    expect(titles('janne')[0]).toBe('Suurem või väiksem');
  });

  it('fills a full sheet for a child with no attempts at all', () => {
    for (const learner of ['kaspar', 'janne'] as const) {
      const { sections } = buildWorksheet(learner, 1, DATE);
      expect(sections).toHaveLength(WORKSHEET_TOPICS);
      expect(sections.every((section) => section.items.length > 0 && section.correctPercent === null && !section.weak)).toBe(true);
    }
  });
});

describe('the worksheet questions', () => {
  it('start from the facts and words the child got wrong', () => {
    const facts = generateKasparMathSession('korrutamine', 'Korrutamine', 'Lihtne', 15, 8);
    attempt('kaspar', 'matemaatika', 'korrutamine', 'Korrutamine', facts, 4);
    const words = ENGLISH_VOCABULARY.filter((word) => !word.retired).slice(10, 20);
    attempt('kaspar', 'inglise-keel', 'sprint', 'Inglise keel - sprint', words.map((word, index) => ({ id: `${index}:${word.id}`, vocabularyId: word.id, question: word.english })), 3);
    const { sections } = buildWorksheet('kaspar', 1, DATE);
    const section = (id: string) => sections.find((item) => item.id === id)!.items;
    expect(section('korrutamine').map((item) => item.prompt)).toEqual(expect.arrayContaining(facts.slice(0, 4).map((fact) => `${fact.left} × ${fact.right} =`)));
    expect(section('inglise-keel').slice(0, 3).map((item) => [item.prompt, item.answer]).sort()).toEqual(words.slice(0, 3).map((word) => [word.english, word.estonian]).sort());
  });

  it('take the weak facts of Korrutusmäng', () => {
    db.prepare(`INSERT INTO korrutusmang_facts (learner, factKey, a, b, op, seen, wrong, lastSeenAt) VALUES ('janne', '3x4', 3, 4, 'mul', 6, 5, '2026-12-20'), ('janne', '12d3', 12, 3, 'div', 6, 4, '2026-12-20')`).run();
    const { sections } = buildWorksheet('janne', 1, DATE);
    expect(sections[0]).toMatchObject({ id: 'korrutamine', weak: true });
    expect(sections[0].items.map((item) => `${item.prompt} ${item.answer}`).sort()).toEqual(['12 : 3 = 4', '3 × 4 = 12']);
  });

  it('leave the sums of Arvutusmäng out of Korrutamine', () => {
    const insert = db.prepare("INSERT INTO korrutusmang_facts (learner, factKey, a, b, op, seen, wrong, lastSeenAt) VALUES ('janne', ?, ?, ?, ?, 6, 5, '2026-12-20')");
    insert.run('3+8', 3, 8, 'add');
    insert.run('9-2', 9, 2, 'sub');
    expect(buildWorksheet('janne', 1, DATE).sections.map((item) => item.id)).not.toContain('korrutamine');
    insert.run('3x4', 3, 4, 'mul');
    const facts = buildWorksheet('janne', 1, DATE).sections.find((item) => item.id === 'korrutamine')!;
    expect(facts.items.map((item) => `${item.prompt} ${item.answer}`)).toEqual(['3 × 4 = 12']);
  });

  it('stay the same for one sheet number and change with the next', () => {
    kasparMaths('jagamine-kahekohaline-uhekohaline', 5);
    expect(buildWorksheet('kaspar', 1, DATE)).toEqual(buildWorksheet('kaspar', 1, DATE));
    expect(buildWorksheet('kaspar', 2, DATE).sections[0].items).not.toEqual(buildWorksheet('kaspar', 1, DATE).sections[0].items);
  });

  it('can each be answered on paper, once, with the answer in the key', () => {
    const cases: Array<[Learner, string]> = [
      ...KASPAR_MATH_TOPICS.map((topic): [Learner, string] => ['kaspar', topic.id]),
      ...['Loendamine', 'Arvutamine 10 piires', 'Arvutamine 20 piires', 'Suurem või väiksem kuni 100', 'Kellaaeg'].map((mode): [Learner, string] => ['janne', mode])
    ];
    for (const [learner, id] of cases) {
      db.exec('DELETE FROM attempts');
      if (learner === 'kaspar') kasparMaths(id, id === 'tekstulesanded' ? 3 : 8);
      else attempt('janne', 'matemaatika', 'arvutamine', id, generateJanneSession(id as 'Kellaaeg', 15, 5), 8);
      for (let sheet = 1; sheet <= 10; sheet += 1) {
        for (const { title, items } of buildWorksheet(learner, sheet, DATE).sections) {
          expect(new Set(items.map((item) => item.key)).size, title).toBe(items.length);
          for (const item of items) {
            const where = `${title}: ${item.prompt}`;
            expect(item.answer, where).toMatch(/\S/u);
            expect(item.answer, where).not.toBe('—');
            expect(Boolean(item.prompt || item.picture || item.clock), where).toBe(true);
            // Circled, or written on a line or in a gap.
            if (item.blank === 'none' && item.options) for (const part of item.answer.split(' / ')) expect(item.options.some((option) => option === part || part.startsWith(`${option} (`)), where).toBe(true);
            else if (item.blank === 'none') expect(item.prompt, where).toContain('______');
          }
        }
      }
    }
  });
});
