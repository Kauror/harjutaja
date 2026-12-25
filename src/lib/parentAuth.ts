import { cookies } from 'next/headers';
import db from '@/lib/db';
import { hashSecret, isScryptHash, verifySecretHashAsync } from '@/lib/auth/password';
import { verifyDeviceBindingToken, DEVICE_BINDING_COOKIE } from '@/lib/auth/deviceBinding';
import { issueSession, verifySession, type SignedSession } from '@/lib/auth/session';
import { PARENT_CSRF_COOKIE, PARENT_SESSION_COOKIE, PARENT_SESSION_MAX_AGE_SECONDS, REMEMBERED_SESSION_MAX_AGE_SECONDS } from '@/lib/auth/constants';
import {
  PARENT_AUTH_VERSION_KEY,
  PARENT_HASH_KEY,
  PARENT_LEGACY_PASSWORD_KEY,
  parentAuthVersion,
  parentSessionMatchesCurrentVersion,
  replaceParentPasswordHash,
  revokeParentSession,
  storedParentPasswordHash
} from '@/lib/auth/parentState';

function setting(key: string) {
  return (db.prepare('SELECT value FROM parent_settings WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? null;
}
function setSetting(key: string, value: string) {
  db.prepare(`
    INSERT INTO parent_settings (key, value, updatedAt)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
  `).run(key, value, new Date().toISOString());
}

function authVersion() {
  return parentAuthVersion(db);
}

function migrateLegacyPassword() {
  const existingHash = storedParentPasswordHash(db);
  if (existingHash) {
    if (!isScryptHash(existingHash)) throw new Error('Stored parent password hash is malformed.');
    return existingHash;
  }

  const legacy = setting(PARENT_LEGACY_PASSWORD_KEY);
  if (!legacy) return null;
  const migrated = hashSecret(legacy);
  const transaction = db.transaction(() => {
    setSetting(PARENT_HASH_KEY, migrated);
    setSetting(PARENT_AUTH_VERSION_KEY, String(authVersion() + 1));
    db.prepare('DELETE FROM parent_settings WHERE key = ?').run(PARENT_LEGACY_PASSWORD_KEY);
  });
  transaction();
  return migrated;
}

function configuredPasswordHash() {
  const stored = migrateLegacyPassword();
  if (stored) return stored;
  const environment = process.env.PARENT_PASSWORD_HASH?.trim() || null;
  if (environment && !isScryptHash(environment)) throw new Error('PARENT_PASSWORD_HASH is not a supported scrypt hash.');
  return environment;
}

export function isParentPasswordConfigured() {
  return Boolean(configuredPasswordHash());
}

export async function verifyParentPassword(input: string) {
  const configured = configuredPasswordHash();
  return configured ? verifySecretHashAsync(input, configured) : false;
}

export async function updateParentPassword(currentPassword: string, nextPassword: string) {
  if (!await verifyParentPassword(currentPassword)) throw new Error('Praegune parool on vale.');
  const cleanNext = nextPassword.trim();
  if (cleanNext.length < 8) throw new Error('Uus parool peab olema vähemalt 8 märki.');
  const nextHash = hashSecret(cleanNext);
  replaceParentPasswordHash(db, nextHash);
}

export async function hasParentSession() {
  if (!isParentPasswordConfigured()) return false;
  const jar = await cookies();
  const payload = await verifySession(jar.get(PARENT_SESSION_COOKIE)?.value, 'parent');
  if (parentSessionMatchesCurrentVersion(db, payload)) return true;
  // The middleware cannot read the database, so it only checks the cookie's
  // signature: a cookie from before a password change (or a revoked one) still
  // turns on peek mode there. Delete such a cookie here, so peek mode ends on
  // the next load instead of lasting until the cookie expires.
  if (payload) expireParentCookies(jar);
  return false;
}

type CookieJar = Awaited<ReturnType<typeof cookies>>;

function expireParentCookies(jar: CookieJar) {
  try {
    for (const name of [PARENT_SESSION_COOKIE, PARENT_CSRF_COOKIE]) {
      jar.set(name, '', {
        httpOnly: name === PARENT_SESSION_COOKIE,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 0
      });
    }
  } catch {
    // A server component may not set cookies; the next API call (every parent
    // page makes one) clears them instead.
  }
}

// A phone bound to one child is that child's: a remembered parent there would
// open the parent area to the child, and peek mode would stop their practice.
export async function mayRememberParent() {
  const bound = await verifyDeviceBindingToken((await cookies()).get(DEVICE_BINDING_COOKIE)?.value);
  return bound?.binding !== 'kaspar' && bound?.binding !== 'janne';
}

function isRemembered(payload: SignedSession | null) {
  return payload !== null && payload.expiresAt - payload.issuedAt > PARENT_SESSION_MAX_AGE_SECONDS;
}

export async function hasRememberedParentSession() {
  return isRemembered(await verifySession((await cookies()).get(PARENT_SESSION_COOKIE)?.value, 'parent'));
}

// Binding a device to a child ends a remembered parent sign-in on it: the
// parent keeps an ordinary 12-hour session to finish what they are doing.
export async function shortenRememberedParentSession(token: string | undefined) {
  const payload = await verifySession(token, 'parent');
  if (!payload || !isRemembered(payload) || !parentSessionMatchesCurrentVersion(db, payload)) return;
  revokeParentSession(db, payload);
  await setParentSession();
}

export async function setParentSession(remember = false) {
  const jar = await cookies();
  const maxAge = remember ? REMEMBERED_SESSION_MAX_AGE_SECONDS : PARENT_SESSION_MAX_AGE_SECONDS;
  const session = await issueSession('parent', { maxAgeSeconds: maxAge, authVersion: authVersion() });
  const secure = process.env.NODE_ENV === 'production';
  jar.set(PARENT_SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'strict',
    secure,
    path: '/',
    maxAge
  });
  jar.set(PARENT_CSRF_COOKIE, session.payload.csrf, {
    httpOnly: false,
    sameSite: 'strict',
    secure,
    path: '/',
    maxAge
  });
}

export async function clearParentSession() {
  const jar = await cookies();
  // Logout must end the session, not only delete this browser's copy: a
  // copied cookie would otherwise stay valid until it expires.
  const payload = await verifySession(jar.get(PARENT_SESSION_COOKIE)?.value, 'parent');
  if (payload) revokeParentSession(db, payload);
  for (const name of [PARENT_SESSION_COOKIE, PARENT_CSRF_COOKIE]) {
    jar.set(name, '', {
      httpOnly: name === PARENT_SESSION_COOKIE,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0
    });
  }
}
