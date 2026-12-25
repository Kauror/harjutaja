import { punktidHandlers } from '@/lib/server/punktid/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Punktid: the shape of the seat's mark, a circle or an X.
export const POST = punktidHandlers.mark.POST;
