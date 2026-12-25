'use client';

import { useState } from 'react';
import { factKey } from '@/lib/korrutusmang/facts';
import type { KmFact, KmFactLevelName, KmGame } from '@/lib/korrutusmang/types';

const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export const KM_FACT_LEVEL_LABEL: Record<KmFactLevelName, string> = {
  new: 'veel harjutamata',
  growing: 'õpin veel',
  shaky: 'vajab kordamist',
  learnt: 'selge'
};

type Op = KmFact['op'];

// What each table shows in a cell: the fact it stands for and how it reads.
// Multiplying and adding store the smaller number first. Dividing and
// subtracting read "row: what is taken, column: the answer".
const TABLES: Record<Op, { sign: string; corner: string; fact: (row: number, column: number) => KmFact; label: (row: number, column: number) => string }> = {
  mul: { sign: '×', corner: 'Korda', fact: (row, column) => ({ a: Math.min(row, column), b: Math.max(row, column), op: 'mul' }), label: (row, column) => `${row} × ${column} = ${row * column}` },
  div: { sign: ':', corner: 'Jaga', fact: (row, column) => ({ a: row * column, b: row, op: 'div' }), label: (row, column) => `${row * column} : ${row} = ${column}` },
  add: { sign: '+', corner: 'Liida', fact: (row, column) => ({ a: Math.min(row, column), b: Math.max(row, column), op: 'add' }), label: (row, column) => `${row} + ${column} = ${row + column}` },
  sub: { sign: '−', corner: 'Lahuta', fact: (row, column) => ({ a: row + column, b: row, op: 'sub' }), label: (row, column) => `${row + column} − ${row} = ${column}` }
};

const GAME_OPS: Record<KmGame, { ops: [Op, Op]; switchLabel: string }> = {
  korrutus: { ops: ['mul', 'div'], switchLabel: 'Korrutamine või jagamine' },
  arvutus: { ops: ['add', 'sub'], switchLabel: 'Liitmine või lahutamine' }
};

// The 10 × 10 table, each cell coloured by how well the fact is known. The
// switch shows the same table for the opposite operation. `game` picks the
// pair: × and : for Korrutusmäng, + and − for Arvutusmäng.
export default function KmFactGrid({ facts, caption, game = 'korrutus' }: { facts: Record<string, KmFactLevelName>; caption: string; game?: KmGame }) {
  const { ops, switchLabel } = GAME_OPS[game];
  const [op, setOp] = useState<Op>(ops[0]);
  const table = TABLES[op];
  return (
    <figure className='kmg-grid'>
      <figcaption className='kmg-grid-head'>
        <span>{caption}</span>
        <span className='kmg-grid-switch' role='group' aria-label={switchLabel}>
          {ops.map((item) => <button key={item} type='button' aria-pressed={op === item} onClick={() => setOp(item)}>{TABLES[item].sign}</button>)}
        </span>
      </figcaption>
      <table className='kmg-grid-table'>
        <thead>
          <tr><th scope='col' aria-label={table.corner}>{table.sign}</th>{NUMBERS.map((column) => <th key={column} scope='col'>{column}</th>)}</tr>
        </thead>
        <tbody>
          {NUMBERS.map((row) => (
            <tr key={row}>
              <th scope='row'>{row}</th>
              {NUMBERS.map((column) => {
                const level = facts[factKey(table.fact(row, column))] ?? 'new';
                const label = table.label(row, column);
                return <td key={column} data-level={level} title={`${label}: ${KM_FACT_LEVEL_LABEL[level]}`} aria-label={`${label}, ${KM_FACT_LEVEL_LABEL[level]}`} />;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className='kmg-grid-legend'>
        {(['learnt', 'growing', 'shaky', 'new'] as const).map((level) => <span key={level} data-level={level}>{KM_FACT_LEVEL_LABEL[level]}</span>)}
      </p>
    </figure>
  );
}
