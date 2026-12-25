import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import db from '@/lib/db';
import { hashSecret } from '@/lib/auth/password';
import { PARENT_CSRF_COOKIE, PARENT_SESSION_COOKIE } from '@/lib/auth/constants';
import { DEVICE_BINDING_COOKIE, signDeviceBinding, type DeviceBinding } from '@/lib/auth/deviceBinding';

// "Jäta mind meelde" in the parent area: opt-in, never on a child's own phone.

type Cookie = { value: string; maxAge?: number };
const jar = vi.hoisted(() => ({ values: new Map<string, { value: string; maxAge?: number }>() }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => jar.values.get(name),
    set: (name: string, value: string, options: { maxAge?: number }) => { jar.values.set(name, { value, maxAge: options.maxAge }); }
  })
}));

const { POST: login } = await import('@/app/api/parent/login/route');
const { POST: changePassword } = await import('@/app/api/parent/password/route');
const { POST: bind } = await import('@/app/api/parent/device-binding/route');
const { POST: switchDevice } = await import('@/app/api/device/switch/route');
const { hasParentSession } = await import('@/lib/parentAuth');

const HOUR = 60 * 60;
const REMEMBERED = 180 * 24 * HOUR;

let passwordHash = '';
beforeAll(() => { passwordHash = hashSecret('right-password'); });
beforeEach(() => {
  process.env.APP_SESSION_SECRET_CURRENT = 'parent-remember-test-secret-0123456789';
  process.env.PARENT_PASSWORD_HASH = passwordHash;
  db.exec('DELETE FROM parent_settings; DELETE FROM parent_session_revocations; DELETE FROM auth_login_limits;');
  jar.values.clear();
});

const post = (body: unknown) => new NextRequest('https://example.test/api', {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie: [...jar.values].map(([name, { value }]) => `${name}=${value}`).join('; ') },
  body: JSON.stringify(body)
});
const session = () => jar.values.get(PARENT_SESSION_COOKIE) as Cookie;
const bound = async (binding: DeviceBinding) => { jar.values.set(DEVICE_BINDING_COOKIE, { value: await signDeviceBinding(binding) }); };

describe('remembering the parent', { timeout: 60_000 }, () => {
  it('lasts 12 hours unless asked for', async () => {
    await login(post({ password: 'right-password' }));
    expect(session().maxAge).toBe(12 * HOUR);
  });

  it('lasts half a year when asked for, on an unbound or a parent device', async () => {
    await login(post({ password: 'right-password', remember: true }));
    expect(session().maxAge).toBe(REMEMBERED);
    expect(jar.values.get(PARENT_CSRF_COOKIE)?.maxAge).toBe(REMEMBERED);
    await bound('both');
    await login(post({ password: 'right-password', remember: true }));
    expect(session().maxAge).toBe(REMEMBERED);
  });

  it.each(['kaspar', 'janne'] as const)('is refused on the phone of %s, whatever the page sends', async (child) => {
    await bound(child);
    await login(post({ password: 'right-password', remember: true }));
    expect(session().maxAge).toBe(12 * HOUR);
  });

  it.each([
    ['the parent area', () => bind(post({ binding: 'kaspar' }))],
    ['the stop page', () => switchDevice(post({ binding: 'kaspar', password: 'right-password' }))]
  ])('ends when %s hands the device to a child, and the old token stops working', async (_where, handOver) => {
    await login(post({ password: 'right-password', remember: true }));
    const remembered = session();
    expect((await handOver()).status).toBe(200);
    expect(session().maxAge).toBe(12 * HOUR);
    expect(await hasParentSession()).toBe(true);
    jar.values.set(PARENT_SESSION_COOKIE, remembered);
    expect(await hasParentSession()).toBe(false);
  });

  it('survives a password change on this device, and only a remembered one is long', async () => {
    await login(post({ password: 'right-password', remember: true }));
    const before = session().value;
    expect((await changePassword(post({ currentPassword: 'right-password', nextPassword: 'another-password' }))).status).toBe(200);
    expect(session().value).not.toBe(before);
    expect(session().maxAge).toBe(REMEMBERED);
    await login(post({ password: 'another-password' }));
    await changePassword(post({ currentPassword: 'another-password', nextPassword: 'third-password' }));
    expect(session().maxAge).toBe(12 * HOUR);
  });
});
