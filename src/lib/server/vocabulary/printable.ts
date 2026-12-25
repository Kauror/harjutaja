import db from '@/lib/db';
import type { Learner } from '@/lib/shared/types';
import { vocabUnitLabel } from '@/lib/vocabulary/constants';
import { listUnits, parseAccepted, type UnitRow } from '@/lib/server/vocabulary/units';

// The words of a unit for the parent's printed word sheet: the whole unit, or
// only the words the child does not know yet. Read only.

export type PrintableWord = {
  id: string;
  estonian: string;
  english: string;
  pronunciation: string;
  acceptedAnswers: string[];
  known: boolean;
};

export type PrintableUnit = {
  unitNumber: number;
  label: string;
  published: boolean;
  // False until the child has answered at least one of its words.
  started: boolean;
  words: PrintableWord[];
  unknown: PrintableWord[];
};

type Row = {
  id: string; unitId: string; estonian: string; english: string; pronunciation: string; acceptedAnswersJson: string;
  needsPractice: number | null; studyCorrect: number | null; studyWrong: number | null; typedCorrect: number | null;
};

// Known: written right in a test or in practice, or, while the unit has not
// been tested, recognised on the first study card. A word that is waiting in
// "Korda eksitud sõnu" is never known.
function isKnown(row: Row) {
  if (row.needsPractice === null || row.needsPractice === 1) return false;
  return Number(row.typedCorrect) > 0 || (Number(row.studyCorrect) > 0 && Number(row.studyWrong) === 0);
}

function printableUnit(unit: UnitRow, rows: Row[]): PrintableUnit {
  const words = rows.map((row) => ({
    id: row.id,
    estonian: row.estonian,
    english: row.english,
    pronunciation: row.pronunciation,
    acceptedAnswers: parseAccepted(row.acceptedAnswersJson),
    known: isKnown(row)
  }));
  return {
    unitNumber: unit.unitNumber,
    label: vocabUnitLabel(unit),
    published: Boolean(unit.published),
    started: rows.some((row) => row.needsPractice !== null),
    words,
    unknown: words.filter((word) => !word.known)
  };
}

// Every unit that has words, unpublished ones too: only the parent sees this.
export function getPrintableUnits(learner: Learner): PrintableUnit[] {
  const rows = db.prepare(`
    SELECT w.id, w.unitId, w.estonian, w.english, w.pronunciation, w.acceptedAnswersJson,
      s.needsPractice, s.studyCorrect, s.studyWrong, s.testCorrect + s.practiceCorrect AS typedCorrect
    FROM english_vocab_words w
    LEFT JOIN english_vocab_word_stats s ON s.wordId = w.id AND s.learner = ?
    WHERE w.retiredAt IS NULL
    ORDER BY w.position ASC
  `).all(learner) as Row[];
  return listUnits()
    .map((unit) => printableUnit(unit, rows.filter((row) => row.unitId === unit.id)))
    .filter((unit) => unit.words.length > 0);
}
