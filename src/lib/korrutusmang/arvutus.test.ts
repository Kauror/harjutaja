import { describe, expect, it } from 'vitest';
import { seededRng } from '@/lib/random';
import { explainAdd, explainSub, reviewSum } from '@/lib/korrutusmang/arvutus';
import { factKey } from '@/lib/korrutusmang/facts';
import { levelStates, startWorldOf, worldOpen } from '@/lib/korrutusmang/rules';
import { AM_WORLDS, findLevel, gameOfFact, gameOfWorld, generateRound, KM_WORLDS, reviewSlots, worldsOf } from '@/lib/korrutusmang/worlds';
import type { KmQuestion } from '@/lib/korrutusmang/types';

const LEVELS = AM_WORLDS.flatMap((world) => world.levels);
const SEEDS = Array.from({ length: 40 }, (_, index) => index * 7919 + 3);

// Works the sum out from the fact alone, so a maker that prints one thing and
// answers another is caught.
function expected(question: KmQuestion): string {
  const fact = question.fact!;
  const value = fact.op === 'add' ? fact.a + fact.b : fact.a - fact.b;
  const numbers = (question.prompt.match(/\d+/gu) ?? []).map(Number);
  if (question.options.includes('Õige')) {
    const shown = numbers[2];
    return shown === value ? 'Õige' : 'Vale';
  }
  // "a + ? = c" and "a − ? = c" ask for the second number.
  if (/[+−] \?/u.test(question.prompt)) return String(fact.op === 'add' ? numbers[1] - numbers[0] : numbers[0] - numbers[1]);
  // "a + b = c. Mis on c − b?" asks for a.
  if (question.prompt.includes('Mis on')) return String(numbers[0]);
  return String(value);
}

describe('Arvutusmäng', () => {
  it('has five worlds of eight levels, each ending in a boss', () => {
    expect(AM_WORLDS).toHaveLength(5);
    for (const world of AM_WORLDS) {
      expect(world.levels).toHaveLength(8);
      expect(world.levels.map((level) => level.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(world.levels.filter((level) => level.kind === 'boss').map((level) => level.index)).toEqual([8]);
      expect(gameOfWorld(world.id)).toBe('arvutus');
    }
    expect(new Set(LEVELS.map((level) => level.id)).size).toBe(40);
    expect(new Set(LEVELS.map((level) => level.title)).size).toBe(40);
    expect(KM_WORLDS.every((world) => gameOfWorld(world.id) === 'korrutus')).toBe(true);
    expect(worldsOf('arvutus')).toBe(AM_WORLDS);
  });

  it('never shares a level id or a fact key with Korrutusmäng', () => {
    const korrutus = new Set(KM_WORLDS.flatMap((world) => world.levels.map((level) => level.id)));
    expect(LEVELS.some((level) => korrutus.has(level.id))).toBe(false);
    expect(factKey({ a: 3, b: 4, op: 'add' })).toBe('3p4');
    expect(factKey({ a: 7, b: 4, op: 'sub' })).toBe('7m4');
    expect(factKey({ a: 3, b: 4, op: 'mul' })).toBe('3x4');
    expect(factKey({ a: 12, b: 4, op: 'div' })).toBe('12d4');
  });

  it('asks only sums within 20 with a right answer, a fact and a full explanation', () => {
    for (const level of LEVELS) {
      for (const seed of SEEDS) {
        const questions = generateRound(level.id, seed);
        expect(questions).toHaveLength(level.questionCount);
        for (const question of questions) {
          const where = `${level.id} seed ${seed}: ${question.prompt}`;
          expect(question.fact, where).toBeDefined();
          const fact = question.fact!;
          expect(gameOfFact(fact), where).toBe('arvutus');
          if (fact.op === 'add') {
            expect(fact.a, where).toBeLessThanOrEqual(fact.b);
            expect(fact.a + fact.b, where).toBeLessThanOrEqual(20);
          } else {
            expect(fact.b, where).toBeLessThanOrEqual(fact.a);
            expect(fact.a, where).toBeLessThanOrEqual(20);
          }
          expect(fact.a, where).toBeGreaterThanOrEqual(0);
          expect(fact.b, where).toBeGreaterThanOrEqual(0);
          expect(question.answer, where).toBe(expected(question));
          for (const value of (question.prompt.match(/\d+/gu) ?? []).map(Number)) expect(value, where).toBeLessThanOrEqual(20);
          if (question.input === 'choice') {
            expect(question.options, where).toContain(question.answer);
            expect(new Set(question.options).size, where).toBe(question.options.length);
            expect(question.options.length, where).toBeGreaterThanOrEqual(2);
          } else {
            expect(question.options, where).toEqual([]);
            expect(question.prompt, where).toContain('?');
          }
          for (const part of [question.explanation.what, question.explanation.how, question.explanation.why]) {
            expect(part.length, where).toBeGreaterThan(8);
            expect(part, where).not.toMatch(/undefined|NaN|-\d/u);
          }
          if (question.visual?.kind === 'things') expect(question.visual.count + question.visual.more, where).toBeLessThanOrEqual(10);
          if (question.visual?.kind === 'frames') expect(question.visual.filled + question.visual.extra, where).toBeLessThanOrEqual(20);
        }
      }
    }
  });

  it('keeps the first two worlds within 10 and never writes the number 1 into a story', () => {
    for (const level of AM_WORLDS.slice(0, 2).flatMap((world) => world.levels)) {
      for (const seed of SEEDS) {
        for (const question of generateRound(level.id, seed)) {
          for (const value of (question.prompt.match(/\d+/gu) ?? []).map(Number)) expect(value, question.prompt).toBeLessThanOrEqual(10);
        }
      }
    }
    for (const level of LEVELS) {
      for (const seed of SEEDS) {
        for (const question of generateRound(level.id, seed)) {
          if (!question.prompt.includes('Mitu')) continue;
          expect(question.prompt, question.prompt).not.toMatch(/(^|\s)1(\s|\.)/u);
        }
      }
    }
  });

  it('makes the same round from the same seed', () => {
    for (const level of LEVELS) expect(generateRound(level.id, 4242)).toEqual(generateRound(level.id, 4242));
  });

  it('explains every sum within 20 with numbers that add up', () => {
    const sumsIn = (text: string) => [...text.matchAll(/(\d+) ([+−]) (\d+) = (\d+)/gu)];
    for (let a = 0; a <= 20; a += 1) {
      for (let b = 0; a + b <= 20; b += 1) {
        const explanation = explainAdd(a, b);
        for (const [, left, sign, right, result] of sumsIn(`${explanation.how} ${explanation.why}`)) {
          expect(sign === '+' ? Number(left) + Number(right) : Number(left) - Number(right), `${a} + ${b}: ${explanation.how}`).toBe(Number(result));
        }
        expect(explanation.how, `${a} + ${b}`).toContain(String(a + b));
      }
      for (let b = 0; b <= a; b += 1) {
        const explanation = explainSub(a, b);
        for (const [, left, sign, right, result] of sumsIn(`${explanation.how} ${explanation.why}`)) {
          expect(sign === '+' ? Number(left) + Number(right) : Number(left) - Number(right), `${a} − ${b}: ${explanation.how}`).toBe(Number(result));
        }
        expect(`${explanation.how}`, `${a} − ${b}`).toContain(String(a - b));
      }
    }
  });

  it('repeats only its own weak sums, and Korrutusmäng only its own tables', () => {
    const review = [{ a: 3, b: 7, op: 'mul' as const }, { a: 8, b: 5, op: 'add' as const }, { a: 13, b: 5, op: 'sub' as const }];
    const level = findLevel('a2-l5')!;
    expect(reviewSlots(level)).toBe(2);
    const round = generateRound(level.id, 11, review);
    expect(round.filter((question) => question.review).map((question) => factKey(question.fact!))).toEqual(['5p8', '13m5']);
    const tables = generateRound('w2-l2', 11, review);
    expect(tables.filter((question) => question.review).map((question) => factKey(question.fact!))).toEqual(['3x7']);
    expect(reviewSlots(findLevel('a1-l2')!)).toBe(0);
    expect(reviewSlots(findLevel('a3-l8')!)).toBe(0);
    const again = reviewSum(seededRng(1), 'r', { a: 5, b: 8, op: 'add' });
    expect(again.answer).toBe('13');
    expect(again.input).toBe('number');
  });

  it('opens its own first world for both children and each next one with the boss', () => {
    for (const learner of ['janne', 'kaspar'] as const) expect(startWorldOf(AM_WORLDS, learner)).toBe(AM_WORLDS[0].id);
    expect(startWorldOf(KM_WORLDS, 'janne')).toBe(1);
    const start = startWorldOf(AM_WORLDS, 'janne');
    const none = new Map<string, number>();
    expect(AM_WORLDS.map((world) => worldOpen(AM_WORLDS, world.id, start, none))).toEqual([true, false, false, false, false]);
    expect(levelStates(AM_WORLDS[0], start, none)).toMatchObject({ 'a1-l1': 'open', 'a1-l2': 'locked' });
    const bossWon = new Map<string, number>(AM_WORLDS[0].levels.map((level) => [level.id, 2]));
    expect(worldOpen(AM_WORLDS, AM_WORLDS[1].id, start, bossWon)).toBe(true);
    // Crowns on Korrutusmäng's map open nothing here.
    const korrutusOnly = new Map<string, number>(KM_WORLDS.flatMap((world) => world.levels.map((level) => [level.id, 3] as [string, number])));
    expect(worldOpen(AM_WORLDS, AM_WORLDS[1].id, start, korrutusOnly)).toBe(false);
  });
});
