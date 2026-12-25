import { NextRequest, NextResponse } from 'next/server';
import { readJsonObjectRequest } from '@/lib/server/http/jsonRequest';
import { withParent } from '@/lib/server/http/parentGuard';
import { parseLearner, publicErrorResponse } from '@/lib/server/http/responses';
import { setYearReviewOn, yearReviewSwitches } from '@/lib/server/yearReview';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Vanem → Täna: shows "Minu aasta" to one child, or hides it.
export const GET = withParent(async () => NextResponse.json(yearReviewSwitches()));

export const POST = withParent(async (req: NextRequest) => {
  try {
    const body = await readJsonObjectRequest(req);
    if (body instanceof NextResponse) return body;
    const learner = parseLearner(body.learner);
    if (!learner || typeof body.on !== 'boolean') return NextResponse.json({ message: 'Vale muudatus.' }, { status: 400 });
    setYearReviewOn(learner, body.on);
    return NextResponse.json(yearReviewSwitches());
  } catch (error) {
    return publicErrorResponse(error, 'Aasta kokkuvõtet ei saanud muuta.', 400);
  }
});
