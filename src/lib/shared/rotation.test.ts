import { describe, it, expect } from 'vitest';
import {
  selectTodaysLearningExercises,
  selectTodaysLearningExercisesVersioned,
  DAILY_EXERCISE_LIMIT,
  UnsupportedRotationAlgorithmError
} from '@/lib/shared/rotation';
import type { CatalogueEntry, Learner } from '@/lib/shared/types';

function entry(id: string, sortOrder: number, learner: Learner, status: 'rotation' | 'permanent'): CatalogueEntry {
  return {
    id,
    title: id,
    learnerScope: [learner],
    subject: 'matemaatika',
    topic: id,
    category: id,
    routePath: '/x',
    sortOrder,
    childStatus: { kaspar: learner === 'kaspar' ? status : null, janne: learner === 'janne' ? status : null }
  };
}

const pool: CatalogueEntry[] = Array.from({ length: 8 }, (_, i) => entry(`kaspar.${i}`, 100 + i, 'kaspar', 'rotation'));

describe('selectTodaysLearningExercises', () => {
  it('is stable for the same child/date/catalogue', () => {
    const a = selectTodaysLearningExercises(pool, 'kaspar', '2026-07-11');
    const b = selectTodaysLearningExercises(pool, 'kaspar', '2026-07-11');
    expect(a.map((e) => e.id)).toEqual(b.map((e) => e.id));
    expect(a).toHaveLength(DAILY_EXERCISE_LIMIT);
  });

  it('can change on the next date', () => {
    const today = selectTodaysLearningExercises(pool, 'kaspar', '2026-07-11').map((e) => e.id).join(',');
    // Find at least one different subsequent day (deterministic reshuffle).
    const changed = ['2026-07-12', '2026-07-13', '2026-07-14', '2026-07-15']
      .some((d) => selectTodaysLearningExercises(pool, 'kaspar', d).map((e) => e.id).join(',') !== today);
    expect(changed).toBe(true);
  });

  it('keeps Kaspar and Janne independent', () => {
    const mixed = [...pool, ...Array.from({ length: 6 }, (_, i) => entry(`janne.${i}`, 300 + i, 'janne', 'rotation'))];
    const kaspar = selectTodaysLearningExercises(mixed, 'kaspar', '2026-07-11');
    const janne = selectTodaysLearningExercises(mixed, 'janne', '2026-07-11');
    expect(kaspar.every((e) => e.id.startsWith('kaspar.'))).toBe(true);
    expect(janne.every((e) => e.id.startsWith('janne.'))).toBe(true);
  });

  it('always includes permanent exercises', () => {
    const withPermanent = [entry('kaspar.perm', 50, 'kaspar', 'permanent'), ...pool];
    for (const date of ['2026-07-11', '2026-07-12', '2026-07-13']) {
      const chosen = selectTodaysLearningExercises(withPermanent, 'kaspar', date).map((e) => e.id);
      expect(chosen).toContain('kaspar.perm');
      expect(chosen.length).toBeLessThanOrEqual(DAILY_EXERCISE_LIMIT);
    }
  });

  it('honours the daily limit carried by a catalogue grant', () => {
    const chosen = selectTodaysLearningExercisesVersioned({
      exercises: pool,
      learner: 'kaspar',
      date: '2026-07-11',
      limit: 2,
      algorithmVersion: 1,
      catalogueVersion: 'catalogue-a'
    });
    expect(chosen).toHaveLength(2);
  });

  it('fails closed for an unsupported catalogue algorithm', () => {
    expect(() => selectTodaysLearningExercisesVersioned({
      exercises: pool,
      learner: 'kaspar',
      date: '2026-07-11',
      limit: 4,
      algorithmVersion: 99,
      catalogueVersion: 'future'
    })).toThrow(UnsupportedRotationAlgorithmError);
  });
});
