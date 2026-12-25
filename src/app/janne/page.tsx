import ChildHomeDashboard from '@/app/components/ChildHomeDashboard';
import { childExerciseCards } from '@/lib/childExerciseCards';
import { getCompletedExerciseCountsToday } from '@/lib/exerciseCompletion';
import { getActiveLearningExercises, getLearningExerciseCatalog, selectTodaysLearningExercises } from '@/lib/learningExercises';
import { getRemediationStatus } from '@/lib/remediation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default function JannePage() {
  // See KasparPage: the full catalogue keeps a hidden fixed exercise hidden.
  const catalogue = getLearningExerciseCatalog();
  const exercises = childExerciseCards('janne', selectTodaysLearningExercises(getActiveLearningExercises('janne'), 'janne'), catalogue);
  const completedExerciseCounts = getCompletedExerciseCountsToday('janne', exercises);
  // Only what is due today: smart review keeps a right answer away until its
  // next review day (see REMEDIATION_REVIEW_INTERVAL_DAYS).
  const remediation = getRemediationStatus('janne');
  const remediationHref = remediation.opens ? '/janne/kordamine' : undefined;

  return (
    <ChildHomeDashboard
      child={{ learner: 'janne', name: 'Janne', avatar: '👧' }}
      exercises={exercises}
      remediationHref={remediationHref}
      remediationCount={remediation.dueCount}
      remediationReviewCount={remediation.reviewCount}
      completedExerciseCounts={completedExerciseCounts}
    />
  );
}
