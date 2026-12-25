import { notFound } from 'next/navigation';
import PreviewGate from '@/app/components/textbook/PreviewGate';
import YearReviewStory from '@/app/components/yearReview/YearReviewStory';
import '@/app/components/yearReview/yearReview.css';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The parent looking at a child's "Minu aasta" before switching it on. It does
// not start the child's week.
export default async function ParentYearReviewPreviewPage({ params }: { params: Promise<{ child: string }> }) {
  const { child } = await params;
  if (child !== 'kaspar' && child !== 'janne') notFound();
  return <PreviewGate><YearReviewStory learner={child} preview /></PreviewGate>;
}
