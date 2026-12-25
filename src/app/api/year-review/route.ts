import { NextRequest, NextResponse } from 'next/server';
import { parseLearner } from '@/lib/server/http/responses';
import { yearReviewNotice } from '@/lib/server/yearReview';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Whether the child's page shows the "Minu aasta" card. Cheap: no numbers.
export function GET(req: NextRequest) {
  const learner = parseLearner(req.nextUrl.searchParams.get('learner'));
  if (!learner) return NextResponse.json({ message: 'Vale laps.' }, { status: 400 });
  return NextResponse.json(yearReviewNotice(learner));
}
