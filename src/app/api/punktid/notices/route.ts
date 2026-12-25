import { childPunktidHandlers } from '@/lib/server/punktid/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// A player switches their own Punktid notifications on or off.
export const POST = childPunktidHandlers.notices.POST;
