import { appDateRange } from '@/lib/appDate';
import { formatStars } from '@/lib/formatStars';
import { dayWord, exerciseWord, starWord, taskWord } from '@/lib/history';
import { CHILD_PROFILES } from '@/lib/profiles';
import type { Learner } from '@/lib/shared/types';

// "Minu aasta" (KO, 23.12): a swipe-through review of a child's year. The
// parent switches it on per child; the child's page then shows a card for it
// until a week after they first opened it, because the children click through
// things without reading. Client-safe: the numbers come from
// lib/server/yearReview.ts, the slides are built here.

// How many days the card stays, the day the child first opens the review included.
export const YEAR_REVIEW_DAYS = 7;

export const yearReviewPage = (learner: Learner) => `${CHILD_PROFILES[learner].home}/minu-aasta` as const;

// Which year a review shown on `today` is about: from December the year that is
// ending, before that the year that ended.
export function reviewYear(today: string): number {
  const year = Number(today.slice(0, 4));
  return today.slice(5, 7) === '12' ? year : year - 1;
}

// The parent's Täna card is there only around New Year.
export function isYearReviewSeason(today: string): boolean {
  const monthDay = today.slice(5);
  return monthDay >= '12-15' || monthDay <= '01-31';
}

// What the child's page needs to know. `key` changes each time the parent
// switches the review on, so the invitation opens again.
export type YearReviewNotice = { open: false } | { open: true; year: number; key: string; seen: boolean; daysLeft: number | null };

export type YearReviewSwitch = {
  on: boolean;
  // App date the child first opened it; null while they have not.
  firstOpened: string | null;
  // Last day the child sees the card; null until they open it.
  lastDay: string | null;
};
export type YearReviewSwitches = { year: number; season: boolean; children: Record<Learner, YearReviewSwitch> };

export type YearReview = {
  learner: Learner;
  year: number;
  exercises: number;
  questions: number;
  correct: number;
  // One entry per month from the child's first active month to the last one.
  months: Array<{ month: number; exercises: number }>;
  bestDay: { date: string; exercises: number } | null;
  streak: { days: number; from: string; to: string } | null;
  favourites: Array<{ title: string; times: number }>;
  improved: { title: string; before: number; after: number } | null;
  stars: number;
  tasks: number;
  trophies: number;
  games: { places: number; facts: number; sums: number; punktidWins: number };
  stickers: { total: number; golden: number; sample: string[] };
  family: { exercises: number; goals: number };
};

export type YearReviewTone = 'indigo' | 'madder' | 'woad' | 'mustard' | 'rose' | 'night';
export type YearReviewMotif = 'star' | 'diamond' | 'zigzag' | 'cross';
export type YearReviewSlide = {
  id: string;
  tone: YearReviewTone;
  motif: YearReviewMotif;
  kicker: string;
  // A number that counts up, or a name, shown huge.
  number?: number;
  title?: string;
  unit?: string;
  notes: string[];
  months?: YearReview['months'];
  bars?: Array<{ label: string; percent: number }>;
  list?: Array<{ emoji: string; text: string }>;
  stickers?: string[];
};

const MONTHS = ['Jaanuar', 'Veebruar', 'Märts', 'Aprill', 'Mai', 'Juuni', 'Juuli', 'August', 'September', 'Oktoober', 'November', 'Detsember'];
export const MONTH_LETTERS = ['J', 'V', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

function dayMonth(date: string) {
  return `${Number(date.slice(8, 10))}. ${MONTHS[Number(date.slice(5, 7)) - 1].toLowerCase()}`;
}

const one = (count: number, single: string, many: string) => `${count} ${count === 1 ? single : many}`;
// What the child did is the object of the sentence, which takes the genitive
// after 1 ("tegid 1 harjutuse"), unlike the bare counts in lib/history.ts.
const didExercises = (count: number) => (count === 1 ? 'harjutuse' : exerciseWord(count));

// The slides of one review, in order. A slide with nothing to show is left
// out, so a child is never told "0".
export function yearReviewSlides(review: YearReview): YearReviewSlide[] {
  const name = CHILD_PROFILES[review.learner].name;
  const slides: YearReviewSlide[] = [{
    id: 'algus', tone: 'indigo', motif: 'star', kicker: `${name}, siin on`, title: `sinu aasta ${review.year}`,
    notes: ['Vaatame, mida kõike sa tegid!']
  }];

  if (review.exercises > 0) {
    slides.push({
      id: 'harjutused', tone: 'madder', motif: 'diamond', kicker: 'Sel aastal tegid sa', number: review.exercises, unit: didExercises(review.exercises),
      notes: review.questions > 0 ? [`Vastasid ${review.questions} küsimusele, neist ${review.correct} õigesti.`] : []
    });
    const best = review.months.reduce((top, item) => (item.exercises > top.exercises ? item : top), review.months[0]);
    if (best && review.months.filter((item) => item.exercises > 0).length > 1) {
      slides.push({
        id: 'kuud', tone: 'woad', motif: 'zigzag', kicker: 'Sinu kõige usinam kuu oli', title: MONTHS[best.month - 1].toLowerCase(), months: review.months,
        notes: [
          `Siis tegid sa ${best.exercises} ${didExercises(best.exercises)}.`,
          ...(review.bestDay && review.bestDay.exercises >= 3 ? [`Kõige tegusam päev: ${dayMonth(review.bestDay.date)}, ${review.bestDay.exercises} ${exerciseWord(review.bestDay.exercises)}.`] : [])
        ]
      });
    }
  }
  if (review.streak && review.streak.days >= 2) {
    slides.push({
      id: 'seeria', tone: 'mustard', motif: 'cross', kicker: 'Sinu pikim õpiseeria oli', number: review.streak.days, unit: `${dayWord(review.streak.days)} järjest 🔥`,
      notes: [`${dayMonth(review.streak.from)} – ${dayMonth(review.streak.to)}`]
    });
  }
  if (review.favourites.length > 0) {
    const [first, ...rest] = review.favourites;
    slides.push({
      id: 'lemmik', tone: 'rose', motif: 'star', kicker: 'Kõige rohkem harjutasid', title: first.title,
      notes: [`Tegid seda ${one(first.times, 'kord', 'korda')}.`],
      list: rest.map((item, index) => ({ emoji: index === 0 ? '🥈' : '🥉', text: `${item.title}, ${one(item.times, 'kord', 'korda')}` }))
    });
  }
  if (review.improved) {
    slides.push({
      id: 'areng', tone: 'indigo', motif: 'zigzag', kicker: 'Siin läksid kõige rohkem edasi', title: review.improved.title, notes: ['Nii palju vastuseid oli õigesti:'],
      bars: [{ label: 'Alguses', percent: review.improved.before }, { label: 'Nüüd', percent: review.improved.after }]
    });
  }
  if (review.stars > 0) {
    slides.push({
      id: 'tahed', tone: 'mustard', motif: 'star', kicker: 'Teenisid', number: review.stars, unit: `${formatStars(review.stars) === '1' ? 'tähe' : starWord(formatStars(review.stars))} ⭐`,
      notes: review.tasks > 0 ? [`Lisaks tegid ära ${review.tasks} ${review.tasks === 1 ? 'tegevuse' : taskWord(review.tasks)}.`] : []
    });
  }
  if (review.trophies > 0) {
    slides.push({
      id: 'karikad', tone: 'madder', motif: 'cross', kicker: 'Võitsid', number: review.trophies, unit: `${review.trophies === 1 ? 'päevakarika' : 'päevakarikat'} 🏆`, notes: []
    });
  }
  const games = [
    ...(review.games.places > 0 ? [{ emoji: '🗺️', text: `Kaardimäng: ${one(review.games.places, 'koht', 'kohta')} selge` }] : []),
    ...(review.games.facts > 0 ? [{ emoji: '👑', text: `Korrutusmäng: ${one(review.games.facts, 'tehe', 'tehet')} selge` }] : []),
    ...(review.games.sums > 0 ? [{ emoji: '🍓', text: `Arvutusmäng: ${one(review.games.sums, 'tehe', 'tehet')} selge` }] : []),
    ...(review.games.punktidWins > 0 ? [{ emoji: '🔵', text: `Punktid: ${one(review.games.punktidWins, 'võit', 'võitu')}` }] : [])
  ];
  if (games.length > 0) slides.push({ id: 'mangud', tone: 'woad', motif: 'diamond', kicker: 'Ja mängudes', title: 'Said palju selgeks', notes: [], list: games });
  if (review.stickers.total > 0) {
    slides.push({
      id: 'kleepsud', tone: 'rose', motif: 'diamond', kicker: 'Sinu albumis on', number: review.stickers.total, unit: review.stickers.total === 1 ? 'uus kleeps' : 'uut kleepsu',
      notes: review.stickers.golden > 0 ? [`Neist ${one(review.stickers.golden, 'kuldne', 'kuldset')}.`] : [], stickers: review.stickers.sample
    });
  }
  if (review.family.exercises > review.exercises && review.exercises > 0) {
    slides.push({
      id: 'koos', tone: 'indigo', motif: 'cross', kicker: 'Kaspar ja Janne tegid koos', number: review.family.exercises, unit: didExercises(review.family.exercises),
      notes: review.family.goals > 0 ? [`Ühine eesmärk sai täis ${review.family.goals} nädalal.`] : []
    });
  }
  slides.push({ id: 'lopp', tone: 'night', motif: 'star', kicker: `Tubli töö, ${name}!`, title: 'Head uut aastat!', notes: [] });
  return slides;
}

// The longest run of consecutive days in `days` that falls in the year, or null.
export function longestRun(days: ReadonlySet<string>, from: string, to: string): YearReview['streak'] {
  let best: YearReview['streak'] = null;
  let start: string | null = null;
  let length = 0;
  for (const date of appDateRange(from, to)) {
    if (!days.has(date)) {
      start = null;
      length = 0;
      continue;
    }
    start ??= date;
    length += 1;
    if (!best || length > best.days) best = { days: length, from: start, to: date };
  }
  return best;
}

export type ScoredAttempt = { title: string; score: number; questionCount: number };

// The exercise whose share of right answers grew the most: the first third of
// the year's rounds against the last third (at most ten each). Too few rounds or
// a gain under five points is luck, not progress, and is not claimed.
const MIN_ROUNDS = 6;
const MAX_SIDE = 10;
const MIN_GAIN = 5;

export function mostImproved(attempts: readonly ScoredAttempt[]): YearReview['improved'] {
  const byTitle = new Map<string, ScoredAttempt[]>();
  for (const attempt of attempts) {
    if (attempt.questionCount > 0) byTitle.set(attempt.title, [...(byTitle.get(attempt.title) ?? []), attempt]);
  }
  const share = (rows: ScoredAttempt[]) => Math.round(rows.reduce((sum, row) => sum + row.score, 0) / rows.reduce((sum, row) => sum + row.questionCount, 0) * 100);
  let best: YearReview['improved'] = null;
  for (const [title, rows] of byTitle) {
    if (rows.length < MIN_ROUNDS) continue;
    const side = Math.min(MAX_SIDE, Math.floor(rows.length / 3));
    const before = share(rows.slice(0, side));
    const after = share(rows.slice(-side));
    if (after - before >= MIN_GAIN && (!best || after - before > best.after - best.before)) best = { title, before, after };
  }
  return best;
}
