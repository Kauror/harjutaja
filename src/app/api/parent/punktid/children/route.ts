import { punktidChildrenOpenHandlers } from '@/lib/server/punktid/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The parent's switch: show Punktid to Kaspar and Janne, or hide it.
export const POST = punktidChildrenOpenHandlers.POST;
