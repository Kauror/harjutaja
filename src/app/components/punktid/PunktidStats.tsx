'use client';

import Link from 'next/link';
import type { CSSProperties } from 'react';
import PunktidLineIcon from '@/app/components/punktid/PunktidLineIcon';
import { dayLabel, resultLabel } from '@/app/components/punktid/punktidText';
import { usePunktidDashboard } from '@/app/components/punktid/usePunktidDashboard';
import { PUNKTID_NAMES, PUNKTID_PAGES, type PunktidPlayer } from '@/lib/punktid/api';

// Punktid statistics, a page of their own (KO 25.12): wins, who has beaten
// whom, the totals and the finished games. The whole family's, whoever looks.
export default function PunktidStats() {
  const { seat, data, error } = usePunktidDashboard();
  const fill = (player: PunktidPlayer) => (data ? `pk-fill-${data.colors[player]}` : '');
  const most = Math.max(1, ...(data?.scoreboard.players ?? []).map(({ line }) => line.wins));

  return (
    <main className='pk-page pk-list'>
      <div className='pk-shell'>
        <header className='pk-list-head'>
          <Link className='pk-list-icon' href={PUNKTID_PAGES.dashboard(seat ?? undefined)} aria-label='Tagasi Punktide lehele'><PunktidLineIcon name='back' /></Link>
          <h1>Statistika</h1>
        </header>

        {error && <p className='pk-error' role='alert'>{error}</p>}
        {!data && !error && <p className='pk-muted pk-wait'>Laadin…</p>}

        {data && (
          <>
            <section aria-labelledby='pk-wins-title'>
              <h2 id='pk-wins-title' className='pk-label'>Võite</h2>
              <ul className='pk-wins'>
                {data.scoreboard.players.map(({ player, line }) => (
                  <li key={player}>
                    <span>{PUNKTID_NAMES[player]}</span>
                    <span className='pk-bar-track' aria-hidden='true'><i className={fill(player)} style={{ '--share': `${(line.wins / most) * 100}%` } as CSSProperties} /></span>
                    <b>{line.wins}</b>
                  </li>
                ))}
              </ul>
            </section>

            {data.scoreboard.pairs.length > 0 && (
              <section aria-labelledby='pk-pairs-title'>
                <h2 id='pk-pairs-title' className='pk-label'>Omavahel</h2>
                <ul className='pk-duels'>
                  {data.scoreboard.pairs.map(({ pair, lines }) => (
                    <li key={pair.join(':')}>
                      <span className='pk-duel-names'><span>{PUNKTID_NAMES[pair[0]]} <b>{lines[0].wins}</b></span><span><b>{lines[1].wins}</b> {PUNKTID_NAMES[pair[1]]}</span></span>
                      <span className='pk-duel-bar' aria-hidden='true'>
                        {([0, 1] as const).map((side) => <i key={side} className={fill(pair[side])} style={{ '--wins': lines[side].wins } as CSSProperties} />)}
                      </span>
                      <span className='pk-muted'>püütud {lines[0].captured} : {lines[1].captured}{lines[0].draws > 0 ? `, viike ${lines[0].draws}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section aria-labelledby='pk-total-title'>
              <h2 id='pk-total-title' className='pk-label'>Kokku</h2>
              <table className='pk-table' aria-labelledby='pk-total-title'>
                <thead>
                  <tr><th scope='col'><span className='pk-sr'>Mängija</span></th><th scope='col'>Mänge</th><th scope='col'>Kaotusi</th><th scope='col'>Viike</th><th scope='col'>Püütud</th></tr>
                </thead>
                <tbody>
                  {data.scoreboard.players.map(({ player, line }) => (
                    <tr key={player}><th scope='row'>{PUNKTID_NAMES[player]}</th><td>{line.played}</td><td>{line.losses}</td><td>{line.draws}</td><td>{line.captured}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section aria-labelledby='pk-done-title'>
              <h2 id='pk-done-title' className='pk-label'>Lõpetatud mängud</h2>
              {data.finished.length === 0 ? <p className='pk-muted'>Veel pole ühtki mängu lõpetatud.</p> : (
                <ul className='pk-rows'>
                  {data.finished.map((game) => (
                    <li key={game.id}>
                      <Link className='pk-row' href={PUNKTID_PAGES.game(game.id, data.seat)}>
                        <span className='pk-row-who'><b>{PUNKTID_NAMES[game.players[0]]} – {PUNKTID_NAMES[game.players[1]]}</b><small>{resultLabel(game)}, {dayLabel(game.finishedAt)}</small></span>
                        <PunktidLineIcon name='next' />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
