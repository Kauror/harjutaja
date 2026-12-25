import type { Learner } from '@/lib/tasks';

// Korrutusmäng's entry in the exercise catalogue (learningExercises.ts). The
// parent shows or hides it per child, like every other exercise.
export const KORRUTUSMANG_EXERCISE_ID = 'shared.math.korrutusmang';

export function korrutusmangRoute(learner: Learner) {
  return `/${learner}/korrutusmang`;
}

// Arvutusmäng: adding and subtracting within 20, on the same engine. Made for
// Janne only; starts hidden like Korrutusmäng.
export const ARVUTUSMANG_EXERCISE_ID = 'janne.math.arvutusmang';
export const ARVUTUSMANG_LEARNER: Learner = 'janne';
export const ARVUTUSMANG_ROUTE = '/janne/arvutusmang';

export type KmGameInfo = { exerciseId: string; title: string; topic: string };

// What a round of each map is filed under: the exercise whose visibility and
// star rules apply, and the name history shows.
export const KM_GAME_INFO: Record<'korrutus' | 'arvutus', KmGameInfo> = {
  korrutus: { exerciseId: KORRUTUSMANG_EXERCISE_ID, title: 'Korrutusmäng', topic: 'korrutusmang' },
  arvutus: { exerciseId: ARVUTUSMANG_EXERCISE_ID, title: 'Arvutusmäng', topic: 'arvutusmang' }
};
