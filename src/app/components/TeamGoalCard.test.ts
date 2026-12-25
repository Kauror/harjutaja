import { describe, expect, it } from 'vitest';
import { teamGoalStatus } from '@/app/components/TeamGoalCard';
import type { TeamGoalView } from '@/lib/teamGoal';

const base: TeamGoalView = {
  enabled: true, weekStart: '2026-12-14', weekEnd: '2026-12-20', weekRange: '14.12–20.12',
  counts: { kaspar: 0, janne: 0 }, total: 0, target: 20, minEach: 5, rewardStars: 2,
  holiday: null, doubled: false, reached: false, awarded: false
};

describe('team goal status line', () => {
  it('counts down with the right Estonian agreement', () => {
    expect(teamGoalStatus({ ...base, counts: { kaspar: 10, janne: 9 }, total: 19 })).toBe('Veel 1 harjutus');
    expect(teamGoalStatus({ ...base, counts: { kaspar: 3, janne: 4 }, total: 7 })).toBe('Veel 13 harjutust');
  });

  it('names the child still short of the minimum once the total is there', () => {
    expect(teamGoalStatus({ ...base, counts: { kaspar: 18, janne: 4 }, total: 22 })).toBe('Jannel on veel vaja 1 harjutus');
    expect(teamGoalStatus({ ...base, counts: { kaspar: 2, janne: 20 }, total: 22 })).toBe('Kasparul on veel vaja 3 harjutust');
  });

  it('celebrates a reached goal', () => {
    expect(teamGoalStatus({ ...base, reached: true, rewardStars: 4 })).toBe('Tehtud! Mõlemale +4 ⭐');
  });
});
