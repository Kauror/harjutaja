'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import PunktidIcon from '@/app/components/punktid/PunktidIcon';
import { punktidClient } from '@/app/components/punktid/punktidClient';
import { PUNKTID_NAMES, PUNKTID_PAGES, type PunktidPlayer } from '@/lib/punktid/api';

const PARENTS: PunktidPlayer[] = ['henrik', 'eneli'];

// Punktid on the parent's Täna view (KO 19.12): one button for Henrik and one
// for Eneli, each opening the game menu already in that parent's seat. The
// red number is how many games wait for that parent's move. One row
// with small buttons, the same as Kaardimäng's row (KO 25.12). Whether the
// children see Punktid is switched under Halda → Õppimine → Punktid ja Nuputamine.
export default function PunktidParentCard() {
  const [counts, setCounts] = useState<Partial<Record<PunktidPlayer, number>>>({});

  const load = useCallback(async () => {
    const result = await punktidClient.parentWaiting();
    if (!result.ok) return;
    setCounts(result.data.counts);
  }, []);

  useEffect(() => {
    void load();
    const onFront = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onFront);
    window.addEventListener('focus', onFront);
    return () => {
      document.removeEventListener('visibilitychange', onFront);
      window.removeEventListener('focus', onFront);
    };
  }, [load]);

  return (
    <section className='pv-game' aria-labelledby='pv-pk-title'>
      <div className='pv-game-name'><h2 id='pv-pk-title'><PunktidIcon size={20} />Punktid</h2></div>
      <div className='pv-game-players'>
        {PARENTS.map((parent) => {
          const waiting = counts[parent] ?? 0;
          return (
            <Link
              key={parent}
              className='pv-game-link'
              href={PUNKTID_PAGES.dashboard(parent, 'parent')}
              aria-label={`${PUNKTID_NAMES[parent]}${waiting > 0 ? `: ${waiting === 1 ? 'üks mäng ootab' : `${waiting} mängu ootavad`} käiku` : ''}`}
            >
              <strong>{PUNKTID_NAMES[parent]}</strong>
              {waiting > 0 && <span className='pk-badge' aria-hidden='true'>{waiting > 9 ? '9+' : waiting}</span>}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
