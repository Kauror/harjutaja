import { NextRequest, NextResponse } from 'next/server';
import { withParent } from '@/lib/server/http/parentGuard';
import { parseLearner } from '@/lib/server/http/responses';
import { getYearReview } from '@/lib/server/yearReview';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The parent's preview of a child's year, also while it is switched off.
export const GET = withParent(async (req: NextRequest) => {
  const learner = parseLearner(req.nextUrl.searchParams.get('learner'));
  if (!learner) return NextResponse.json({ message: 'Vale laps.' }, { status: 400 });
  return NextResponse.json(getYearReview(learner));
});
