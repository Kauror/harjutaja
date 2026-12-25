// Arvutusmäng: adding and subtracting within 20, for Janne (1st grade). The
// question makers of its five worlds (arvutusWorlds.ts). Every sum names the
// fact it practises, so the server tracks which sums she knows, and every
// explanation uses the way the sum is taught at school: count on from the
// bigger number, the friends of ten, doubles, and "first fill the ten" for
// sums that cross it. No word here is read aloud, so sentences stay short.

import { randomInt, shuffleWithRng, type RNG } from '@/lib/random';
import { numberOptions, pick } from '@/lib/korrutusmang/options';
import type { KmExplanation, KmFact, KmQuestion, KmVisual } from '@/lib/korrutusmang/types';

export const PLUS = '+';
export const MINUS = '−';

export type Input = 'choice' | 'number';
// One sum: a + b or a − b (b ≤ a).
export type Sum = { a: number; b: number };

// An addition fact is stored smaller number first, so 3 + 8 and 8 + 3 are
// one fact (as 3 × 8 and 8 × 3 are in Korrutusmäng).
export function addFact(a: number, b: number): KmFact {
  return { a: Math.min(a, b), b: Math.max(a, b), op: 'add' };
}

export function subFact(a: number, b: number): KmFact {
  return { a, b, op: 'sub' };
}

const plus = (a: number | string, b: number | string) => `${a} ${PLUS} ${b}`;
const minus = (a: number | string, b: number | string) => `${a} ${MINUS} ${b}`;

function range(from: number, to: number): number[] {
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);
}

/* ------------------------------------------------------------ explanations */

// How to work out a + b, in the words of the strategy that fits the sum.
export function explainAdd(a: number, b: number): KmExplanation {
  const sum = a + b;
  const big = Math.max(a, b);
  const small = Math.min(a, b);
  const what = `Liida arvud ${a} ja ${b} kokku.`;
  if (small === 0) {
    return { what, how: `Nulli liites ei tule midagi juurde: ${plus(a, b)} = ${sum}.`, why: 'Null tähendab, et midagi ei ole. Arv jääb samaks.' };
  }
  if (sum === 10) {
    return { what, how: `${big} ja ${small} on kümne sõbrad: ${plus(a, b)} = 10.`, why: 'Kümne sõbrad annavad kokku alati täpselt 10. Neid tasub peast teada.' };
  }
  if (a === b) {
    return { what, how: `See on kaksiktehe: ${plus(a, a)} = ${sum}.`, why: 'Kaksiktehted on kerge meelde jätta. Nende abil saab arvutada ka naabertehteid.' };
  }
  if (big === 10) {
    return { what, how: `Kümme ja veel ${small} on ${sum}: ${plus(a, b)} = ${sum}.`, why: `Arvus ${sum} on üks kümneline ja ${small} ${small === 1 ? 'üheline' : 'ühelist'}.` };
  }
  if (big < 10 && sum > 10) {
    const fill = 10 - big;
    const rest = small - fill;
    return {
      what,
      how: `Täida kõigepealt kümme: ${plus(big, fill)} = 10. Arvust ${small} jäi veel ${rest} üle: ${plus(10, rest)} = ${sum}.`,
      why: 'Kümneni on kerge liita ja kümnest edasi samuti. Nii saab raske tehte teha kahe kerge sammuga.'
    };
  }
  if (big > 10) {
    const ones = big - 10;
    return {
      what,
      how: `Kümneline jääb paigale. Liida ühelised: ${plus(ones, small)} = ${ones + small}. Kokku ${plus(10, ones + small)} = ${sum}.`,
      why: `${plus(big, small)} käib samamoodi nagu ${plus(ones, small)}, ainult kümme on juures.`
    };
  }
  if (small <= 3) {
    const steps = range(big + 1, sum).join(', ');
    return { what, how: `Alusta suuremast arvust ${big} ja loe ${small} edasi: ${steps}.`, why: 'Liites võib alustada suuremast arvust, siis on vähem lugeda. Vastus on sama.' };
  }
  return { what, how: `Alusta suuremast arvust ${big} ja liida ${small} juurde: ${plus(big, small)} = ${sum}.`, why: 'Liites võib arvude kohad ära vahetada. Vastus on sama.' };
}

// How to work out a − b.
export function explainSub(a: number, b: number): KmExplanation {
  const left = a - b;
  const what = `Arvust ${a} võetakse ${b} ära.`;
  if (b === 0) {
    return { what, how: `Midagi ei võeta ära: ${minus(a, 0)} = ${a}.`, why: 'Nulli lahutades jääb arv samaks.' };
  }
  if (a === b) {
    return { what, how: `Kõik võetakse ära: ${minus(a, b)} = 0.`, why: 'Kui arvust lahutada sama arv, ei jää midagi alles.' };
  }
  if (a === 20) {
    if (b === 10) return { what, how: `20 on kaks kümmet. Üks kümme võetakse ära: ${minus(20, 10)} = 10.`, why: 'Kahest kümnest jääb üks alles.' };
    if (b < 10) return { what, how: `20 on kaks kümmet. Võta ühest kümnest ${b} ära: ${minus(10, b)} = ${10 - b}. Teine kümme jääb alles: ${plus(10, 10 - b)} = ${left}.`, why: 'Üks kümme jääb terveks, teisest võetakse ära.' };
    return { what, how: `Lahuta kõigepealt 10: ${minus(20, 10)} = 10. Siis veel ${b - 10}: ${minus(10, b - 10)} = ${left}.`, why: `Arvus ${b} on üks kümneline ja ${b - 10} ${b - 10 === 1 ? 'üheline' : 'ühelist'}. Need võib lahutada kahes osas.` };
  }
  if (a === 10) {
    return { what, how: `${b} ja ${left} on kümne sõbrad, sellepärast ${minus(10, b)} = ${left}.`, why: `Kontrolli liitmisega: ${plus(left, b)} = 10.` };
  }
  if (a > 10 && b === 10) {
    return { what, how: `Võta kümneline ära, ühelised jäävad alles: ${minus(a, 10)} = ${left}.`, why: `Arvus ${a} on üks kümneline ja ${left} ${left === 1 ? 'üheline' : 'ühelist'}.` };
  }
  if (a > 10 && b < 10 && left === 10) {
    return { what, how: `Võta ühelised ära, kümneline jääb alles: ${minus(a, b)} = 10.`, why: `Arvus ${a} on üks kümneline ja ${b} ${b === 1 ? 'üheline' : 'ühelist'}.` };
  }
  if (a > 10 && b < 10 && left < 10) {
    const ones = a - 10;
    const more = b - ones;
    return {
      what,
      how: `Võta kõigepealt ${ones} ära, et jõuda kümneni: ${minus(a, ones)} = 10. Veel tuleb võtta ${more}: ${minus(10, more)} = ${left}.`,
      why: 'Kümneni on kerge lahutada ja kümnest edasi samuti. Nii saab raske tehte teha kahe kerge sammuga.'
    };
  }
  if (a > 10 && b < 10) {
    const ones = a - 10;
    return {
      what,
      how: `Kümneline jääb paigale. Lahuta ühelised: ${minus(ones, b)} = ${ones - b}. Kokku ${plus(10, ones - b)} = ${left}.`,
      why: `${minus(a, b)} käib samamoodi nagu ${minus(ones, b)}, ainult kümme on juures.`
    };
  }
  if (a > 10) {
    // Both numbers have a ten: 17 − 12.
    return { what, how: `Lahuta kümneline kümnelisest ja ühelised ühelistest: ${minus(a - 10, b - 10)} = ${left}.`, why: `Mõlemas arvus on üks kümneline. Need lähevad vastamisi maha.` };
  }
  if (b <= 3) {
    const steps = range(left, a - 1).reverse().join(', ');
    return { what, how: `Alusta arvust ${a} ja loe ${b} tagasi: ${steps}.`, why: `Kontrolli liitmisega: ${plus(left, b)} = ${a}.` };
  }
  return { what, how: `Mõtle liitmisele: ${plus(b, '?')} = ${a}. Puuduv arv on ${left}, sest ${plus(b, left)} = ${a}.`, why: 'Lahutamine on liitmise vastand. Liitmistehe aitab lahutamist kontrollida.' };
}

/* ------------------------------------------------------------- the picture */

const THINGS = ['🍓', '🫐', '🍎', '🍄', '🌰', '🌼', '🦋', '⭐'] as const;

// Sums within 10 are drawn as things, sums with a teen number as ten-frames.
function addVisual(rng: RNG, a: number, b: number): KmVisual {
  if (a + b <= 10) return { kind: 'things', count: a, more: b, away: 0, emoji: pick(rng, THINGS) };
  return { kind: 'frames', filled: a, extra: b, crossed: 0 };
}

function subVisual(rng: RNG, a: number, b: number): KmVisual {
  if (a <= 10) return { kind: 'things', count: a, more: 0, away: b, emoji: pick(rng, THINGS) };
  return { kind: 'frames', filled: a, extra: 0, crossed: b };
}

/* ---------------------------------------------------------------- the sums */

type Options = { input?: Input; picture?: boolean; nearDouble?: boolean };

// 6 + 7 worked out from the double next to it (the level "Peaaegu kaksikud").
export function explainNearDouble(a: number, b: number): KmExplanation {
  const small = Math.min(a, b);
  const big = Math.max(a, b);
  return {
    what: `Liida arvud ${a} ja ${b} kokku.`,
    how: `Kaksiktehe aitab: ${plus(small, small)} = ${small * 2}. Arv ${big} on ühe võrra suurem kui ${small}, seega ${plus(a, b)} = ${a + b}.`,
    why: 'Kaksiktehte naaber on alati ühe võrra suurem või väiksem kui kaksiktehe ise.'
  };
}

// "6 + 3 = ?"
export function add(rng: RNG, id: string, sum: Sum, { input = 'choice', picture = false, nearDouble = false }: Options = {}): KmQuestion {
  const { a, b } = sum;
  const total = a + b;
  // The picture is drawn before the options so a sum always draws the same thing.
  const visual = picture ? addVisual(rng, a, b) : undefined;
  return {
    id,
    prompt: `${plus(a, b)} = ?`,
    ...(visual ? { visual } : {}),
    input,
    options: input === 'choice' ? numberOptions(rng, total, [total + 1, total - 1, total + 2]) : [],
    answer: String(total),
    fact: addFact(a, b),
    explanation: nearDouble && Math.abs(a - b) === 1 ? explainNearDouble(a, b) : explainAdd(a, b)
  };
}

// "9 − 4 = ?"
export function sub(rng: RNG, id: string, sum: Sum, { input = 'choice', picture = false }: Options = {}): KmQuestion {
  const { a, b } = sum;
  const left = a - b;
  const visual = picture ? subVisual(rng, a, b) : undefined;
  return {
    id,
    prompt: `${minus(a, b)} = ?`,
    ...(visual ? { visual } : {}),
    input,
    options: input === 'choice' ? numberOptions(rng, left, [left + 1, left - 1, left + 2]) : [],
    answer: String(left),
    fact: subFact(a, b),
    explanation: explainSub(a, b)
  };
}

// "6 + ? = 10"
export function missingAddend(rng: RNG, id: string, sum: Sum, input: Input = 'choice'): KmQuestion {
  const { a, b } = sum;
  const total = a + b;
  return {
    id,
    prompt: `${plus(a, '?')} = ${total}`,
    input,
    options: input === 'choice' ? numberOptions(rng, b, [b + 1, b - 1, total]) : [],
    answer: String(b),
    fact: addFact(a, b),
    explanation: {
      what: `Mis arv tuleb arvule ${a} liita, et saada ${total}?`,
      how: total === 10
        ? `${a} ja ${b} on kümne sõbrad: ${plus(a, b)} = 10.`
        : `Loe arvust ${a} edasi kuni arvuni ${total} või lahuta: ${minus(total, a)} = ${b}.`,
      why: `Puuduva liidetava leiab lahutades: ${minus(total, a)} = ${b}. Kontroll: ${plus(a, b)} = ${total}.`
    }
  };
}

// "9 − ? = 5"
export function missingSubtrahend(rng: RNG, id: string, sum: Sum, input: Input = 'choice'): KmQuestion {
  const { a, b } = sum;
  const left = a - b;
  return {
    id,
    prompt: `${minus(a, '?')} = ${left}`,
    input,
    options: input === 'choice' ? numberOptions(rng, b, [b + 1, b - 1, left]) : [],
    answer: String(b),
    fact: subFact(a, b),
    explanation: {
      what: `Mitu tuleb arvust ${a} ära võtta, et alles jääks ${left}?`,
      how: `Lahuta: ${minus(a, left)} = ${b}.`,
      why: `Kontroll: ${minus(a, b)} = ${left}.`
    }
  };
}

const TRUTH = ['Õige', 'Vale'];

// "8 + 5 = 12. Õige või vale?" Half are right; a wrong one is one or two off.
export function trueOrFalse(rng: RNG, id: string, sum: Sum, op: 'add' | 'sub'): KmQuestion {
  const { a, b } = sum;
  const real = op === 'add' ? a + b : a - b;
  const right = randomInt(rng, 0, 1) === 1;
  // A wrong claim stays believable: never below 0, above 20, or (subtracting)
  // more than there was to begin with.
  const most = op === 'add' ? 20 : a;
  const offsets = [1, -1, 2].filter((offset) => real + offset >= 0 && real + offset <= most);
  const shown = right ? real : real + pick(rng, offsets.length ? offsets : [1]);
  const tehe = op === 'add' ? plus(a, b) : minus(a, b);
  const base = op === 'add' ? explainAdd(a, b) : explainSub(a, b);
  return {
    id,
    prompt: `${tehe} = ${shown}. Kas see on õige?`,
    input: 'choice',
    options: TRUTH,
    answer: right ? 'Õige' : 'Vale',
    fact: op === 'add' ? addFact(a, b) : subFact(a, b),
    explanation: {
      what: `Kontrolli, kas ${tehe} on tõesti ${shown}.`,
      how: base.how,
      why: right ? `Vastus ${shown} on õige.` : `Õige vastus on ${real}, mitte ${shown}.`
    }
  };
}

// "7 + 5 = 12. Mis on 12 − 5?" Subtraction read off the addition.
export function family(rng: RNG, id: string, sum: Sum, input: Input = 'choice'): KmQuestion {
  const { a, b } = sum;
  const total = a + b;
  return {
    id,
    prompt: `${plus(a, b)} = ${total}. Mis on ${minus(total, b)}?`,
    input,
    options: input === 'choice' ? numberOptions(rng, a, [a + 1, a - 1, b]) : [],
    answer: String(a),
    fact: subFact(total, b),
    explanation: {
      what: `Tehe ${plus(a, b)} = ${total} on ette antud. Selle abil tuleb leida ${minus(total, b)}.`,
      how: `Kui ${plus(a, b)} = ${total}, siis ${minus(total, b)} = ${a}.`,
      why: 'Liitmine ja lahutamine on vastandid. Kui summast üks arv ära võtta, jääb teine alles.'
    }
  };
}

/* -------------------------------------------------------------- the stories */

// `many` is the partitive after a number ("5 pähklit"). Stories never use the
// number 1, so the partitive always fits.
type Story = { whose: string; many: string; emoji: string; gets: string; loses: string };

const STORIES: readonly Story[] = [
  { whose: 'Oraval', many: 'pähklit', emoji: '🌰', gets: 'Ta leiab veel', loses: 'Ta sööb ära' },
  { whose: 'Siilil', many: 'seent', emoji: '🍄', gets: 'Ta korjab veel', loses: 'Ta annab sõbrale' },
  { whose: 'Karul', many: 'marja', emoji: '🫐', gets: 'Ta korjab veel', loses: 'Ta sööb ära' },
  { whose: 'Jänesel', many: 'porgandit', emoji: '🥕', gets: 'Ta saab veel', loses: 'Ta sööb ära' },
  { whose: 'Hiirel', many: 'juustutükki', emoji: '🧀', gets: 'Ta leiab veel', loses: 'Ta viib pessa' }
];

// "Oraval on 5 pähklit. Ta leiab veel 3. Mitu pähklit on oraval nüüd?"
export function storyAdd(rng: RNG, id: string, sum: Sum, input: Input = 'choice'): KmQuestion {
  const story = pick(rng, STORIES);
  const { a, b } = sum;
  const total = a + b;
  const base = explainAdd(a, b);
  return {
    id,
    prompt: `${story.whose} on ${a} ${story.many}. ${story.gets} ${b}. Mitu ${story.many} on ${story.whose.toLowerCase()} nüüd?`,
    input,
    options: input === 'choice' ? numberOptions(rng, total, [total + 1, total - 1, Math.abs(a - b)]) : [],
    answer: String(total),
    fact: addFact(a, b),
    explanation: {
      what: `Alguses oli ${a} ${story.many} ja juurde tuli ${b}. Küsitakse, mitu on kokku.`,
      how: `Juurde tulemine tähendab liitmist: ${plus(a, b)} = ${total}. ${base.how}`,
      why: 'Kui midagi tuleb juurde, liidame.'
    }
  };
}

// "Siilil oli 9 seent. Ta annab sõbrale 4. Mitu seent jääb siilile alles?"
export function storySub(rng: RNG, id: string, sum: Sum, input: Input = 'choice'): KmQuestion {
  const story = pick(rng, STORIES);
  const { a, b } = sum;
  const left = a - b;
  const base = explainSub(a, b);
  return {
    id,
    prompt: `${story.whose} on ${a} ${story.many}. ${story.loses} ${b}. Mitu ${story.many} jääb alles?`,
    input,
    options: input === 'choice' ? numberOptions(rng, left, [left + 1, left - 1, a + b]) : [],
    answer: String(left),
    fact: subFact(a, b),
    explanation: {
      what: `Alguses oli ${a} ${story.many} ja ${b} läks ära. Küsitakse, mitu jäi alles.`,
      how: `Ära minemine tähendab lahutamist: ${minus(a, b)} = ${left}. ${base.how}`,
      why: 'Kui midagi läheb ära, lahutame.'
    }
  };
}

/* ------------------------------------------------------------ picking sums */

// A sum drawn evenly from every pair the test allows. The lists are short
// (at most 231 pairs), so they are built per call.
export function pickAdd(rng: RNG, allows: (a: number, b: number) => boolean): Sum {
  const pairs: Sum[] = [];
  for (let a = 0; a <= 20; a += 1) for (let b = 0; a + b <= 20; b += 1) if (allows(a, b)) pairs.push({ a, b });
  return pick(rng, pairs);
}

export function pickSub(rng: RNG, allows: (a: number, b: number) => boolean): Sum {
  const pairs: Sum[] = [];
  for (let a = 0; a <= 20; a += 1) for (let b = 0; b <= a; b += 1) if (allows(a, b)) pairs.push({ a, b });
  return pick(rng, pairs);
}

// A review question for a sum the child has found hard.
export function reviewSum(rng: RNG, id: string, fact: KmFact): KmQuestion {
  if (fact.op === 'sub') return sub(rng, id, { a: fact.a, b: fact.b }, { input: 'number' });
  // Asked in either order: 3 + 8 and 8 + 3 are the same fact.
  const [first, second] = shuffleWithRng(rng, [fact.a, fact.b]);
  return add(rng, id, { a: first, b: second }, { input: 'number' });
}
