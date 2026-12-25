import { displayedMathOptions, mathOptionDisplayOrder } from '@/lib/mathOptionOrder';
import { resolveCorrectAnswer, resolveCorrectOrder } from '@/lib/reviewAnswers';
import type { GeneratedQuestion } from '@/lib/types';

// Prinditav tööleht: how one question is put on paper. The app asks with
// buttons and input fields; on paper the child writes on a line, circles an
// option or writes the cards in order.

export type WorksheetItem = {
  // What makes two items the same exercise to the child.
  key: string;
  prompt: string;
  // Text after the writing line, for a gap in the middle of the prompt.
  promptEnd?: string;
  // 'inline': a writing line right after the prompt; 'line': on its own row;
  // 'none': the options are circled, or the gap is already in the text.
  blank: 'inline' | 'line' | 'none';
  unit?: string;
  options?: string[];
  picture?: { emoji: string; count: number };
  clock?: { hour: number; minutes: 0 | 15 | 30 | 45 };
  // A question drawn with ShapeVisual.
  figure?: GeneratedQuestion;
  answer: string;
  layout: WorksheetLayout;
};

// Items of one layout share a grid. `mm` is the printed height of a row, held
// by the same min-height in vanem.css (.ws-grid[data-layout]); the sheet is
// filled by these heights, so it stays on one page.
export const WORKSHEET_LAYOUTS = {
  sum: { columns: 3, mm: 11 },
  column: { columns: 3, mm: 25 },
  short: { columns: 2, mm: 20 },
  medium: { columns: 2, mm: 26 },
  long: { columns: 2, mm: 36 },
  figure: { columns: 2, mm: 50 },
  longFigure: { columns: 2, mm: 64 },
  picture: { columns: 4, mm: 30 },
  counting: { columns: 2, mm: 34 },
  clock: { columns: 4, mm: 42 }
} as const;
export type WorksheetLayout = keyof typeof WORKSHEET_LAYOUTS;

const SUM = /^(?:[^\d:]*:\s*)?(\d[\d\s+\-−×:]*?)(?:\s*=\s*(?:\?|_+))?$/u;
// The block drawings that repeat the words of the question; the runner shows
// them as decoration, on paper they only take room.
const DECORATIVE = new Set(['place-value-blocks', 'division-groups']);

function paperText(text: string) {
  return text
    .replace(/(\d|\p{L}) - (?=\d)/gu, '$1 − ')
    .replace(/Sisesta /gu, 'Kirjuta ')
    .replace(/(^|\s)-(?=\d)/gu, '$1−')
    .replace(/_{2,}/gu, '______');
}

// The height of a two-column item: its lines of text (about 38 characters at
// 5.5 mm), the drawing, the row or rows of options and the writing line.
function textLayout(item: { prompt: string; options?: string[]; line: boolean; figure: boolean; workSpace?: boolean }): WorksheetLayout {
  const lines = Math.ceil(item.prompt.length / 38);
  const optionRows = item.options ? Math.ceil(item.options.reduce((total, option) => total + option.length + 4, 0) / 38) : 0;
  // 2 mm keeps it off the row below.
  const mm = 2 + lines * 5.5 + (optionRows ? 1.5 + optionRows * 6.5 : 0) + (item.line ? 8 : 0) + (item.figure ? 28 : 0);
  const heights: WorksheetLayout[] = item.figure ? ['figure', 'longFigure'] : item.workSpace ? ['long'] : ['short', 'medium', 'long'];
  return heights.find((layout) => mm <= WORKSHEET_LAYOUTS[layout].mm) ?? heights[heights.length - 1];
}

export function mathWorksheetItem(question: GeneratedQuestion, seed: number, options: { workSpace?: boolean } = {}): WorksheetItem {
  const text = question.question;
  const key = JSON.stringify([text, question.visualLabels, question.visualKnownDegrees, question.emoji, question.count, question.clockHour, question.clockMinutes]);
  if (question.type === 'clock' && question.clockHour !== undefined && question.clockMinutes !== undefined) {
    return { key, prompt: '', blank: 'line', clock: { hour: question.clockHour, minutes: question.clockMinutes }, answer: question.correctAnswerText ?? '', layout: 'clock' };
  }
  if (question.type === 'counting' && question.emoji && question.count) {
    return { key, prompt: '', blank: 'line', picture: { emoji: question.emoji, count: question.count }, answer: String(question.count), layout: 'counting' };
  }
  if (question.kind === 'ordering') {
    const cards = question.orderingCards?.map((card) => card.label);
    return { key, prompt: paperText(text), blank: 'line', options: cards, answer: resolveCorrectOrder(question), layout: textLayout({ prompt: text, options: cards, line: true, figure: false }) };
  }
  const answer = paperText(resolveCorrectAnswer(question));
  if (question.kind === 'choice' && !question.choiceOptions?.length) {
    const [left, right = ''] = text.split(/_+/u).map((part) => part.trim());
    return { key, prompt: left, promptEnd: right, blank: 'inline', answer, layout: 'sum' };
  }
  const figure = question.visual && !DECORATIVE.has(question.visual) || question.category === 'Ümbermõõt' ? question : undefined;
  if (question.kind === 'choice') {
    const shown = displayedMathOptions(question, { [question.id]: mathOptionDisplayOrder(question, seed) }).map(paperText);
    return { key, prompt: paperText(text), blank: 'none', options: shown, figure, answer, layout: textLayout({ prompt: text, options: shown, line: false, figure: Boolean(figure) }) };
  }
  const sum = question.kind === 'text' ? null : text.match(SUM);
  if (sum) return { key, prompt: `${paperText(sum[1].trim())} =`, blank: 'inline', answer, layout: options.workSpace ? 'column' : 'sum' };
  const unit = question.expectedUnit;
  const inText = /_{2,}/u.test(text);
  return {
    key,
    prompt: paperText(text),
    blank: inText ? 'none' : 'line',
    unit: inText ? undefined : unit,
    figure,
    answer: unit ? `${answer} ${unit}` : answer,
    // A word problem needs room for the working.
    layout: textLayout({ prompt: text, line: !inText, figure: Boolean(figure), workSpace: question.kind === 'text' })
  };
}

const LAYOUT_ORDER = Object.keys(WORKSHEET_LAYOUTS) as WorksheetLayout[];

export function groupByLayout(items: readonly WorksheetItem[]) {
  return LAYOUT_ORDER
    .map((layout) => ({ layout, items: items.filter((item) => item.layout === layout) }))
    .filter((group) => group.items.length > 0);
}

export function worksheetHeight(items: readonly WorksheetItem[]) {
  return groupByLayout(items).reduce((total, group) => {
    const { columns, mm } = WORKSHEET_LAYOUTS[group.layout];
    return total + Math.ceil(group.items.length / columns) * mm;
  }, 0);
}

// The candidates in their order of importance, as many as fit in `mm`; one
// that is too tall is passed over for a smaller one after it.
export function fillSection(candidates: readonly WorksheetItem[], mm: number, max: number) {
  const chosen: WorksheetItem[] = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    if (chosen.length >= max) break;
    if (seen.has(item.key) || worksheetHeight([...chosen, item]) > mm) continue;
    seen.add(item.key);
    chosen.push(item);
  }
  return groupByLayout(chosen).flatMap((group) => group.items);
}
