import { kaardimangHandlers } from '@/lib/server/kaardimang/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Kaspar's map game (child route).
export const POST = kaardimangHandlers('child').start.POST;
