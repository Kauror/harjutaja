'use client';

import { formatStars } from '@/lib/formatStars';
import type { ParentToday, ParentTodayChild, ParentTodayRow } from '@/lib/parentToday';
import { learnerLabel } from './format';
import { LEARNERS, type MonthlyPrize } from './types';
import { useParentResource } from './useParentApi';

const AVATARS = { kaspar: '👦', janne: '👧' } as const;

function percent(done: number, total: number) {
  return total > 0 ? `${Math.round((done / total) * 100)}%` : '0%';
}

// One kind of work: the bar with its count, then only what the child has
// already done or sent for approval. The list starts the day empty and grows
// (KO 25.12); what is left shows in the count.
function Progress({ title, done, total, rows }: { title: string; done: number; total: number; rows: ParentTodayRow[] }) {
  const finished = rows.filter((row) => row.state !== 'todo');
  return (
    <div className='pv-progress'>
      <div className='pv-bar'><span>{title}</span><i aria-hidden><b style={{ width: percent(done, total) }} /></i><span>{done}/{total}</span></div>
      {finished.length > 0 ? (
        <ul className='pv-list' aria-label={`${title}, tehtud`}>
          {finished.map((row, index) => (
            <li key={`${row.name}-${index}`} className='pv-row' data-s={row.state}>
              <i aria-hidden />
              <span>{row.name}</span>
              <small>{row.meta}</small>
            </li>
          ))}
        </ul>
      ) : total > 0 ? <p className='pv-none'>Veel pole midagi tehtud</p> : null}
    </div>
  );
}

function ChildToday({ child }: { child: ParentTodayChild }) {
  const name = learnerLabel(child.learner);
  return (
    <section className='pv-card pv-kid' data-learner={child.learner} aria-label={`${name} täna`}>
      <div className='pv-kid-head'>
        <strong><span aria-hidden>{AVATARS[child.learner]}</span> {name}</strong>
        <span className='pv-stars'>⭐ {formatStars(child.balance)}</span>
      </div>
      <Progress title='Harjutused' {...child.exercises} />
      <Progress title='Tegevused' {...child.tasks} />
      {child.left.length === 0 ? <p className='pv-done'>✓ Kõik tänane on tehtud</p> : null}
    </section>
  );
}

// One card per child, side by side where there is room: today's exercises and
// tasks as two bars, each with what is done so far under it.
export function TodayChildren() {
  const { data } = useParentResource<ParentToday>('today');
  if (!data) return <p className='pv-hint'>Laadin...</p>;
  return <div className='pv-kids'>{LEARNERS.map((learner) => <ChildToday key={learner} child={data.children[learner]} />)}</div>;
}

// This month's trophies as one line: who leads and by how much.
export function MonthlyRace() {
  const { data } = useParentResource<MonthlyPrize>('monthly');
  if (!data) return null;
  const { kasparTrophies: kaspar, janneTrophies: janne } = data.standing;
  return (
    <div className='pv-race-block'>
      <p className='pv-foot'>Kuu karikad</p>
      <div className='pv-race' role='img' aria-label={`Kuu karikad: Kaspar ${kaspar}, Janne ${janne}`}>
        <span data-learner='kaspar'>Kaspar {kaspar}</span>
        <i aria-hidden><b style={{ flex: Math.max(kaspar, kaspar + janne === 0 ? 1 : 0) }} /><b style={{ flex: Math.max(janne, kaspar + janne === 0 ? 1 : 0) }} /></i>
        <span data-learner='janne'>{janne} Janne</span>
      </div>
    </div>
  );
}
