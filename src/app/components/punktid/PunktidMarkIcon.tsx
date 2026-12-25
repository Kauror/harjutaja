import type { PunktidColor, PunktidMark } from '@/lib/punktid/api';

// A player's mark in their colour, as a small icon.
export default function PunktidMarkIcon({ mark, color }: { mark: PunktidMark; color: PunktidColor }) {
  return (
    <svg className={`pk-mark-icon pk-s0-${color} pk-score-0`} viewBox='0 0 16 16' aria-hidden='true'>
      {mark === 'cross' ? <path d='M3.5 3.5l9 9M12.5 3.5l-9 9' /> : <circle cx='8' cy='8' r='5' />}
    </svg>
  );
}
