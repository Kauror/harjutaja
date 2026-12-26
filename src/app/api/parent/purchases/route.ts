import { NextRequest, NextResponse } from 'next/server';
import { listPendingPurchases, resolvePurchase } from '@/lib/purchaseApproval';
import { readJsonObjectRequest } from '@/lib/server/http/jsonRequest';
import { withParent } from '@/lib/server/http/parentGuard';
import { publicErrorResponse } from '@/lib/server/http/responses';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Shop purchases waiting for the parent, and the parent's answer.
export const GET = withParent(async () => NextResponse.json({ pending: listPendingPurchases() }));

export const POST = withParent(async (req: NextRequest) => {
  try {
    const body = await readJsonObjectRequest(req);
    if (body instanceof NextResponse) return body;
    const purchaseId = Number(body.purchaseId);
    if (!Number.isInteger(purchaseId) || (body.action !== 'approve' && body.action !== 'reject')) return NextResponse.json({ message: 'Vale ost.' }, { status: 400 });
    resolvePurchase(purchaseId, body.action);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return publicErrorResponse(error, 'Toimingut ei saanud teha.', 409);
  }
});
