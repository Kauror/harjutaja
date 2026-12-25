import { NextRequest, NextResponse } from 'next/server';
import { parseLearner } from '@/lib/server/http/responses';
import { getYearReview, yearReviewNotice } from '@/lib/server/yearReview';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The child's own year, only while the parent has it switched on.
export function GET(req: NextRequest) {
  const learner = parseLearner(req.nextUrl.searchParams.get('learner'));
  if (!learner) return NextResponse.json({ message: 'Vale laps.' }, { status: 400 });
  if (!yearReviewNotice(learner).open) return NextResponse.json({ message: 'Aasta kokkuvõte on praegu suletud.' }, { status: 404 });
  return NextResponse.json(getYearReview(learner));
}
