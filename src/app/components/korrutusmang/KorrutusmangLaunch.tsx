import Link from 'next/link';
import type { ReactNode } from 'react';
import type { KmGame } from '@/lib/korrutusmang/types';

// The game's own door on the child's page (Henrik 5.12: "a cool button,
// animated"): a strip of the dusk forest with twinkling stars, a floating
// crown and a gold shimmer that sweeps across. Motion stops under
// prefers-reduced-motion; there is no sound.
// Arvutusmäng (Janne's adding and subtracting map) uses the same door at
// dawn, with a strawberry for the crown.
const DOOR = {
  korrutus: { title: 'Korrutusmäng', emoji: '👑', trees: '🌲🌲🌳🌲🌲🌲🌳🌲' },
  arvutus: { title: 'Arvutusmäng', emoji: '🍓', trees: '🌳🌲🌳🌳🌲🌳🌲🌳' }
} as const;

export default function KorrutusmangLaunch({ href, doneToday, offlineNote, game = 'korrutus' }: { href: string; doneToday: number; offlineNote: ReactNode; game?: KmGame }) {
  const door = DOOR[game];
  return (
    <Link className='kmg-launch' data-game={game} href={href} aria-label={`${door.title}${doneToday ? `, täna mängitud ${doneToday} ${doneToday === 1 ? 'kord' : 'korda'}` : ''}`}>
      <span className='kmg-launch-sky' aria-hidden='true'>
        {Array.from({ length: 7 }, (_, index) => <span key={index} className={`kmg-launch-star kmg-launch-star-${index + 1}`} />)}
        <span className='kmg-launch-moon' />
        <span className='kmg-launch-ridge' />
        <span className='kmg-launch-trees'>{door.trees}</span>
        <span className='kmg-launch-shine' />
      </span>
      <span className='kmg-launch-crown' aria-hidden='true'>{door.emoji}</span>
      <span className='kmg-launch-copy' aria-hidden='true'>
        <strong className='kmg-launch-title'>{door.title}</strong>
      </span>
      <span className='kmg-launch-go' aria-hidden='true'>▶</span>
      {doneToday ? <span className='kmg-launch-done' aria-hidden='true'>✓{doneToday > 1 ? ` ${doneToday}×` : ''}</span> : null}
      {offlineNote}
    </Link>
  );
}
