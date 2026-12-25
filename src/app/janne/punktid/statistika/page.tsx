import { Suspense } from 'react';
import PunktidStats from '@/app/components/punktid/PunktidStats';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Punktid statistics on the child's own page: who has won, against whom, and
// the finished games.
export default function ChildPunktidStatsPage() {
  return <Suspense><PunktidStats /></Suspense>;
}
