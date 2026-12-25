import { describe, expect, it } from 'vitest';
import { isYearReviewSeason, longestRun, mostImproved, reviewYear, yearReviewSlides, type YearReview } from '@/lib/yearReview';

const EMPTY: YearReview = {
  learner: 'janne', year: 2026, exercises: 0, questions: 0, correct: 0, months: [], bestDay: null, streak: null, favourites: [], improved: null,
  stars: 0, tasks: 0, trophies: 0, games: { places: 0, facts: 0, sums: 0, punktidWins: 0 }, stickers: { total: 0, golden: 0, sample: [] }, family: { exercises: 0, goals: 0 }
};
const rounds = (title: string, scores: number[]) => scores.map((score) => ({ title, score, questionCount: 10 }));

describe('year review', () => {
  it('is about the year that is ending in December and the last one after it', () => {
    expect([reviewYear('2026-11-30'), reviewYear('2026-12-01'), reviewYear('2027-01-05')]).toEqual([2025, 2026, 2026]);
    expect(['2026-12-14', '2026-12-15', '2027-01-31', '2027-02-01'].map(isYearReviewSeason)).toEqual([false, true, true, false]);
  });

  it('finds the longest run of days inside the year', () => {
    const days = new Set(['2025-12-30', '2025-12-31', '2026-01-01', '2026-03-01', '2026-03-02']);
    expect(longestRun(days, '2026-01-01', '2026-12-31')).toEqual({ days: 2, from: '2026-03-01', to: '2026-03-02' });
    expect(longestRun(new Set(), '2026-01-01', '2026-12-31')).toBeNull();
  });

  it('names the exercise that grew most, and nothing on thin evidence', () => {
    expect(mostImproved([...rounds('A', [5, 5, 7, 8, 9, 9]), ...rounds('B', [8, 8, 8, 9, 9, 9])])).toEqual({ title: 'A', before: 50, after: 90 });
    expect(mostImproved(rounds('A', [1, 5, 10]))).toBeNull();
    expect(mostImproved(rounds('A', [9, 9, 9, 9, 9, 9]))).toBeNull();
  });

  it('never shows a child a zero', () => {
    expect(yearReviewSlides(EMPTY).map((slide) => slide.id)).toEqual(['algus', 'lopp']);
  });

  it('uses the right singular after exactly one', () => {
    const slides = yearReviewSlides({
      ...EMPTY, exercises: 1, stars: 1, tasks: 1, trophies: 1, favourites: [{ title: 'Loendamine', times: 1 }],
      games: { places: 1, facts: 1, sums: 1, punktidWins: 1 }, stickers: { total: 1, golden: 1, sample: [] }
    });
    const text = JSON.stringify(slides);
    for (const phrase of ['"harjutuse"', '"tähe ⭐"', '1 tegevuse.', 'päevakarika ', '1 kord.', '1 koht selge', 'Korrutusmäng: 1 tehe selge', 'Arvutusmäng: 1 tehe selge', '1 võit"', '"uus kleeps"', '1 kuldne.']) expect(text).toContain(phrase);
  });
});
