import { notFound } from 'next/navigation';
import KaardimangApp from '@/app/components/kaardimang/KaardimangApp';
import PreviewGate from '@/app/components/textbook/PreviewGate';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Eneli or Henrik playing the family competition, from the parent area (parent session).
export default async function ParentKaardimangPage({ params }: { params: Promise<{ player: string }> }) {
  const { player } = await params;
  if (player !== 'eneli' && player !== 'henrik') notFound();
  return <PreviewGate><KaardimangApp scope='parent' player={player} backHref='/vanem/halda?tab=oppimine' backLabel='Vanema ala' /></PreviewGate>;
}
