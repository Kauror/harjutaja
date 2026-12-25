import { describe, expect, it } from 'vitest';
import { adjustMagnitude, adjustmentNotice, approvalMeta, heldReasonLabel, offlineReviewReason, historySummary, learnerLabel, mergeHistoryPage, parseWeekdays, rewardsSummary, shortDayLabel } from './format';
import type { ParentHistoryAttempt } from './types';

const row = (id: number): ParentHistoryAttempt => ({ id, createdAt: '2026-10-01T10:00:00.000Z', learner: 'kaspar', category: 'Korrutamine', score: 5, questionCount: 5 });

describe('parent formatting', () => {
  it('labels learners, treating a legacy row without a learner as Kaspar', () => {
    expect(learnerLabel('kaspar')).toBe('Kaspar');
    expect(learnerLabel('janne')).toBe('Janne');
    expect(learnerLabel(null)).toBe('Kaspar');
  });

  it('shows the day on approvals from earlier days only', () => {
    expect(shortDayLabel('2026-10-13')).toBe('13.10');
    expect(approvalMeta({ points: 3, date: '2026-10-13', completedAt: null }, '2026-10-14')).toBe('+3 ⭐ · 13.10');
    expect(approvalMeta({ points: 3, date: '2026-10-14', completedAt: null }, '2026-10-14')).toBe('+3 ⭐');
  });

  it('agrees the adjustment notice with the number', () => {
    expect(adjustmentNotice('points', 'kaspar', 1, 1)).toBe('Kaspar: +1 täht.');
    expect(adjustmentNotice('points', 'janne', 1, 3)).toBe('Janne: +3 tähte.');
    expect(adjustmentNotice('trophies', 'kaspar', 1, 1)).toBe('Kaspar: +1 karikas.');
    expect(adjustmentNotice('trophies', 'kaspar', -1, 2)).toBe('Kaspari karikaid vähendati 2 võrra.');
    expect(adjustmentNotice('points', 'janne', -1, 1)).toBe('Janne tähti vähendati 1 võrra.');
  });

  it('reads the stepper amount as a positive whole number', () => {
    expect(adjustMagnitude('')).toBe(1);
    expect(adjustMagnitude('0')).toBe(1);
    expect(adjustMagnitude('4')).toBe(4);
    expect(adjustMagnitude('2.7')).toBe(2);
  });

  it('agrees section summaries with their counts', () => {
    expect(rewardsSummary(0)).toBe('Pole seadistatud');
    expect(rewardsSummary(1)).toBe('1 auhind');
    expect(historySummary(1, false)).toBe('1 harjutus');
    expect(historySummary(20, true)).toBe('Viimased 20 harjutust');
  });

  it('appends a history page without repeating rows, and replaces on a first page', () => {
    expect(mergeHistoryPage([row(3), row(2)], [row(2), row(1)], true).map((item) => item.id)).toEqual([3, 2, 1]);
    expect(mergeHistoryPage([row(3), row(2)], [row(9)], false).map((item) => item.id)).toEqual([9]);
  });

  it('parses stored weekdays defensively', () => {
    expect(parseWeekdays('[1,3]')).toEqual([1, 3]);
    expect(parseWeekdays('nope')).toEqual([]);
    expect(parseWeekdays(null)).toEqual([]);
  });
});

describe('review reasons', () => {
  it('names a late offline completion and a too-fast exercise in words', () => {
    expect(offlineReviewReason('late_completion')).toMatch(/varasemal päeval/);
    expect(offlineReviewReason('template_changed')).toBe('Tehtud võrguühenduseta · tegevus on vahepeal muutunud');
    expect(heldReasonLabel('too_fast')).toBe('vastatud ebatavaliselt kiiresti');
    expect(heldReasonLabel('clock_drift')).toBe('seadme kell oli vale');
    expect(heldReasonLabel('something_new')).toBe('vajab ülevaatust');
  });
});
