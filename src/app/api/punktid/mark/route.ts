import { childPunktidHandlers } from '@/lib/server/punktid/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// A child picks the shape of their mark, a circle or an X.
export const POST = childPunktidHandlers.mark.POST;
