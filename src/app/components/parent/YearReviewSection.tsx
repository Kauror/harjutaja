'use client';

import Link from 'next/link';
import { ParentAccordionSection } from './ParentAccordionSection';
import { CHILD_PROFILES } from '@/lib/profiles';
import { LEARNERS } from '@/lib/shared/types';
import { YEAR_REVIEW_DAYS, type YearReviewSwitch, type YearReviewSwitches } from '@/lib/yearReview';
import { formatDayMonth } from '@/lib/schoolTimetable';
import { failureMessage, jsonInit } from './parentApi';
import type { Learner } from './types';
import { useParentApi, useParentResource, useParentSaving } from './useParentApi';

function stateText(state: YearReviewSwitch) {
  if (!state.on) return 'Laps seda ei näe.';
  if (!state.firstOpened || !state.lastDay) return 'Ootab lapse lehel. Laps pole veel vaadanud.';
  return `Vaadatud ${formatDayMonth(state.firstOpened)}. Jääb lapse lehele kuni ${formatDayMonth(state.lastDay)}.`;
}

function shortState(name: string, state: YearReviewSwitch) {
  if (!state.on) return `${name} ei näe`;
  if (!state.firstOpened || !state.lastDay) return `${name} pole veel vaadanud`;
  return `${name} näeb kuni ${formatDayMonth(state.lastDay)}`;
}

// "Minu aasta" on the parent's Täna view, only around New Year: look at it
// first, then switch it on for each child (KO, 23.12). A closed row in the
// list, so a seasonal thing takes no more room than the rest (KO, 25.12).
export function YearReviewSection({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const api = useParentApi();
  const saving = useParentSaving();
  const { data, setData } = useParentResource<YearReviewSwitches>('yearReview');
  if (!data?.season) return null;

  const toggle = (learner: Learner, on: boolean) => api.guarded(async () => {
    api.setError('');
    api.setNotice('');
    const res = await api.request('/api/parent/year-review', jsonInit('POST', { learner, on }));
    if (!res.ok) {
      api.setError(await failureMessage(res, 'Aasta kokkuvõtet ei saanud muuta.'));
      return;
    }
    setData(await res.json() as YearReviewSwitches);
    const name = CHILD_PROFILES[learner];
    api.setNotice(on ? `${name.name} näeb nüüd oma aastat.` : `Aasta kokkuvõte on ${name.allative} peidetud.`);
  });

  return (
    <ParentAccordionSection title={`🎁 Minu aasta ${data.year}`} summary={LEARNERS.map((learner) => shortState(CHILD_PROFILES[learner].name, data.children[learner])).join(' · ')} open={open} onToggle={onToggle}>
      <p className='pv-hint'>Lapse aasta kokkuvõte lehitsetava loona. Kaart jääb lapse lehele {YEAR_REVIEW_DAYS} päevaks alates esimesest vaatamisest.</p>
      {LEARNERS.map((learner) => (
        <label key={learner} className='pk-kids-switch'>
          <input type='checkbox' role='switch' checked={data.children[learner].on} disabled={saving} onChange={(event) => void toggle(learner, event.target.checked)} />
          <span>
            <strong>Näita {CHILD_PROFILES[learner].allative}</strong>
            <small>{stateText(data.children[learner])}</small>
          </span>
        </label>
      ))}
      <div className='pv-btns'>
        {LEARNERS.map((learner) => (
          <Link key={learner} className='pv-btn' data-k='no' href={`/vanem/minu-aasta/${learner}`}>Vaata {CHILD_PROFILES[learner].genitive} aastat</Link>
        ))}
      </div>
    </ParentAccordionSection>
  );
}
