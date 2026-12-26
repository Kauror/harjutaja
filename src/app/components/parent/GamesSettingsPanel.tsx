'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useOffline } from '@/app/components/offline/OfflineProvider';
import { punktidClient } from '@/app/components/punktid/punktidClient';
import { LOGIC_SUBJECT, logicExerciseId } from '@/lib/logic/puzzles';
import type { LearningExerciseStatus } from '@/lib/shared/types';
import { exercisesFrom, libraryStatusNotice } from './library';
import { failureMessage, jsonInit } from './parentApi';
import type { LearningExercise, Learner } from './types';
import { ParentSwitch } from './ParentParts';
import { useParentApi, useParentResource } from './useParentApi';

// Halda → Õppimine → "Punktid ja Nuputamine" (KO 19.12, moved here 26.12): the games are not exercises, so what
// the children see of them is switched here. Punktid has one switch for both
// children. Nuputamine has one per child: on keeps it on the child's exercise
// page every day (permanent), off hides it; it does not appear in the
// exercise library.

export function isGameExercise(exercise: Pick<LearningExercise, 'subject'>) {
  return exercise.subject === LOGIC_SUBJECT;
}

export function GamesSettingsPanel({ onSummary }: { onSummary: (summary: string) => void }) {
  const api = useParentApi();
  const { online } = useOffline();
  const [punktidOpen, setPunktidOpen] = useState<boolean | null>(null);
  const [saving, setSaving] = useState('');
  const { data, setData } = useParentResource<LearningExercise[]>('library', exercisesFrom);

  useEffect(() => {
    void punktidClient.parentWaiting().then((result) => {
      if (result.ok) setPunktidOpen(result.data.childrenOpen);
    });
  }, []);

  const logicStatus = (learner: Learner): LearningExerciseStatus | null => {
    const exercise = data?.find((item) => item.id === logicExerciseId(learner));
    return exercise ? exercise.childStatus[learner] ?? 'hidden' : null;
  };
  useEffect(() => {
    if (punktidOpen === null || !data) return;
    const shownTo = (['kaspar', 'janne'] as const).filter((learner) => {
      const status = data.find((item) => item.id === logicExerciseId(learner))?.childStatus[learner] ?? 'hidden';
      return status !== 'hidden';
    });
    const nuputamine = shownTo.length === 2 ? 'mõlemal' : shownTo.length === 1 ? (shownTo[0] === 'kaspar' ? 'Kasparil' : 'Jannel') : 'peidus';
    onSummary(`Punktid ${punktidOpen ? 'lastele lahti' : 'ainult vanematele'} · Nuputamine ${nuputamine}`);
  }, [punktidOpen, data, onSummary]);

  const togglePunktid = async (open: boolean) => {
    api.setError('');
    setSaving('punktid');
    const result = await punktidClient.setChildrenOpen(open);
    setSaving('');
    if (result.ok) {
      setPunktidOpen(result.data.childrenOpen);
      api.setNotice(result.data.childrenOpen ? 'Punktid on lastele lahti.' : 'Punktid on lastele peidetud.');
    } else api.setError(result.error.message);
  };

  const toggleLogic = async (learner: Learner, on: boolean) => {
    api.setError('');
    api.setNotice('');
    setSaving(learner);
    const status: LearningExerciseStatus = on ? 'permanent' : 'hidden';
    const res = await api.request('/api/parent/learning-exercises', jsonInit('PATCH', { exerciseId: logicExerciseId(learner), learner, status }));
    setSaving('');
    if (!res.ok) {
      api.setError(await failureMessage(res, 'Nuputamist ei saanud muuta.'));
      return;
    }
    const exercises = exercisesFrom(await res.json().catch(() => ({})));
    if (exercises) setData(exercises);
    else api.bus.after('library');
    api.setNotice(libraryStatusNotice(status));
  };

  return (
    <section className='parent-card pv-games'>
      <div className='pv-games-block'>
        <h3>Punktid</h3>
        <ParentSwitch label='Näita lastele' note={punktidOpen ? 'Kaspar ja Janne näevad avalehe nurgas Punktide nuppu ja saavad mängida.' : 'Lapsed Punkte ei näe. Vanemad saavad mängida Täna vaatest.'} checked={punktidOpen === true} disabled={punktidOpen === null || saving !== '' || !online} onChange={(open) => void togglePunktid(open)} />
      </div>

      <div className='pv-games-block'>
        <h3>Nuputamine</h3>
        {(['kaspar', 'janne'] as const).map((learner) => {
          const status = logicStatus(learner);
          return (
            <ParentSwitch
              key={learner}
              label={`Näita ${learner === 'kaspar' ? 'Kasparile' : 'Jannele'}`}
              note={learner === 'kaspar' ? '4. klassi tase: sudoku, siili teekond ja mõistatused.' : '1. klassi tase: mustrid, siili teekond, kaalud, arvumüür ja mõistatused.'}
              checked={status !== null && status !== 'hidden'}
              disabled={status === null || saving !== '' || !online}
              onChange={(on) => void toggleLogic(learner, on)}
            />
          );
        })}
        <p className='pv-hint'>Proovi ülesandeid enne ise. Midagi ei salvestata ja tähti ei anta.</p>
        <div className='pv-btns'>
          <Link className='pv-btn' data-k='no' href='/vanem/nuputamine/kaspar'>Proovi Kaspari omi</Link>
          <Link className='pv-btn' data-k='no' href='/vanem/nuputamine/janne'>Proovi Janne omi</Link>
        </div>
      </div>
    </section>
  );
}
