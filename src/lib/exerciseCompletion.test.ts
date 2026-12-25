import { describe, expect, it } from 'vitest';
import { childExerciseCards } from '@/lib/childExerciseCards';
import { completedExerciseCountsFromAttempts, completedExerciseIdsFromAttempts } from '@/lib/exerciseCompletion';
import type { CatalogueEntry, Learner, LearningExerciseStatus } from '@/lib/shared/types';

function entry(id: string, learner: Learner, overrides: Partial<CatalogueEntry> = {}): CatalogueEntry {
  const status: LearningExerciseStatus = 'permanent';
  return {
    id,
    title: id,
    learnerScope: [learner],
    subject: 'matemaatika',
    topic: 'arvutamine',
    category: 'Segaülesanded',
    routePath: '/test',
    sortOrder: 100,
    childStatus: { kaspar: learner === 'kaspar' ? status : null, janne: learner === 'janne' ? status : null },
    ...overrides
  };
}

// Janne's four calculation cards are one topic split by category, exactly as
// STATIC_LEARNING_EXERCISES defines them. This shape is what made a single
// finished exercise tick all four boxes.
const JANNE_MATH_MODES = [
  'Arvutamine 10 piires',
  'Arvutamine 20 piires',
  'Suurem või väiksem kuni 100',
  'Segaülesanded'
];

const janneCatalogue = [
  ...JANNE_MATH_MODES.map((mode, index) => entry(`janne.math.arvutamine.${index + 1}`, 'janne', {
    title: mode,
    topic: 'arvutamine',
    category: mode,
    sortOrder: 300 + index
  })),
  entry('janne.math.counting-20', 'janne', { title: 'Loendamine', topic: 'loendamine', category: 'Loendamine' }),
  entry('janne.math.kellaaeg', 'janne', { title: 'Kellaaeg', topic: 'kellaaeg', category: 'Kellaaeg' })
];

const janneCards = childExerciseCards('janne', janneCatalogue);

const TODAY = new Date().toISOString();

describe('completedExerciseIdsFromAttempts', () => {
  it('marks only the calculation card the child actually finished', () => {
    const attempts = [{
      id: 1,
      createdAt: TODAY,
      learner: 'janne',
      subject: 'matemaatika',
      topic: 'arvutamine',
      category: 'Arvutamine 20 piires',
      exerciseId: 'janne.math.arvutamine.2'
    }];

    const completed = completedExerciseIdsFromAttempts(attempts, 'janne', janneCards);
    expect([...completed]).toEqual(['janne.math.arvutamine.2']);
  });

  it('still resolves a legacy attempt that predates exerciseId, using its category', () => {
    const attempts = [{
      id: 2,
      createdAt: TODAY,
      learner: 'janne',
      subject: 'matemaatika',
      topic: 'arvutamine',
      category: 'Suurem või väiksem kuni 100',
      exerciseId: null
    }];

    const completed = completedExerciseIdsFromAttempts(attempts, 'janne', janneCards);
    expect([...completed]).toEqual(['janne.math.arvutamine.3']);
  });

  it('marks nothing when an attempt cannot be attributed to a single card', () => {
    // No category to tell the four apart. Ticking all four is worse than
    // ticking none: the child loses three exercises they never did.
    const attempts = [{
      id: 3,
      createdAt: TODAY,
      learner: 'janne',
      subject: 'matemaatika',
      topic: 'arvutamine',
      category: '',
      exerciseId: null
    }];

    expect([...completedExerciseIdsFromAttempts(attempts, 'janne', janneCards)]).toEqual([]);
  });

  it('marks each finished card when the child does two of them', () => {
    const attempts = [
      { id: 4, createdAt: TODAY, learner: 'janne', subject: 'matemaatika', topic: 'arvutamine', category: 'Arvutamine 10 piires', exerciseId: 'janne.math.arvutamine.1' },
      { id: 5, createdAt: TODAY, learner: 'janne', subject: 'matemaatika', topic: 'kellaaeg', category: 'Kellaaeg', exerciseId: 'janne.math.kellaaeg' }
    ];

    const completed = completedExerciseIdsFromAttempts(attempts, 'janne', janneCards);
    expect([...completed].sort()).toEqual(['janne.math.arvutamine.1', 'janne.math.kellaaeg']);
  });

  it('ignores an attempt from yesterday', () => {
    const yesterday = new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString();
    const attempts = [{
      id: 6,
      createdAt: yesterday,
      learner: 'janne',
      subject: 'matemaatika',
      topic: 'arvutamine',
      category: 'Arvutamine 20 piires',
      exerciseId: 'janne.math.arvutamine.2'
    }];

    expect([...completedExerciseIdsFromAttempts(attempts, 'janne', janneCards)]).toEqual([]);
  });

  it('keeps Kaspar\'s distinct maths topics independent of each other', () => {
    const kasparCards = childExerciseCards('kaspar', [
      entry('kaspar.math.korrutamine', 'kaspar', { topic: 'korrutamine', category: 'Korrutamine' }),
      entry('kaspar.math.mustrid', 'kaspar', { topic: 'mustrid', category: 'Mustrid' })
    ]);
    const attempts = [{
      id: 7,
      createdAt: TODAY,
      learner: 'kaspar',
      subject: 'matemaatika',
      topic: 'mustrid',
      category: 'Mustrid',
      exerciseId: 'kaspar.math.mustrid'
    }];

    expect([...completedExerciseIdsFromAttempts(attempts, 'kaspar', kasparCards)]).toEqual(['kaspar.math.mustrid']);
  });
});

describe('completedExerciseCountsFromAttempts', () => {
  it('counts repeats of the same exercise rather than collapsing them', () => {
    const attempts = [1, 2, 3].map((n) => ({
      id: n,
      createdAt: TODAY,
      learner: 'janne',
      subject: 'matemaatika',
      topic: 'arvutamine',
      category: 'Arvutamine 10 piires',
      exerciseId: 'janne.math.arvutamine.1'
    }));

    expect(completedExerciseCountsFromAttempts(attempts, 'janne', janneCards))
      .toEqual({ 'janne.math.arvutamine.1': 3 });
  });

  it('keeps siblings apart while counting', () => {
    const attempts = [
      { id: 1, createdAt: TODAY, learner: 'janne', subject: 'matemaatika', topic: 'arvutamine', category: 'Arvutamine 10 piires', exerciseId: 'janne.math.arvutamine.1' },
      { id: 2, createdAt: TODAY, learner: 'janne', subject: 'matemaatika', topic: 'arvutamine', category: 'Arvutamine 10 piires', exerciseId: 'janne.math.arvutamine.1' },
      { id: 3, createdAt: TODAY, learner: 'janne', subject: 'matemaatika', topic: 'kellaaeg', category: 'Kellaaeg', exerciseId: 'janne.math.kellaaeg' }
    ];

    expect(completedExerciseCountsFromAttempts(attempts, 'janne', janneCards))
      .toEqual({ 'janne.math.arvutamine.1': 2, 'janne.math.kellaaeg': 1 });
  });

  it('credits nothing for an attempt it cannot attribute', () => {
    const attempts = [{ id: 1, createdAt: TODAY, learner: 'janne', subject: 'matemaatika', topic: 'arvutamine', category: '', exerciseId: null }];
    expect(completedExerciseCountsFromAttempts(attempts, 'janne', janneCards)).toEqual({});
  });
});
