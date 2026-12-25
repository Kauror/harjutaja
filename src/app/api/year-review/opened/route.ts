import { NextRequest, NextResponse } from 'next/server';
import { assertDeviceMayActAs } from '@/lib/server/deviceAccess';
import { readJsonObjectRequest } from '@/lib/server/http/jsonRequest';
import { parseLearner, publicErrorResponse } from '@/lib/server/http/responses';
import { markYearReviewOpened } from '@/lib/server/yearReview';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The child opened the review: starts the week its card stays on their page.
// Idempotent. A peeking parent is refused by the middleware (isChildWritePath).
export async function POST(req: NextRequest) {
  try {
    const body = await readJsonObjectRequest(req);
    if (body instanceof NextResponse) return body;
    const learner = parseLearner(body.learner);
    if (!learner) return NextResponse.json({ message: 'Vale laps.' }, { status: 400 });
    const deviceDenied = await assertDeviceMayActAs(req, learner);
    if (deviceDenied) return deviceDenied;
    return NextResponse.json(markYearReviewOpened(learner));
  } catch (error) {
    return publicErrorResponse(error, 'Seda ei saanud salvestada.', 400);
  }
}
