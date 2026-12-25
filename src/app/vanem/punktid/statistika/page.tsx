import { Suspense } from 'react';
import PunktidStats from '@/app/components/punktid/PunktidStats';
import PreviewGate from '@/app/components/textbook/PreviewGate';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Punktid statistics in the parent area (?seat= is where the back button returns).
export default async function PunktidStatsPage() {
  return <PreviewGate><Suspense><PunktidStats /></Suspense></PreviewGate>;
}
