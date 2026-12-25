import { beforeEach, describe, expect, it, vi } from 'vitest';
import db from '@/lib/db';
import { registerDevice } from '@/lib/server/deviceRegistry';
import { addSubscription, listSubscriptions } from '@/lib/server/push/store';

const sendNotification = vi.hoisted(() => vi.fn());
vi.mock('web-push', async (original) => ({ ...(await original<typeof import('web-push')>()), sendNotification }));

const { sendPush, vapidKeys } = await import('@/lib/server/push/send');

beforeEach(() => {
  db.prepare("DELETE FROM parent_settings WHERE key IN ('device_registry', 'push_subscriptions')").run();
  sendNotification.mockReset();
});

describe('sendPush', () => {
  it('makes one VAPID key pair and keeps it', () => {
    const first = vapidKeys();
    expect(first.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect(vapidKeys()).toEqual(first);
  });

  it('sends the message to the audience and forgets phones that unsubscribed', async () => {
    const kaspar = registerDevice({ id: null, binding: 'kaspar', device: 'iPhone', app: 'app' });
    addSubscription({ endpoint: 'https://push.example.test/a', keys: { p256dh: 'a', auth: 'a' }, deviceId: kaspar });
    addSubscription({ endpoint: 'https://push.example.test/b', keys: { p256dh: 'b', auth: 'b' }, deviceId: kaspar });
    sendNotification.mockImplementation(async (target: { endpoint: string }) => {
      if (target.endpoint.endsWith('/b')) throw Object.assign(new Error('Gone'), { statusCode: 410 });
      return { statusCode: 201 };
    });

    const result = await sendPush('kaspar', { title: 'T', body: 'B', url: '/kaspar' });
    expect(result).toEqual({ sent: 1, failed: 0, removed: 1 });
    expect(JSON.parse(sendNotification.mock.calls[0][1] as string)).toEqual({ title: 'T', body: 'B', url: '/kaspar' });
    expect(listSubscriptions().map((s) => s.endpoint)).toEqual(['https://push.example.test/a']);
    expect(await sendPush('janne', { title: 'T', body: 'B', url: '/janne' })).toEqual({ sent: 0, failed: 0, removed: 0 });
  });
});
