// The plain line icons of the Punktid lists.
const PATHS = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  stats: 'M5 20v-9M12 20V4M19 20v-6'
};

export default function PunktidLineIcon({ name }: { name: keyof typeof PATHS }) {
  return <svg className='pk-line-icon' viewBox='0 0 24 24' aria-hidden='true'><path d={PATHS[name]} /></svg>;
}
