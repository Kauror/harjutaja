import ChildHomeDashboard from '@/app/components/ChildHomeDashboard';
import { childExerciseCards } from '@/lib/childExerciseCards';
import { getCompletedExerciseCountsToday } from '@/lib/exerciseCompletion';
import { getActiveLearningExercises, getLearningExerciseCatalog, selectTodaysLearningExercises } from '@/lib/learningExercises';
import { getRemediationStatus } from '@/lib/remediation';
import { childLoodusopetusHref } from '@/lib/server/textbook/entry';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default function KasparPage() {
  // The full catalogue (not just the active pool) so a fixed exercise the
  // parent hid stays hidden — getActiveLearningExercises already drops it.
  const catalogue = getLearningExerciseCatalog();
  const exercises = childExerciseCards('kaspar', selectTodaysLearningExercises(getActiveLearningExercises('kaspar'), 'kaspar'), catalogue);
  const completedExerciseCounts = getCompletedExerciseCountsToday('kaspar', exercises);
  // Only what is due today: smart review keeps a right answer away until its
  // next review day (see REMEDIATION_REVIEW_INTERVAL_DAYS).
  const remediation = getRemediationStatus('kaspar');
  const remediationHref = remediation.opens ? '/kaspar/kordamine' : undefined;

  return (
    <ChildHomeDashboard
      child={{ learner: 'kaspar', name: 'Kaspar', avatar: '👦' }}
      exercises={exercises}
      remediationHref={remediationHref}
      remediationCount={remediation.dueCount}
      remediationReviewCount={remediation.reviewCount}
      completedExerciseCounts={completedExerciseCounts}
      loodusopetusHref={childLoodusopetusHref('kaspar') ?? undefined}
    />
  );
}
