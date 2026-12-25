'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { KAARDIMANG_PAGES, KAARDIMANG_PARENT_API, type ParentCompetitionResponse } from '@/lib/kaardimang/api';
import { PLAYER_NAMES } from '@/lib/kaardimang/competition';
import { PARENT_PROFILES, type ParentId } from '@/lib/profiles';

// Eneli and Henrik play the family map game from here, on the parent area's
// front page (Henrik, 31.10: the play links used to sit only inside Halda →
// Õppesisu → Kaardimäng, where nobody found them). While a competition runs
// the row names it and shows each parent's points and place.
// Plain fetch on purpose: kaardimangClient pulls in the map catalogue, which
// this page does not need.
// The same order as Punktid's row.
const PLAYERS: ParentId[] = ['henrik', 'eneli'];

export function KaardimangPlayCard() {
  const [active, setActive] = useState<ParentCompetitionResponse['active']>(null);

  useEffect(() => {
    let live = true;
    void fetch(KAARDIMANG_PARENT_API.competition, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() as Promise<ParentCompetitionResponse> : null))
      .then((data) => { if (live && data) setActive(data.active); }, () => undefined);
    return () => { live = false; };
  }, []);

  return (
    <section className='pv-game' aria-labelledby='pv-km-title'>
      <div className='pv-game-name'>
        <h2 id='pv-km-title'><span aria-hidden>🗺️</span>Kaardimäng</h2>
        {active ? <small>🏆 „{active.title}“ · {active.daysLeftEt}</small> : null}
      </div>
      <div className='pv-game-players'>
        {PLAYERS.map((player) => {
          const row = active?.standings.find((item) => item.player === player);
          const standing = row ? `${row.points} p · ${row.rank}. koht` : '';
          return (
            <Link key={player} className='pv-game-link' href={KAARDIMANG_PAGES.parent(player)} aria-label={`Mängi ${PARENT_PROFILES[player].essive}${standing ? `: ${standing}` : ''}`}>
              <strong>{PLAYER_NAMES[player]}</strong>
              {row ? <small>{row.points} p · {row.rank}.</small> : null}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
