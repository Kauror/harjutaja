'use client';

import type { FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { formatStars } from '@/lib/formatStars';
import type { TeamGoalSettings, TeamGoalView } from '@/lib/teamGoal';
import { teamGoalStatus } from '@/app/components/TeamGoalCard';
import { failureMessage, jsonInit } from './parentApi';
import { ParentFold, ParentHelp, ParentSwitch } from './ParentParts';
import { useParentApi, useParentResource, useParentSaving } from './useParentApi';

type TeamGoalPayload = { settings: TeamGoalSettings; week: TeamGoalView };

// "Ühine eesmärk": the weekly goal both children reach together (KO, 19.12).
export function TeamGoalSettingsCard() {
  const api = useParentApi();
  const saving = useParentSaving();
  const { data, setData } = useParentResource<TeamGoalPayload>('teamGoal');
  const [form, setForm] = useState<TeamGoalSettings | null>(null);
  // A refresh must not overwrite numbers the parent is typing.
  const dirty = useRef(false);

  useEffect(() => {
    if (data && !dirty.current) setForm(data.settings);
  }, [data]);

  const edit = (patch: Partial<TeamGoalSettings>) => {
    dirty.current = true;
    setForm((current) => (current ? { ...current, ...patch } : current));
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    return api.guarded(async () => {
      api.setError('');
      api.setNotice('');
      const res = await api.request('/api/parent/team-goal', jsonInit('POST', form));
      if (!res.ok) {
        api.setError(await failureMessage(res, 'Ühist eesmärki ei saanud salvestada.'));
        return;
      }
      const body = await res.json().catch(() => null) as TeamGoalPayload | null;
      dirty.current = false;
      if (body) { setData(body); setForm(body.settings); }
      api.setNotice('Ühine eesmärk salvestatud.');
    });
  };

  const week = data?.week;
  return (
    <ParentFold title='🤝 Ühine eesmärk' summary={week ? (week.enabled ? `Sel nädalal ${week.total}/${week.target} harjutust` : 'Välja lülitatud') : undefined}>
      <p className='pv-hint'>Nädala eesmärk, mille Kaspar ja Janne täidavad koos.</p>
      <ParentHelp>Nädal kestab esmaspäevast pühapäevani. Lapsed teevad kokku nii mitu harjutust, ja kumbki vähemalt miinimumi. Kui eesmärk täitub, saavad mõlemad tähed kohe. Harjutusi loetakse samamoodi nagu päeva karika puhul. Koolivaheaja nädalal võib auhind olla topelt.</ParentHelp>
      {form && (
        <form className='parent-form parent-task-form' onSubmit={save}>
          <fieldset className='parent-form-fieldset' disabled={saving}>
            <ParentSwitch label='Sisse lülitatud' checked={form.enabled} onChange={(enabled) => edit({ enabled })} />
            <label><span>Koos harjutusi nädalas</span><input type='number' min={2} max={500} value={form.target} onChange={(event) => edit({ target: Number(event.target.value) })} /></label>
            <label><span>Kumbki vähemalt</span><input type='number' min={0} max={250} value={form.minEach} onChange={(event) => edit({ minEach: Number(event.target.value) })} /></label>
            <label><span>Tähti kummalegi</span><input type='number' step='0.5' min={0} max={100} value={form.rewardStars} onChange={(event) => edit({ rewardStars: Number(event.target.value) })} /></label>
            <ParentSwitch label='Koolivaheajal topelt' checked={form.holidayDouble} onChange={(holidayDouble) => edit({ holidayDouble })} />
            <button type='submit'>Salvesta eesmärk</button>
          </fieldset>
        </form>
      )}
      {week && week.enabled && (
        <div className='monthly-standing'>
          <span>See nädal ({week.weekRange}){week.holiday ? ` · ${week.holiday.emoji} ${week.holiday.name}` : ''}:</span>
          <strong>Kaspar {week.counts.kaspar} + Janne {week.counts.janne} = {week.total} / {week.target}</strong>
          <span>{teamGoalStatus(week)}{week.reached ? '' : ` · auhind +${formatStars(week.rewardStars)} ⭐`}</span>
        </div>
      )}
    </ParentFold>
  );
}
