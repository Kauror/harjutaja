'use client';

import { useEffect, useState } from 'react';
import type { KmFactLevelName, KmParentOverview, KmParentSettings } from '@/lib/korrutusmang/types';
import { factKey } from '@/lib/korrutusmang/facts';
import { ParentFold } from '@/app/components/parent/ParentParts';
import KmFactGrid from './KmFactGrid';
import KmParentStats from './KmParentStats';
import { parentKorrutusmangClient } from './korrutusmangClient';

const FIELDS: Array<{ key: keyof KmParentSettings; label: string; step: number; hint: string }> = [
  { key: 'bossPrizeStars', label: 'Valvuri esimene võit (⭐)', step: 0.5, hint: '0 = ei anna tähti.' },
  { key: 'weeklyPrizeStars', label: 'Nädala võitja (⭐)', step: 0.5, hint: 'Võitja peab mängima vähemalt 3 päeval.' },
  { key: 'familyGoalCrowns', label: 'Pere eesmärk (krooni nädalas)', step: 1, hint: 'Mõlema lapse uued kroonid kokku. Sama taseme kordamine uusi kroone ei anna.' },
  { key: 'familyGoalStars', label: 'Pere eesmärgi auhind (⭐ kummalegi)', step: 0.5, hint: '0 = ei anna tähti.' },
  { key: 'kasparSpeedSeconds', label: 'Kaspari kiire vastuse piir (sekundites)', step: 1, hint: 'Ainult Kasparile. Tehe loetakse selgeks alles siis, kui Kaspar on sellele vähemalt korra nii kiiresti vastanud. 0 = kiirust ei arvestata.' }
];

// The parent's Korrutusmäng section. Showing or hiding the game for a child
// is done in Harjutused like every other exercise; here are each child's
// statistics and table of facts, the prizes and Kaspar's speed rule. There is
// no daily time limit.
export default function KorrutusmangParentPanel() {
  const [data, setData] = useState<KmParentOverview | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);

  const load = (next: KmParentOverview) => {
    setData(next);
    setDraft(Object.fromEntries(FIELDS.map((field) => [field.key, String(next.settings[field.key])])));
  };

  useEffect(() => {
    void parentKorrutusmangClient.overview().then((result) => {
      if (result.ok) load(result.data);
      else setMessage(result.message);
    });
  }, []);

  const change = async (body: Record<string, unknown>, done: string) => {
    const result = await parentKorrutusmangClient.change(body);
    if (result.ok) {
      load(result.data);
      setMessage(done);
    } else setMessage(result.message);
  };

  const saveSettings = (event: React.FormEvent) => {
    event.preventDefault();
    void change({ action: 'settings', ...Object.fromEntries(FIELDS.map((field) => [field.key, Number(draft[field.key])])) }, 'Seaded salvestatud.');
  };

  if (!data) return <p>{message ?? 'Laadin...'}</p>;

  const selected = data.children.find((child) => child.learner === shown) ?? data.children[0];
  const facts: Record<string, KmFactLevelName> = selected ? Object.fromEntries(selected.facts.map((fact) => [factKey(fact), fact.level])) : {};

  return (
    <div className='kmg-parent'>
      <p className='pv-hint'>Korrutusmängu ja Janne Arvutusmängu saab lapsele näidata või peita allpool harjutuste nimekirjas. Voorude eest saab tähti tavareeglite järgi.</p>
      {message ? <p role='status'>{message}</p> : null}
      <div className='pv-chips' role='group' aria-label='Kelle mängu näidata'>
        {data.children.map((child) => (
          <button key={child.learner} type='button' className='pv-chip' aria-pressed={child.learner === selected?.learner} onClick={() => setShown(child.learner)}>
            {child.name}
          </button>
        ))}
      </div>
      {selected ? (
        <section key={selected.learner} className='kmg-parent-child'>
          <h3>{selected.name}</h3>
          <p>
            {selected.rank.level}. {selected.rank.title} · 👑 {selected.crowns} · {selected.levelsDone} {selected.levelsDone === 1 ? 'tase' : 'taset'} läbitud · {selected.learnt} {selected.learnt === 1 ? 'tehe' : 'tehet'} selge
          </p>
          <KmParentStats name={selected.name} stats={selected.stats} />
          <ParentFold title='Tehete tabel' summary='Mis on selge ja mis vajab kordamist'>
            <div className='kmg-parent-grid'>
              <KmFactGrid facts={facts} caption={`${selected.name}: tehted`} />
            </div>
          </ParentFold>
          {selected.arvutus ? (
            <>
              <h3>Arvutusmäng</h3>
              <p>
                {selected.arvutus.rounds
                  ? `${selected.arvutus.levelsDone}/${selected.arvutus.levelsTotal} taset läbitud · 👑 ${selected.arvutus.crowns}/${selected.arvutus.crownsPossible} · praegu: ${selected.arvutus.current.worldEmoji} ${selected.arvutus.current.worldName}${selected.arvutus.current.levelTitle ? `, „${selected.arvutus.current.levelTitle}“` : ''}`
                  : `${selected.name} ei ole Arvutusmängu veel mänginud.`}
              </p>
              <p className='pv-hint'>Liitmine ja lahutamine 20 piires. Aja, voorude ja tähtede arvud ülal loevad mõlemat mängu koos.</p>
              <div className='kmg-parent-grid'>
                <KmFactGrid facts={facts} caption={`${selected.name}: liitmine ja lahutamine`} game='arvutus' />
              </div>
            </>
          ) : null}
        </section>
      ) : null}
      <ParentFold title='Auhinnad ja eesmärgid' summary='Tähed valvuri, nädala ja pere eesmärgi eest'>
        <form className='parent-form parent-task-form' onSubmit={saveSettings}>
          {FIELDS.map((field) => (
            <label key={field.key}>
              <span>{field.label}</span>
              <input type='number' inputMode='decimal' min={0} step={field.step} value={draft[field.key] ?? ''} onChange={(event) => setDraft((value) => ({ ...value, [field.key]: event.target.value }))} />
              <small>{field.hint}</small>
            </label>
          ))}
          <div className='parent-action-row'><button type='submit'>Salvesta seaded</button></div>
        </form>
      </ParentFold>
    </div>
  );
}
