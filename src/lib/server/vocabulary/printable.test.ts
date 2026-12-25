import { beforeEach, describe, expect, it } from 'vitest';
import db from '@/lib/db';
import { getPrintableUnits } from '@/lib/server/vocabulary/printable';
import { addWord, createUnit, setWordRetired, updateUnit } from '@/lib/server/vocabulary/units';

type Stats = Partial<Record<'studyCorrect' | 'studyWrong' | 'testCorrect' | 'testWrong' | 'practiceCorrect' | 'needsPractice', number>>;

function word(unitId: string, english: string, stats?: Stats, learner = 'kaspar') {
  const row = addWord(unitId, { estonian: `${english} eesti`, english, pronunciation: '' });
  if (stats) {
    db.prepare(`
      INSERT INTO english_vocab_word_stats (learner, wordId, studyCorrect, studyWrong, testCorrect, testWrong, practiceCorrect, needsPractice, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2026-12-23T00:00:00.000Z')
    `).run(learner, row.id, stats.studyCorrect ?? 0, stats.studyWrong ?? 0, stats.testCorrect ?? 0, stats.testWrong ?? 0, stats.practiceCorrect ?? 0, stats.needsPractice ?? 0);
  }
  return row;
}

describe('printable English words', () => {
  beforeEach(() => {
    for (const table of ['english_vocab_word_stats', 'english_vocab_word_revisions', 'english_vocab_words', 'english_vocab_units']) db.prepare(`DELETE FROM ${table}`).run();
  });

  it('splits a unit into the words the child knows and does not know', () => {
    const unit = createUnit({ unitNumber: 3, title: 'Loomad' });
    updateUnit(unit.id, { published: false });
    word(unit.id, 'written right', { studyCorrect: 1, studyWrong: 2, testCorrect: 1 });
    word(unit.id, 'weak', { studyCorrect: 1, testCorrect: 3, testWrong: 1, needsPractice: 1 });
    word(unit.id, 'recovered', { testWrong: 1, practiceCorrect: 2 });
    word(unit.id, 'known card', { studyCorrect: 1 });
    word(unit.id, 'learned card', { studyCorrect: 1, studyWrong: 1 });
    word(unit.id, 'new');
    word(unit.id, 'known by the other child', { testCorrect: 1 }, 'janne');
    const [printed] = getPrintableUnits('kaspar');
    expect(printed).toMatchObject({ unitNumber: 3, started: true, published: false });
    expect(printed.words).toHaveLength(7);
    expect(printed.unknown.map((item) => item.english)).toEqual(['weak', 'learned card', 'new', 'known by the other child']);
  });

  it('gives a unit that has not been started as a whole', () => {
    const unit = createUnit({ unitNumber: 12, title: 'Kodu' });
    word(unit.id, 'house');
    word(unit.id, 'room');
    const [printed] = getPrintableUnits('kaspar');
    expect(printed.started).toBe(false);
    expect(printed.unknown).toEqual(printed.words);
  });

  it('leaves out hidden words and units without words', () => {
    createUnit({ unitNumber: 1, title: 'Tühi' });
    const unit = createUnit({ unitNumber: 2, title: 'Kool' });
    word(unit.id, 'school');
    setWordRetired(word(unit.id, 'old').id, true);
    expect(getPrintableUnits('kaspar').map((item) => [item.unitNumber, item.words.map((entry) => entry.english)])).toEqual([[2, ['school']]]);
  });
});
