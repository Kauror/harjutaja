import { describe, expect, it } from 'vitest';
import {
  generateLogicSession as generateSession,
  LOGIC_GENERATOR_VERSION,
  LOGIC_GENERATOR_VERSION_V1,
  LOGIC_GENERATOR_VERSION_V2,
  LOGIC_GENERATOR_VERSION_V3,
  LOGIC_GENERATOR_VERSIONS,
  LOGIC_QUESTION_COUNT,
  type LogicGeneratorVersion,
  type LogicPuzzle
} from '@/lib/logic/puzzles';
import capabilities from '@/lib/offline/capabilities.json';
import { recomputeScore } from '@/lib/server/attempts/scoreVerifier';
import type { Learner } from '@/lib/shared/types';

const LEARNERS: Learner[] = ['janne', 'kaspar'];
const SEEDS = Array.from({ length: 400 }, (_, index) => 1_764_900_000_000 + index * 7_654_321);

// Picture-free text: v2 draws the animals' pictures in the trail clues.
const PICTURE = /\p{Extended_Pictographic}\uFE0F? /gu;



const ARROW_STEP: Record<string, [number, number]> = { '↑': [-1, 0], '↓': [1, 0], '←': [0, -1], '→': [0, 1] };

// Reads a program as a child would: "2 × (→ ↓) ↑" becomes → ↓ → ↓ ↑.
function expandText(program: string): string[] {
  const steps: string[] = [];
  const pattern = /(\d+) × \(([^)]+)\)|([↑↓←→])/g;
  for (const match of program.replace(/︎/g, '').matchAll(pattern)) {
    if (match[3]) steps.push(match[3]);
    else for (let turn = 0; turn < Number(match[1]); turn += 1) steps.push(...match[2].split(' '));
  }
  return steps;
}

function endOf(size: number, start: number, program: string): number | null {
  let row = Math.floor(start / size);
  let column = start % size;
  for (const step of expandText(program)) {
    row += ARROW_STEP[step][0];
    column += ARROW_STEP[step][1];
    if (row < 0 || column < 0 || row >= size || column >= size) return null;
  }
  return row * size + column;
}

for (const version of LOGIC_GENERATOR_VERSIONS) {
const generateLogicSession = (learner: Learner, seed: number) => generateSession(learner, seed, LOGIC_QUESTION_COUNT, version);
function all(learner: Learner): LogicPuzzle[] {
  return SEEDS.flatMap((seed) => generateLogicSession(learner, seed));
}
// What 12b changed also holds for every later version.
const v2 = version !== LOGIC_GENERATOR_VERSION_V1;
const v3 = version === LOGIC_GENERATOR_VERSION_V3;
const JANNE_KINDS = ['ei-sobi', 'muster', 'rida', 'siil-kuhu', 'siil-tee', 'sudoku', 'vordus'];
const JANNE_NEW_KINDS = ['arv', 'kaal', 'maatriks', 'muur', 'paar'];

describe(`Nuputamine puzzle generator (${version})`, () => {
  it('is deterministic: the same seed gives the same session', () => {
    for (const learner of LEARNERS) {
      expect(generateLogicSession(learner, 123456)).toEqual(generateLogicSession(learner, 123456));
      expect(generateLogicSession(learner, 123456)).not.toEqual(generateLogicSession(learner, 123457));
    }
  });

  it('gives every session eight puzzles with unique ids, one right option and no repeated options', () => {
    for (const learner of LEARNERS) {
      for (const seed of SEEDS) {
        const session = generateLogicSession(learner, seed);
        expect(session).toHaveLength(LOGIC_QUESTION_COUNT);
        expect(new Set(session.map((puzzle) => puzzle.id)).size).toBe(LOGIC_QUESTION_COUNT);
        for (const puzzle of session) {
          expect(puzzle.options.length).toBeGreaterThanOrEqual(3);
          expect(puzzle.options.length).toBeLessThanOrEqual(4);
          expect(new Set(puzzle.options).size).toBe(puzzle.options.length);
          expect(puzzle.correctIndex).toBeGreaterThanOrEqual(0);
          expect(puzzle.correctIndex).toBeLessThan(puzzle.options.length);
          expect(puzzle.prompt.endsWith('?')).toBe(true);
          expect(puzzle.explanation).not.toMatch(/undefined|NaN/);
        }
      }
    }
  });

  it('gives each child their own kinds of puzzles, every kind in every session (Janne from 12c: eight of twelve)', () => {
    const janne = new Set(all('janne').map((puzzle) => puzzle.type));
    const kaspar = new Set(all('kaspar').map((puzzle) => puzzle.type));
    expect([...janne].sort()).toEqual(v3 ? [...JANNE_KINDS, ...JANNE_NEW_KINDS].sort() : JANNE_KINDS);
    expect([...kaspar].sort()).toEqual(['arvurida', 'rida', 'siil-kuhu', 'siil-tee', 'sudoku', 'vordus']);
    for (const seed of SEEDS.slice(0, 50)) {
      expect(new Set(generateLogicSession('kaspar', seed).map((puzzle) => puzzle.type)).size).toBe(6);
      expect(new Set(generateLogicSession('janne', seed).map((puzzle) => puzzle.type)).size).toBe(v3 ? 8 : 7);
    }
  });

  it('sudoku: the shown cells leave exactly the right answer for the asked cell', () => {
    for (const learner of LEARNERS) {
      for (const puzzle of all(learner).filter((item) => item.type === 'sudoku')) {
        if (puzzle.visual.kind !== 'grid') throw new Error('sudoku without a grid');
        const { size, cells, target, boxes } = puzzle.visual;
        expect(cells).toHaveLength(size * size);
        expect(cells[target]).toBe('');
        const row = Math.floor(target / size);
        const column = target % size;
        const seen = new Set<string>();
        cells.forEach((value, cell) => {
          if (!value || cell === target) return;
          const sameRow = Math.floor(cell / size) === row;
          const sameColumn = cell % size === column;
          const sameBox = boxes && Math.floor(Math.floor(cell / size) / 2) === Math.floor(row / 2) && Math.floor((cell % size) / 2) === Math.floor(column / 2);
          if (sameRow || sameColumn || sameBox) seen.add(value);
        });
        const left = puzzle.options.filter((option) => !seen.has(option));
        if (v2 && size === 3 && puzzle.level === 3) {
          // Two steps: the row's other empty cell is fixed by its own column.
          const other = [0, 1, 2].map((c) => row * 3 + c).find((cell) => cell !== target && !cells[cell])!;
          const fromColumn = puzzle.options.filter((option) => ![0, 1, 2].some((r) => cells[r * 3 + (other % 3)] === option));
          expect(fromColumn).toHaveLength(1);
          seen.add(fromColumn[0]);
          expect(puzzle.options.filter((option) => !seen.has(option))).toEqual([puzzle.options[puzzle.correctIndex]]);
        } else {
          expect(left).toEqual([puzzle.options[puzzle.correctIndex]]);
        }
        // No line of the shown grid repeats a value.
        for (let line = 0; line < size; line += 1) {
          const rowValues = cells.slice(line * size, line * size + size).filter(Boolean);
          const columnValues = cells.filter((_, cell) => cell % size === line).filter(Boolean);
          expect(new Set(rowValues).size).toBe(rowValues.length);
          expect(new Set(columnValues).size).toBe(columnValues.length);
        }
      }
    }
  });

  it('hedgehog: the program leads to the right cell and the wrong options do not', () => {
    for (const learner of LEARNERS) {
      for (const puzzle of all(learner)) {
        if (puzzle.visual.kind !== 'path') continue;
        const { size, start, goal, marks, program, trace } = puzzle.visual;
        const end = trace[trace.length - 1];
        expect(trace[0]).toBe(start);
        expect(new Set(trace).size).toBe(trace.length);
        if (puzzle.type === 'siil-kuhu') {
          expect(endOf(size, start, program!)).toBe(end);
          expect(marks.map((mark) => mark.label)).toEqual(puzzle.options);
          expect(marks.find((mark) => mark.label === puzzle.options[puzzle.correctIndex])!.cell).toBe(end);
          expect(marks.some((mark) => mark.cell === start)).toBe(false);
          expect(new Set(marks.map((mark) => mark.cell)).size).toBe(marks.length);
        } else {
          expect(goal).toBe(end);
          puzzle.options.forEach((option, index) => {
            const reached = endOf(size, start, option);
            expect(reached).not.toBeNull();
            expect(reached === goal).toBe(index === puzzle.correctIndex);
          });
        }
        if (learner === 'kaspar') expect(puzzle.type === 'siil-kuhu' ? program : puzzle.options[puzzle.correctIndex]).toContain('×');
        else expect(puzzle.options.join(' ') + (program ?? '')).not.toContain('×');
      }
    }
  });

  it('pattern rows repeat their unit and number rows keep their answer among the options', () => {
    for (const puzzle of all('janne').filter((item) => item.type === 'muster')) {
      if (puzzle.visual.kind !== 'sequence') throw new Error('pattern without a row');
      expect(puzzle.visual.items[puzzle.visual.gap]).toBe(puzzle.options[puzzle.correctIndex]);
      expect(puzzle.visual.items.length).toBeLessThanOrEqual(8);
    }
    for (const puzzle of all('kaspar').filter((item) => item.type === 'arvurida')) {
      if (puzzle.visual.kind !== 'sequence') throw new Error('number row without a row');
      expect(puzzle.visual.items[puzzle.visual.gap]).toBe(puzzle.options[puzzle.correctIndex]);
      expect(puzzle.visual.items.every((item) => Number(item) > 0)).toBe(true);
      expect(puzzle.options.every((option) => Number(option) > 0)).toBe(true);
    }
  });

  it('equations: the hidden numbers fit every line', () => {
    for (const learner of LEARNERS) {
      for (const puzzle of all(learner).filter((item) => item.type === 'vordus').slice(0, 80)) {
        if (puzzle.visual.kind !== 'equations') throw new Error('equation without lines');
        const asked = puzzle.prompt.replace('Mis arv on ', '').replace('?', '');
        const answer = Number(puzzle.options[puzzle.correctIndex]);
        // Solve by trying every value for up to three pictures.
        const pictures = [...new Set(puzzle.visual.lines.flatMap((line) => line.split(' = ')[0].split(' + ')))];
        const solutions: number[] = [];
        const assign = (index: number, values: Record<string, number>) => {
          if (index === pictures.length) {
            const fits = puzzle.visual.kind === 'equations' && puzzle.visual.lines.every((line) => {
              const [left, right] = line.split(' = ');
              return left.split(' + ').reduce((sum, picture) => sum + values[picture], 0) === Number(right);
            });
            if (fits) solutions.push(values[asked]);
            return;
          }
          for (let value = 0; value <= 24; value += 1) assign(index + 1, { ...values, [pictures[index]]: value });
        };
        assign(0, {});
        expect(new Set(solutions)).toEqual(new Set([answer]));
        if (learner === 'janne') expect(puzzle.visual.lines.every((line) => Number(line.split(' = ')[1]) <= 10)).toBe(true);
      }
    }
  });

  it('trail riddles: the clues fit exactly one order and the explanation states it', () => {
    for (const learner of LEARNERS) {
      const riddles = all(learner).filter((item) => item.type === 'rida');
      expect(riddles.length).toBeGreaterThan(100);
      for (const puzzle of riddles) {
        if (puzzle.visual.kind !== 'clues') throw new Error('riddle without clues');
        const names = puzzle.options.map((option) => option.split(' ')[1]);
        if (v2) expect(puzzle.visual.clues.every((clue) => /^\p{Extended_Pictographic}/u.test(clue))).toBe(true);
        expect(names).toHaveLength(learner === 'janne' ? 3 : 4);
        const stated = puzzle.explanation.replace('Loomad kõnnivad nii: ', '').replace('.', '').split(/, | ja /).map((part) => part.split(' ')[1]);
        expect([...stated].sort()).toEqual([...names].sort());
        // Check each clue sentence against the stated order by its own wording.
        const position = (word: string) => stated.findIndex((name) => word.toLowerCase().startsWith(name.slice(0, 3)));
        for (const clue of puzzle.visual.clues) {
          const words = clue.replace(PICTURE, '').replace('.', '').split(' ');
          const subject = position(words[0]);
          expect(subject).toBeGreaterThanOrEqual(0);
          if (clue.includes('ei kõnni kõige ees')) expect(subject).not.toBe(0);
          else if (clue.includes('ei kõnni kõige taga')) expect(subject).not.toBe(stated.length - 1);
          else if (clue.includes('kõige ees')) expect(subject).toBe(0);
          else if (clue.includes('kõige taga')) expect(subject).toBe(stated.length - 1);
          else if (clue.includes('kohe')) expect(subject).toBe(position(words[3]) + 1);
          else if (clue.includes('eespool')) expect(subject).toBeLessThan(position(words[2]));
          else throw new Error(`unknown clue: ${clue}`);
        }
        const question = puzzle.prompt;
        const asked = question.includes('kõige ees') ? 0 : question.includes('teisena') ? 1 : question.includes('kolmandana') ? 2 : stated.length - 1;
        expect(puzzle.options[puzzle.correctIndex].split(' ')[1]).toBe(stated[asked]);
      }
    }
  });

  it('odd one out: three of a kind and one stranger', () => {
    for (const puzzle of all('janne').filter((item) => item.type === 'ei-sobi')) {
      expect(puzzle.options).toHaveLength(4);
      expect(puzzle.explanation).toContain(puzzle.options[puzzle.correctIndex]);
    }
  });
});

}

// QA 2026-12-15: what logic-2026-12b changed.
describe('Nuputamine logic-2026-12b', () => {
  const v2All = (learner: Learner) => SEEDS.flatMap((seed) => generateSession(learner, seed, LOGIC_QUESTION_COUNT, LOGIC_GENERATOR_VERSION_V2));
  const steps = (program: string) => expandText(program).join('');
  const cellsOf = (size: number, start: number, program: string) => {
    const path = [start];
    let row = Math.floor(start / size);
    let column = start % size;
    for (const step of expandText(program)) {
      row += ARROW_STEP[step][0];
      column += ARROW_STEP[step][1];
      path.push(row * size + column);
    }
    return path;
  };

  it('no wrong hedgehog route passes over the apple, and one wrong route is not a one-arrow change', () => {
    for (const learner of LEARNERS) {
      for (const puzzle of v2All(learner).filter((item) => item.type === 'siil-tee')) {
        if (puzzle.visual.kind !== 'path') throw new Error('route without a map');
        const { size, start, goal } = puzzle.visual;
        const right = steps(puzzle.options[puzzle.correctIndex]);
        const wrong = puzzle.options.filter((_, index) => index !== puzzle.correctIndex);
        for (const option of wrong) expect(cellsOf(size, start, option)).not.toContain(goal);
        const differences = wrong.map((option) => {
          const other = steps(option);
          if (other.length !== right.length) return Infinity;
          return [...other].filter((step, index) => step !== right[index]).length;
        });
        expect(Math.max(...differences)).toBeGreaterThan(1);
      }
    }
  });

  it('puts the right number or letter at every place about as often', () => {
    const share = (puzzles: LogicPuzzle[]) => {
      const counts = new Map<number, number>();
      for (const puzzle of puzzles) counts.set(puzzle.correctIndex, (counts.get(puzzle.correctIndex) ?? 0) + 1);
      return [...counts.values()].map((count) => count / puzzles.length);
    };
    const kaspar = v2All('kaspar');
    const janne = v2All('janne');
    for (const puzzles of [kaspar.filter((item) => item.type === 'arvurida'), kaspar.filter((item) => item.type === 'vordus'), kaspar.filter((item) => item.type === 'siil-kuhu')]) {
      const shares = share(puzzles);
      expect(shares).toHaveLength(4);
      for (const part of shares) { expect(part).toBeGreaterThan(0.15); expect(part).toBeLessThan(0.36); }
    }
    for (const puzzles of [janne.filter((item) => item.type === 'siil-kuhu'), janne.filter((item) => item.type === 'vordus')]) {
      const shares = share(puzzles);
      expect(shares).toHaveLength(3);
      for (const part of shares) { expect(part).toBeGreaterThan(0.2); expect(part).toBeLessThan(0.46); }
    }
  });

  it('offers no number that is already shown in the row, and every Muster option is in the row', () => {
    for (const puzzle of v2All('kaspar').filter((item) => item.type === 'arvurida')) {
      if (puzzle.visual.kind !== 'sequence') throw new Error('number row without a row');
      const { items, gap } = puzzle.visual;
      // A wrong option is never a number already shown (the answer itself may
      // repeat one, in an up-and-down row).
      for (const option of puzzle.options.filter((_, index) => index !== puzzle.correctIndex)) expect(items.filter((_, index) => index !== gap)).not.toContain(option);
    }
    for (const puzzle of v2All('janne').filter((item) => item.type === 'muster')) {
      if (puzzle.visual.kind !== 'sequence') throw new Error('pattern without a row');
      const { items, gap } = puzzle.visual;
      for (const option of puzzle.options) expect(items.filter((_, index) => index !== gap)).toContain(option);
      expect(gap).toBeGreaterThanOrEqual(3);
    }
  });

  it('repeats no hedgehog kind, never the same kind twice in a row', () => {
    for (const learner of LEARNERS) {
      for (const seed of SEEDS) {
        const types = generateSession(learner, seed, LOGIC_QUESTION_COUNT, LOGIC_GENERATOR_VERSION_V2).map((puzzle) => puzzle.type);
        expect(types.filter((type) => type === 'siil-kuhu')).toHaveLength(1);
        expect(types.filter((type) => type === 'siil-tee')).toHaveLength(1);
        types.forEach((type, index) => { if (index) expect(type).not.toBe(types[index - 1]); });
      }
    }
  });

  it('spells out Janne\'s hedgehog steps and says «sõiduvahend», not «sõiduk»', () => {
    const janne = v2All('janne');
    for (const puzzle of janne.filter((item) => item.type === 'siil-kuhu')) expect(puzzle.explanation).toMatch(/^Siil astub [↑↓←→]/);
    for (const puzzle of janne.filter((item) => item.type === 'ei-sobi')) expect(puzzle.explanation).not.toMatch(/sõiduk\b|sõidukid/);
  });

});

// 2026-12-24: five more kinds for Janne.
describe('Nuputamine logic-2026-12c', () => {
  const session = (learner: Learner, seed: number, version: LogicGeneratorVersion = LOGIC_GENERATOR_VERSION_V3) => generateSession(learner, seed, LOGIC_QUESTION_COUNT, version);
  const janne = SEEDS.flatMap((seed) => session('janne', seed));
  const ofType = (type: LogicPuzzle['type']) => janne.filter((puzzle) => puzzle.type === type);
  const right = (puzzle: LogicPuzzle) => puzzle.options[puzzle.correctIndex];

  it('is the version new runs and both logic runners use', () => {
    expect(LOGIC_GENERATOR_VERSION).toBe(LOGIC_GENERATOR_VERSION_V3);
    for (const runner of capabilities.runners.filter((item) => item.runnerId.endsWith('-logic'))) expect(runner.generatorVersion).toBe(LOGIC_GENERATOR_VERSION);
  });

  it('leaves Kaspar\'s puzzles as they are in 12b', () => {
    for (const seed of SEEDS.slice(0, 100)) expect(session('kaspar', seed)).toEqual(session('kaspar', seed, LOGIC_GENERATOR_VERSION_V2));
  });

  it('gives Janne every new kind often, at all three levels, and at least one in almost every round', () => {
    for (const type of ['kaal', 'muur', 'maatriks', 'arv', 'paar'] as const) {
      const puzzles = ofType(type);
      expect(puzzles.length).toBeGreaterThan(150);
      expect(new Set(puzzles.map((puzzle) => puzzle.level))).toEqual(new Set([1, 2, 3]));
    }
    const without = SEEDS.filter((seed) => !session('janne', seed).some((puzzle) => ['kaal', 'muur', 'maatriks', 'arv', 'paar'].includes(puzzle.type)));
    expect(without.length).toBeLessThan(SEEDS.length * 0.02);
  });

  it('scales: the seesaws settle the heaviest and the lightest, or how many weigh the same', () => {
    for (const puzzle of ofType('kaal')) {
      if (puzzle.visual.kind !== 'scales') throw new Error('scales without a drawing');
      const { scales } = puzzle.visual;
      expect(scales).toHaveLength(2);
      if (puzzle.level === 3) {
        expect(scales.every((scale) => scale.tilt === 'level' && scale.left.length === 1 && new Set(scale.right).size === 1)).toBe(true);
        // The second seesaw weighs the thing the first one has on its right.
        expect(scales[1].left[0]).toBe(scales[0].right[0]);
        expect(puzzle.prompt).toBe(`Mitu ${scales[1].right[0]} kaalub sama palju kui üks ${scales[0].left[0]}?`);
        expect(Number(right(puzzle))).toBe(scales[0].right.length * scales[1].right.length);
        continue;
      }
      const heavier = scales.map((scale) => (scale.tilt === 'left' ? [scale.left[0], scale.right[0]] : [scale.right[0], scale.left[0]]));
      expect(scales.every((scale) => scale.tilt !== 'level')).toBe(true);
      const heaviest = puzzle.options.filter((item) => !heavier.some(([, light]) => light === item));
      const lightest = puzzle.options.filter((item) => !heavier.some(([heavy]) => heavy === item));
      expect(heaviest).toHaveLength(1);
      expect(lightest).toHaveLength(1);
      expect([...new Set(heavier.flat())].sort()).toEqual([...puzzle.options].sort());
      expect(right(puzzle)).toBe(puzzle.prompt.includes('raskem') ? heaviest[0] : lightest[0]);
      if (puzzle.level === 1) expect(puzzle.prompt).toBe('Mis on kõige raskem?');
    }
  });

  it('number wall: the shown bricks leave exactly one number for the asked brick, all within 20', () => {
    for (const puzzle of ofType('muur')) {
      if (puzzle.visual.kind !== 'pyramid') throw new Error('wall without bricks');
      const { rows, target } = puzzle.visual;
      expect(rows.map((row) => row.length)).toEqual([1, 2, 3]);
      expect(rows[target.row][target.brick]).toBe('');
      const fits = new Set<number>();
      for (let a = 0; a <= 20; a += 1) for (let b = 0; b <= 20; b += 1) for (let c = 0; c <= 20; c += 1) {
        const wall = [[a + 2 * b + c], [a + b, b + c], [a, b, c]];
        if (rows.every((row, r) => row.every((value, brick) => !value || Number(value) === wall[r][brick]))) fits.add(wall[target.row][target.brick]);
      }
      expect([...fits]).toEqual([Number(right(puzzle))]);
      expect(rows.flat().filter(Boolean).every((value) => Number(value) >= 1 && Number(value) <= 20)).toBe(true);
      expect(Number(right(puzzle))).toBeLessThanOrEqual(20);
      expect(puzzle.options.every((option) => Number(option) >= 1)).toBe(true);
    }
  });

  it('shape and colour: only the right picture keeps the rule of the table', () => {
    const SHAPES = [['🔴', '🟡', '🟢', '🔵', '🟣'], ['🟥', '🟨', '🟩', '🟦', '🟪'], ['❤️', '💛', '💚', '💙', '💜']];
    const shapeOf = (picture: string) => SHAPES.findIndex((row) => row.includes(picture));
    const colourOf = (picture: string) => SHAPES[shapeOf(picture)].indexOf(picture);
    for (const puzzle of ofType('maatriks')) {
      if (puzzle.visual.kind !== 'grid') throw new Error('table without a grid');
      const { cells, target } = puzzle.visual;
      expect(cells[target]).toBe('');
      const rowsKeepColour = puzzle.rule.startsWith('Igas reas on sama värv');
      const latin = puzzle.rule.includes('üks kord');
      const keeps = (option: string) => {
        const filled = cells.map((value, cell) => (cell === target ? option : value));
        const line = (cellsOf: number[]) => cellsOf.map((cell) => filled[cell]).filter(Boolean);
        const same = (pictures: string[], of: (picture: string) => number) => new Set(pictures.map(of)).size <= 1;
        const distinct = (pictures: string[], of: (picture: string) => number) => new Set(pictures.map(of)).size === pictures.length;
        return [0, 1, 2].every((index) => {
          const row = line([0, 1, 2].map((c) => index * 3 + c));
          const column = line([0, 1, 2].map((r) => r * 3 + index));
          if (latin) return same(row, shapeOf) && distinct(row, colourOf) && distinct(column, colourOf);
          return rowsKeepColour ? same(row, colourOf) && same(column, shapeOf) : same(row, shapeOf) && same(column, colourOf);
        });
      };
      expect(puzzle.options.filter(keeps)).toEqual([right(puzzle)]);
      expect(puzzle.options).toHaveLength(puzzle.level === 1 ? 3 : 4);
      // The asked row and column each show a picture to read the rule from.
      const row = Math.floor(target / 3);
      expect([0, 1, 2].some((c) => cells[row * 3 + c])).toBe(true);
      expect([0, 1, 2].some((r) => cells[r * 3 + (target % 3)])).toBe(true);
      if (latin) {
        // Three colours in all, so two seen ones leave the third.
        const seen = new Set([...[0, 1, 2].map((c) => cells[row * 3 + c]), ...[0, 1, 2].map((r) => cells[r * 3 + (target % 3)])].filter(Boolean).map(colourOf));
        expect(seen.size).toBe(2);
        expect(new Set(cells.filter(Boolean).map(colourOf)).size).toBeLessThanOrEqual(3);
      }
    }
  });

  it('number riddle: exactly one number fits every clue, and it sits at every place about as often', () => {
    const puzzles = ofType('arv');
    for (const puzzle of puzzles) {
      if (puzzle.visual.kind !== 'clues') throw new Error('riddle without clues');
      const value = (text: string) => {
        const sum = text.match(/^(\d+) ([+−]) (\d+)$/);
        if (!sum) return Number(text);
        return sum[2] === '+' ? Number(sum[1]) + Number(sum[3]) : Number(sum[1]) - Number(sum[3]);
      };
      const holds = (clue: string, n: number) => {
        const bigger = clue.match(/^Olen suurem kui (.+)\.$/);
        if (bigger) return n > value(bigger[1]);
        const smaller = clue.match(/^Olen väiksem kui (.+)\.$/);
        if (smaller) return n < value(smaller[1]);
        const not = clue.match(/^Ma ei ole (\d+)\.$/);
        if (not) return n !== Number(not[1]);
        if (clue === 'Olen paarisarv.') return n % 2 === 0;
        if (clue === 'Olen paaritu arv.') return n % 2 === 1;
        throw new Error(`unknown clue: ${clue}`);
      };
      const { clues } = puzzle.visual;
      const fitting = Array.from({ length: 40 }, (_, n) => n).filter((n) => clues.every((clue) => holds(clue, n)));
      expect(fitting).toEqual([Number(right(puzzle))]);
      // Every clue is needed.
      for (const skipped of clues) expect(Array.from({ length: 40 }, (_, n) => n).filter((n) => clues.every((clue) => clue === skipped || holds(clue, n))).length).toBeGreaterThan(1);
      expect(clues).toHaveLength(puzzle.level === 3 ? 4 : 3);
      expect(puzzle.options.every((option) => Number(option) >= 1 && Number(option) <= 20)).toBe(true);
      expect(puzzle.rule.includes('Paarisarvud')).toBe(puzzle.level === 3);
      for (const clue of clues) for (const number of clue.match(/\d+/g) ?? []) expect(Number(number)).toBeLessThanOrEqual(20);
    }
    for (const place of [0, 1, 2]) {
      const share = puzzles.filter((puzzle) => puzzle.correctIndex === place).length / puzzles.length;
      expect(share).toBeGreaterThan(0.2);
      expect(share).toBeLessThan(0.46);
    }
  });

  it('pairs: the answer is the asked picture\'s partner, said in the explanation', () => {
    for (const puzzle of ofType('paar')) {
      if (puzzle.visual.kind !== 'equations') throw new Error('pairs without lines');
      const [example, asked] = puzzle.visual.lines.map((line) => line.split(' ').filter((part) => !part.startsWith('→')));
      expect(asked[1]).toBe('?');
      expect(puzzle.options).toHaveLength(3);
      // The example's own partner is among the wrong options, never the right one.
      expect(puzzle.options).toContain(example[1]);
      expect(right(puzzle)).not.toBe(example[1]);
      expect(puzzle.options).not.toContain(asked[0]);
      expect(puzzle.options).not.toContain(example[0]);
      expect(puzzle.explanation.split('. ')).toHaveLength(2);
    }
    // Every pair's two pictures are used in one group only, so no option fits two ways.
    const partners = new Map<string, Set<string>>();
    for (const puzzle of ofType('paar').filter((item) => item.level < 3)) {
      if (puzzle.visual.kind !== 'equations') continue;
      const from = puzzle.visual.lines[1].split(' ')[0];
      partners.set(from, (partners.get(from) ?? new Set()).add(right(puzzle)));
    }
    for (const found of partners.values()) expect(found.size).toBe(1);
  });

  it('still scores a run made with logic-2026-12b by that version', () => {
    const made = session('janne', 4242, LOGIC_GENERATOR_VERSION_V2);
    const verified = recomputeScore({
      runnerId: 'janne-logic', learner: 'janne', subject: 'loogika', topic: 'nuputamine', category: 'Nuputamine', difficulty: 'Lihtne',
      generatorVersion: LOGIC_GENERATOR_VERSION_V2, seed: 4242, questionIds: made.map((puzzle) => puzzle.id),
      questions: made.map((puzzle) => ({ id: puzzle.id, question: puzzle.prompt, userAnswer: right(puzzle), isCorrect: true }))
    });
    expect(verified.score).toBe(LOGIC_QUESTION_COUNT);
  });
});

describe('Nuputamine server scoring', () => {
  const attempt = (learner: Learner, seed: number, answers: (puzzle: LogicPuzzle, index: number) => string, version: LogicGeneratorVersion = LOGIC_GENERATOR_VERSION) => {
    const session = generateSession(learner, seed, LOGIC_QUESTION_COUNT, version);
    return {
      runnerId: `${learner}-logic`, learner, subject: 'loogika', topic: 'nuputamine', category: 'Nuputamine', difficulty: 'Lihtne',
      generatorVersion: version, seed, questionIds: session.map((puzzle) => puzzle.id),
      questions: session.map((puzzle, index) => ({ id: puzzle.id, question: puzzle.prompt, userAnswer: answers(puzzle, index), isCorrect: true }))
    };
  };

  it('replays the session from the seed and ignores the client isCorrect flags', () => {
    for (const learner of LEARNERS) {
      const verified = recomputeScore(attempt(learner, 99, (puzzle, index) => puzzle.options[index < 5 ? puzzle.correctIndex : (puzzle.correctIndex + 1) % puzzle.options.length]));
      expect(verified.score).toBe(5);
      expect(verified.questionCount).toBe(LOGIC_QUESTION_COUNT);
    }
  });

  it('still scores a run made with logic-2026-12 by that version', () => {
    for (const learner of LEARNERS) {
      const verified = recomputeScore(attempt(learner, 4242, (puzzle) => puzzle.options[puzzle.correctIndex], LOGIC_GENERATOR_VERSION_V1));
      expect(verified.score).toBe(LOGIC_QUESTION_COUNT);
    }
  });

  it('keeps the regenerated puzzle, not the phone\'s copy, for the result screens', () => {
    const honest = attempt('kaspar', 77, (puzzle) => puzzle.options[puzzle.correctIndex]);
    const forged = { ...honest, questions: honest.questions.map((question) => ({ ...question, choiceOptions: ['x'], explanation: 'forged' })) };
    const verified = recomputeScore(forged);
    const session = generateSession('kaspar', 77);
    expect(verified.canonicalQuestions?.[0]).toMatchObject({ choiceOptions: session[0].options, explanation: session[0].explanation, correctAnswer: session[0].correctIndex, logicVisual: session[0].visual });
  });

  it('rejects another seed\'s puzzles, a short run and an unknown generator version', () => {
    const honest = attempt('kaspar', 99, (puzzle) => puzzle.options[puzzle.correctIndex]);
    expect(() => recomputeScore({ ...honest, generatorVersion: 'logic-0' })).toThrow();
    expect(() => recomputeScore({ ...honest, questionIds: honest.questionIds.slice(0, 3), questions: honest.questions.slice(0, 3) })).toThrow();
    expect(() => recomputeScore({ ...honest, questions: honest.questions.map((question) => ({ ...question, question: 'forged' })) })).toThrow();
  });
});

// The generated text for a few fixed seeds, so an accidental change to what a
// seed produces (which would mis-score phones' unsynced runs) fails here.
describe('Nuputamine generator fingerprint (logic-2026-12)', () => {
  it('matches the recorded sessions', () => {
    expect(generateSession('janne', 20261205, LOGIC_QUESTION_COUNT, LOGIC_GENERATOR_VERSION_V1)).toMatchSnapshot();
    expect(generateSession('kaspar', 20261205, LOGIC_QUESTION_COUNT, LOGIC_GENERATOR_VERSION_V1)).toMatchSnapshot();
  });
});

describe('Nuputamine generator fingerprint (logic-2026-12b)', () => {
  it('matches the recorded sessions', () => {
    expect(generateSession('janne', 20261215, LOGIC_QUESTION_COUNT, LOGIC_GENERATOR_VERSION_V2)).toMatchSnapshot();
    expect(generateSession('kaspar', 20261215, LOGIC_QUESTION_COUNT, LOGIC_GENERATOR_VERSION_V2)).toMatchSnapshot();
  });
});

describe('Nuputamine generator fingerprint (logic-2026-12c)', () => {
  it('matches the recorded sessions', () => {
    expect(generateSession('janne', 20261224, LOGIC_QUESTION_COUNT, LOGIC_GENERATOR_VERSION_V3)).toMatchSnapshot();
    expect(generateSession('janne', 20261225, LOGIC_QUESTION_COUNT, LOGIC_GENERATOR_VERSION_V3)).toMatchSnapshot();
    expect(generateSession('kaspar', 20261224, LOGIC_QUESTION_COUNT, LOGIC_GENERATOR_VERSION_V3)).toMatchSnapshot();
  });
});
