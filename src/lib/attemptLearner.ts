import { isLearner } from '@/lib/shared/types';
import { isJanneAttempt } from '@/lib/history';

// The fields an attempt row needs for deciding whose attempt it is. Both the
// server-side and the offline completion modules read the same shape.
export type LearnerAttributedAttempt = {
  category: string;
  learner?: string | null;
};

// Rows written before the learner column existed carry no learner, so the
// category decides for them.
export function attemptLearner(attempt: LearnerAttributedAttempt): 'kaspar' | 'janne' {
  if (isLearner(attempt.learner)) return attempt.learner;
  return isJanneAttempt(attempt.category, attempt.learner) ? 'janne' : 'kaspar';
}
