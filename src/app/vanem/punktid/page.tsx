import { Suspense } from 'react';
import PunktidDashboard from '@/app/components/punktid/PunktidDashboard';
import PreviewGate from '@/app/components/textbook/PreviewGate';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Punktid (Dots) in the parent area, which can sit in any of the four seats
// (?seat=). The children play on /kaspar/punktid and /janne/punktid once a
// parent has opened Punktid to them.
export default async function PunktidPage() {
  return <PreviewGate><Suspense><PunktidDashboard /></Suspense></PreviewGate>;
}
