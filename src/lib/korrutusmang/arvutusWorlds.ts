// Arvutusmäng's map: five worlds of adding and subtracting within 20, in the
// order a first-grader meets them. Worlds 21–22 stay within 10, world 23
// meets the numbers 11–20 without crossing ten, worlds 24–25 cross it.
// World ids start at 21 so they never meet Korrutusmäng's 1–10; level ids are
// a1-l1 … a5-l8. Level names are adventure names, never topic names (Henrik
// 5.12), and no world is described on the map.

import type { RNG } from '@/lib/random';
import { add, family, missingAddend, missingSubtrahend, pickAdd, pickSub, storyAdd, storySub, sub, trueOrFalse } from '@/lib/korrutusmang/arvutus';
import type { KmLevel, KmQuestion } from '@/lib/korrutusmang/types';

export type ArvutusMaker = (rng: RNG, id: string) => KmQuestion;
export type ArvutusLevelSpec = KmLevel & { makers: ArvutusMaker[] };

export const AM_FIRST_WORLD = 21;

function level(world: number, index: number, kind: KmLevel['kind'], title: string, goal: string, emoji: string, questionCount: number, makers: ArvutusMaker[]): ArvutusLevelSpec {
  return { id: `a${world}-l${index}`, world: AM_FIRST_WORLD - 1 + world, index, kind, title, goal, emoji, questionCount, makers };
}

/* ------------------------------------------------- which sums a level asks */

// Adding within 10, both numbers at least 1.
const add10 = (a: number, b: number) => a >= 1 && b >= 1 && a + b <= 10;
const addSmall = (a: number, b: number) => a >= 1 && b >= 1 && a + b <= 6;
const addOneTwo = (a: number, b: number) => a >= 1 && a + b <= 10 && b <= 2;
const doublesSmall = (a: number, b: number) => a === b && a >= 1 && a <= 5;
const tenFriends = (a: number, b: number) => a + b === 10 && a >= 1 && b >= 1;

const sub10 = (a: number, b: number) => a >= 2 && a <= 10 && b >= 1 && b < a;
const subSmall = (a: number, b: number) => a >= 2 && a <= 6 && b >= 1 && b < a;
const subOneTwo = (a: number, b: number) => a >= 2 && a <= 10 && (b <= 2 || b === a);
const fromTen = (a: number, b: number) => a === 10 && b >= 1 && b <= 9;

// The numbers 11–20 without crossing ten.
const tenPlus = (a: number, b: number) => a === 10 && b >= 1 && b <= 10;
const teenToTen = (a: number, b: number) => a >= 11 && a <= 19 && (b === a - 10 || b === 10);
const teenAdd = (a: number, b: number) => a >= 11 && a <= 18 && b >= 1 && a + b <= 20 && a + b !== 20;
const teenSub = (a: number, b: number) => a >= 12 && a <= 19 && b >= 1 && b < a - 10;
const doublesBig = (a: number, b: number) => a === b && a >= 6 && a <= 10;
const noCrossAdd = (a: number, b: number) => tenPlus(a, b) || teenAdd(a, b) || (a >= 11 && b >= 1 && a + b === 20);
const noCrossSub = (a: number, b: number) => teenToTen(a, b) || teenSub(a, b);

// Crossing ten: both numbers under 10, the sum over 10.
const crossAdd = (a: number, b: number) => a <= 9 && b <= 9 && a + b >= 11;
const nineAdd = (a: number, b: number) => a === 9 && b >= 2 && b <= 9;
const eightSevenAdd = (a: number, b: number) => (a === 8 || a === 7) && b >= 4 && b <= 9 && a + b >= 11;
const nearDoubles = (a: number, b: number) => Math.abs(a - b) === 1 && a + b >= 11 && a <= 9 && b <= 9;
const crossSub = (a: number, b: number) => a >= 11 && a <= 18 && b <= 9 && a - b <= 9;
const crossSubEasy = (a: number, b: number) => crossSub(a, b) && b - (a - 10) <= 2;

// Everything within 10, and everything within 20.
const anyAdd20 = (a: number, b: number) => a >= 1 && b >= 1 && a + b <= 20 && a + b >= 6;
const anySub20 = (a: number, b: number) => a >= 6 && b >= 1 && b < a;
// Stories never use the number 1 (the partitive would not fit).
const story = (allows: (a: number, b: number) => boolean) => (a: number, b: number) => a >= 2 && b >= 2 && allows(a, b);

/* ---------------------------------------------------------------- 1 Marjamets */

const WORLD1: ArvutusLevelSpec[] = [
  level(1, 1, 'avasta', 'Marjakorv', 'Korvi tuleb marju juurde. Loe kokku, kui palju neid nüüd on.', '🧺', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, addSmall), { picture: true })
  ]),
  level(1, 2, 'harjuta', 'Mustikaretk', 'Metsas on marju igal sammul. Liida need kokku.', '🫐', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, add10), { picture: true }),
    (rng, id) => add(rng, id, pickAdd(rng, add10))
  ]),
  level(1, 3, 'avasta', 'Sipelga rada', 'Sipelgas astub ühe või kaks sammu edasi. Kuhu ta jõuab?', '🐜', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, addOneTwo), { picture: true }),
    (rng, id) => add(rng, id, pickAdd(rng, addOneTwo))
  ]),
  level(1, 4, 'avasta', 'Kaksikute lagendik', 'Lagendikul kasvab kõike kahekaupa ja ühepalju.', '🍒', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, doublesSmall), { picture: true }),
    (rng, id) => add(rng, id, pickAdd(rng, add10)),
    (rng, id) => add(rng, id, pickAdd(rng, doublesSmall), { input: 'number' })
  ]),
  level(1, 5, 'avasta', 'Kümne sõbrad', 'Lõkke ääres istuvad arvud paarikaupa. Iga paar annab kokku kümme.', '🔥', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, tenFriends), { picture: true }),
    (rng, id) => missingAddend(rng, id, pickAdd(rng, tenFriends))
  ]),
  level(1, 6, 'harjuta', 'Marjakoorem', 'Kirjuta vastus ise. Kui palju marju koju jõuab?', '🍓', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, add10), { input: 'number' }),
    (rng, id) => add(rng, id, pickAdd(rng, tenFriends), { input: 'number' })
  ]),
  level(1, 7, 'harjuta', 'Kadunud marjad', 'Üks arv on tehtest kaduma läinud. Leia see üles.', '🔍', 8, [
    (rng, id) => missingAddend(rng, id, pickAdd(rng, add10)),
    (rng, id) => storyAdd(rng, id, pickAdd(rng, story(add10))),
    (rng, id) => missingAddend(rng, id, pickAdd(rng, tenFriends), 'number')
  ]),
  level(1, 8, 'boss', 'Marjametsa valvur', 'Valvur laseb edasi ainult need, kes oskavad kümne piires liita.', '🐻', 10, [
    (rng, id) => add(rng, id, pickAdd(rng, add10), { input: 'number' }),
    (rng, id) => missingAddend(rng, id, pickAdd(rng, tenFriends)),
    (rng, id) => add(rng, id, pickAdd(rng, add10)),
    (rng, id) => storyAdd(rng, id, pickAdd(rng, story(add10)))
  ])
];

/* -------------------------------------------------------------- 2 Liblikaniit */

const WORLD2: ArvutusLevelSpec[] = [
  level(2, 1, 'avasta', 'Lendu läinud liblikad', 'Osa liblikaid lendab minema. Mitu jääb õiele alles?', '🦋', 8, [
    (rng, id) => sub(rng, id, pickSub(rng, subSmall), { picture: true })
  ]),
  level(2, 2, 'harjuta', 'Tuulehoog', 'Tuul viib õielehti kaasa. Arvuta, mitu jääb alles.', '🍃', 8, [
    (rng, id) => sub(rng, id, pickSub(rng, sub10), { picture: true }),
    (rng, id) => sub(rng, id, pickSub(rng, sub10))
  ]),
  level(2, 3, 'avasta', 'Teo teekond', 'Tigu roomab ühe või kaks sammu tagasi. Kuhu ta jõuab?', '🐌', 8, [
    (rng, id) => sub(rng, id, pickSub(rng, subOneTwo), { picture: true }),
    (rng, id) => sub(rng, id, pickSub(rng, subOneTwo))
  ]),
  level(2, 4, 'avasta', 'Kümme kroonlehte', 'Lillel on kümme kroonlehte. Mitu jääb, kui osa langeb?', '🌼', 8, [
    (rng, id) => sub(rng, id, pickSub(rng, fromTen), { picture: true }),
    (rng, id) => sub(rng, id, pickSub(rng, fromTen))
  ]),
  level(2, 5, 'harjuta', 'Niidu saladus', 'Kirjuta vastus ise. Niit avab oma saladuse täpsele arvutajale.', '🌾', 8, [
    (rng, id) => sub(rng, id, pickSub(rng, sub10), { input: 'number' }),
    (rng, id) => sub(rng, id, pickSub(rng, fromTen), { input: 'number' })
  ]),
  level(2, 6, 'avasta', 'Kaksikliblikad', 'Igal liitmisel on oma lahutamine. Leia paariline.', '🪞', 8, [
    (rng, id) => family(rng, id, pickAdd(rng, add10))
  ]),
  level(2, 7, 'harjuta', 'Kadunud arv', 'Üks arv on peitu läinud. Leia see üles.', '🔍', 8, [
    (rng, id) => missingSubtrahend(rng, id, pickSub(rng, sub10)),
    (rng, id) => storySub(rng, id, pickSub(rng, story(sub10))),
    (rng, id) => family(rng, id, pickAdd(rng, add10), 'number')
  ]),
  level(2, 8, 'boss', 'Niidu kuninganna', 'Kuninganna küsib läbisegi liitmist ja lahutamist. Vaata märki!', '👑', 10, [
    (rng, id) => sub(rng, id, pickSub(rng, sub10), { input: 'number' }),
    (rng, id) => add(rng, id, pickAdd(rng, add10), { input: 'number' }),
    (rng, id) => missingSubtrahend(rng, id, pickSub(rng, sub10)),
    (rng, id) => storySub(rng, id, pickSub(rng, story(sub10))),
    (rng, id) => trueOrFalse(rng, id, pickSub(rng, sub10), 'sub')
  ])
];

/* --------------------------------------------------------------- 3 Kümne loss */

const WORLD3: ArvutusLevelSpec[] = [
  level(3, 1, 'avasta', 'Lossi värav', 'Värava taga on kümme ja veel natuke. Mis arv see on?', '🚪', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, tenPlus), { picture: true }),
    (rng, id) => add(rng, id, pickAdd(rng, tenPlus))
  ]),
  level(3, 2, 'avasta', 'Tornitrepp', 'Astu trepist alla täpselt kümneni või võta kümme ära.', '🪜', 8, [
    (rng, id) => sub(rng, id, pickSub(rng, teenToTen), { picture: true }),
    (rng, id) => sub(rng, id, pickSub(rng, teenToTen))
  ]),
  level(3, 3, 'harjuta', 'Rüütlite rivi', 'Rivisse tuleb rüütleid juurde. Kümme seisab paigal, ülejäänud loe kokku.', '🛡️', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, teenAdd), { picture: true }),
    (rng, id) => add(rng, id, pickAdd(rng, teenAdd))
  ]),
  level(3, 4, 'harjuta', 'Lossi kelder', 'Keldrist viiakse tünne ära. Mitu jääb alles?', '🛢️', 8, [
    (rng, id) => sub(rng, id, pickSub(rng, teenSub), { picture: true }),
    (rng, id) => sub(rng, id, pickSub(rng, teenSub))
  ]),
  level(3, 5, 'avasta', 'Kaksikdraakonid', 'Lossi kaksikdraakonitel on kõike ühepalju. Kui palju on neil kahe peale kokku?', '🐲', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, doublesBig), { picture: true }),
    (rng, id) => add(rng, id, pickAdd(rng, doublesBig)),
    (rng, id) => add(rng, id, pickAdd(rng, teenAdd), { input: 'number' })
  ]),
  level(3, 6, 'harjuta', 'Aardekamber', 'Kirjuta vastus ise. Aardekirst avaneb õige arvuga.', '💰', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, noCrossAdd), { input: 'number' }),
    (rng, id) => sub(rng, id, pickSub(rng, noCrossSub), { input: 'number' }),
    (rng, id) => missingAddend(rng, id, pickAdd(rng, tenPlus))
  ]),
  level(3, 7, 'harjuta', 'Lossi lood', 'Lossirahvas jutustab lugusid. Loe hoolega ja arvuta.', '📜', 8, [
    (rng, id) => storyAdd(rng, id, pickAdd(rng, story(noCrossAdd))),
    (rng, id) => storySub(rng, id, pickSub(rng, story(noCrossSub))),
    (rng, id) => trueOrFalse(rng, id, pickAdd(rng, teenAdd), 'add')
  ]),
  level(3, 8, 'boss', 'Lossi valvur', 'Valvur tunneb kõiki arve kahekümneni. Kas sina ka?', '🦉', 10, [
    (rng, id) => add(rng, id, pickAdd(rng, noCrossAdd), { input: 'number' }),
    (rng, id) => sub(rng, id, pickSub(rng, noCrossSub), { input: 'number' }),
    (rng, id) => add(rng, id, pickAdd(rng, doublesBig), { input: 'number' }),
    (rng, id) => storySub(rng, id, pickSub(rng, story(noCrossSub))),
    (rng, id) => missingAddend(rng, id, pickAdd(rng, tenPlus), 'number')
  ])
];

/* --------------------------------------------------------------- 4 Kümne sild */

const WORLD4: ArvutusLevelSpec[] = [
  level(4, 1, 'avasta', 'Esimene sillakivi', 'Üheksal on kümneni ainult üks samm. Täida kümme ja astu edasi.', '🪨', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, nineAdd), { picture: true }),
    (rng, id) => add(rng, id, pickAdd(rng, nineAdd))
  ]),
  level(4, 2, 'avasta', 'Teine sillakivi', 'Kaheksa ja seitse tahavad samuti kümneni jõuda. Aita neid.', '🌉', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, eightSevenAdd), { picture: true }),
    (rng, id) => add(rng, id, pickAdd(rng, eightSevenAdd))
  ]),
  level(4, 3, 'harjuta', 'Jõe kohal', 'Sild kõigub, aga sina tead teed: kõigepealt kümme, siis edasi.', '🌊', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, crossAdd), { picture: true }),
    (rng, id) => add(rng, id, pickAdd(rng, crossAdd)),
    (rng, id) => add(rng, id, pickAdd(rng, crossAdd), { input: 'number' })
  ]),
  level(4, 4, 'avasta', 'Peaaegu kaksikud', 'Need arvud on kaksikute naabrid. Kaksiktehe aitab.', '🦆', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, nearDoubles), { nearDouble: true }),
    (rng, id) => add(rng, id, pickAdd(rng, doublesBig)),
    (rng, id) => add(rng, id, pickAdd(rng, nearDoubles), { input: 'number', nearDouble: true })
  ]),
  level(4, 5, 'harjuta', 'Tormine sild', 'Kirjuta vastus ise ja ära lase tormil end segada.', '⛈️', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, crossAdd), { input: 'number' }),
    (rng, id) => trueOrFalse(rng, id, pickAdd(rng, crossAdd), 'add')
  ]),
  level(4, 6, 'harjuta', 'Sillavahi küsimused', 'Sillavaht küsib kadunud arve ja jutustab lugusid.', '💂', 8, [
    (rng, id) => missingAddend(rng, id, pickAdd(rng, crossAdd)),
    (rng, id) => storyAdd(rng, id, pickAdd(rng, story(crossAdd))),
    (rng, id) => add(rng, id, pickAdd(rng, crossAdd), { input: 'number' })
  ]),
  level(4, 7, 'harjuta', 'Viimane sillakaar', 'Kõik liitmised kahekümneni läbisegi. Teine kallas paistab!', '🌈', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, anyAdd20), { input: 'number' }),
    (rng, id) => add(rng, id, pickAdd(rng, crossAdd), { input: 'number' }),
    (rng, id) => missingAddend(rng, id, pickAdd(rng, crossAdd), 'number')
  ]),
  level(4, 8, 'boss', 'Sillatroll', 'Troll laseb üle silla ainult need, kes oskavad üle kümne liita.', '🧌', 10, [
    (rng, id) => add(rng, id, pickAdd(rng, crossAdd), { input: 'number' }),
    (rng, id) => add(rng, id, pickAdd(rng, anyAdd20), { input: 'number' }),
    (rng, id) => missingAddend(rng, id, pickAdd(rng, crossAdd)),
    (rng, id) => storyAdd(rng, id, pickAdd(rng, story(crossAdd)))
  ])
];

/* ---------------------------------------------------------------- 5 Tähetorn */

const WORLD5: ArvutusLevelSpec[] = [
  level(5, 1, 'avasta', 'Langev täht', 'Täht langeb läbi kümne. Võta kõigepealt kümneni, siis edasi.', '🌠', 8, [
    (rng, id) => sub(rng, id, pickSub(rng, crossSubEasy), { picture: true }),
    (rng, id) => sub(rng, id, pickSub(rng, crossSubEasy))
  ]),
  level(5, 2, 'avasta', 'Tähetrepp', 'Iga aste viib alla läbi kümne. Astu kahe sammuga.', '🪜', 8, [
    (rng, id) => sub(rng, id, pickSub(rng, crossSub), { picture: true }),
    (rng, id) => sub(rng, id, pickSub(rng, crossSub))
  ]),
  level(5, 3, 'harjuta', 'Tähesadu', 'Kirjuta vastus ise. Tähti sajab palju, aga sina jõuad kõik kokku lugeda.', '✨', 8, [
    (rng, id) => sub(rng, id, pickSub(rng, crossSub), { input: 'number' }),
    (rng, id) => sub(rng, id, pickSub(rng, crossSub))
  ]),
  level(5, 4, 'avasta', 'Tähepaarid', 'Igal liitmisel on taevas oma lahutamine. Leia paariline.', '💫', 8, [
    (rng, id) => family(rng, id, pickAdd(rng, crossAdd)),
    (rng, id) => family(rng, id, pickAdd(rng, crossAdd), 'number')
  ]),
  level(5, 5, 'harjuta', 'Teleskoop', 'Teleskoobist paistab tehe, aga üks arv on pilve taga.', '🔭', 8, [
    (rng, id) => missingSubtrahend(rng, id, pickSub(rng, crossSub)),
    (rng, id) => missingAddend(rng, id, pickAdd(rng, crossAdd), 'number'),
    (rng, id) => trueOrFalse(rng, id, pickSub(rng, crossSub), 'sub')
  ]),
  level(5, 6, 'harjuta', 'Tähelood', 'Tähetark jutustab lugusid. Kas tuleb liita või lahutada?', '📖', 8, [
    (rng, id) => storySub(rng, id, pickSub(rng, story(crossSub))),
    (rng, id) => storyAdd(rng, id, pickAdd(rng, story(anyAdd20))),
    (rng, id) => storySub(rng, id, pickSub(rng, story(anySub20)), 'number')
  ]),
  level(5, 7, 'harjuta', 'Komeedi kannul', 'Kõik tehted kahekümneni läbisegi. Püsi komeedil kannul!', '☄️', 8, [
    (rng, id) => add(rng, id, pickAdd(rng, anyAdd20), { input: 'number' }),
    (rng, id) => sub(rng, id, pickSub(rng, anySub20), { input: 'number' }),
    (rng, id) => sub(rng, id, pickSub(rng, crossSub), { input: 'number' }),
    (rng, id) => add(rng, id, pickAdd(rng, crossAdd), { input: 'number' })
  ]),
  level(5, 8, 'boss', 'Tähetorni valvur', 'Kõige kõrgem torn ja viimane vastane. Näita, mida kõike oskad!', '🌟', 12, [
    (rng, id) => sub(rng, id, pickSub(rng, crossSub), { input: 'number' }),
    (rng, id) => add(rng, id, pickAdd(rng, crossAdd), { input: 'number' }),
    (rng, id) => sub(rng, id, pickSub(rng, anySub20), { input: 'number' }),
    (rng, id) => missingSubtrahend(rng, id, pickSub(rng, crossSub)),
    (rng, id) => storySub(rng, id, pickSub(rng, story(anySub20))),
    (rng, id) => add(rng, id, pickAdd(rng, anyAdd20), { input: 'number' })
  ])
];

export const AM_LEVEL_SPECS: ArvutusLevelSpec[] = [...WORLD1, ...WORLD2, ...WORLD3, ...WORLD4, ...WORLD5];

// Name, emoji and the levels of each world, in map order.
export const AM_WORLD_LIST: Array<{ id: number; name: string; emoji: string; description: string; levels: ArvutusLevelSpec[] }> = [
  { id: AM_FIRST_WORLD, name: 'Marjamets', emoji: '🍓', description: 'Liitmine 10 piires.', levels: WORLD1 },
  { id: AM_FIRST_WORLD + 1, name: 'Liblikaniit', emoji: '🦋', description: 'Lahutamine 10 piires.', levels: WORLD2 },
  { id: AM_FIRST_WORLD + 2, name: 'Kümne loss', emoji: '🏰', description: 'Arvud 11–20, üle kümne minemata.', levels: WORLD3 },
  { id: AM_FIRST_WORLD + 3, name: 'Kümne sild', emoji: '🌉', description: 'Liitmine üleminekuga kümnest.', levels: WORLD4 },
  { id: AM_FIRST_WORLD + 4, name: 'Tähetorn', emoji: '🔭', description: 'Lahutamine üleminekuga kümnest ja kõik koos.', levels: WORLD5 }
];
