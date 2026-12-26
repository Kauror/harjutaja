import { beforeEach, describe, expect, it, vi } from 'vitest';
import db from '@/lib/db';
import { registerDevice } from '@/lib/server/deviceRegistry';
import { addSubscription, deviceIdsWithNotifications, parseSubscription, removeDeviceSubscriptions, subscriptionsFor } from '@/lib/server/push/store';
import { learnerActiveOn } from '@/lib/server/push/activity';
import { PRACTICE_REMINDER_COUNT, parseReminderTime, practiceReminder, reminderDue } from '@/lib/practiceReminder';
import { noticeForChoreApproval } from '@/lib/server/push/parentNotices';

const sendPush = vi.hoisted(() => vi.fn(async () => ({ sent: 1, failed: 0, removed: 0 })));
vi.mock('@/lib/server/push/send', async (original) => ({ ...(await original<typeof import('@/lib/server/push/send')>()), sendPush }));

const { runPracticeReminders, tallinnMinutes } = await import('@/lib/server/push/practiceReminderLoop');

const sub = (n: number) => ({ endpoint: `https://push.example.test/${n}`, keys: { p256dh: `key${n}`, auth: `auth${n}` } });

function clear() {
  db.prepare("DELETE FROM parent_settings WHERE key IN ('device_registry', 'push_subscriptions', 'practice_reminder_last')").run();
}

beforeEach(() => {
  clear();
  sendPush.mockClear();
});

describe('practice reminder messages', () => {
  it('has ten messages, names the child and cycles a different one each day', () => {
    expect(PRACTICE_REMINDER_COUNT).toBe(10);
    const days = Array.from({ length: 10 }, (_, i) => `2026-12-${String(10 + i).padStart(2, '0')}`);
    const kaspar = days.map((d) => practiceReminder('kaspar', d));
    expect(new Set(kaspar.map((m) => m.index)).size).toBe(10);
    expect(kaspar.every((m) => `${m.title} ${m.body}`.includes('Kaspar'))).toBe(true);
    expect(practiceReminder('janne', '2026-12-17').body + practiceReminder('janne', '2026-12-17').title).toContain('Janne');
    // The two children never get the same message on the same day.
    for (const d of days) expect(practiceReminder('kaspar', d).index).not.toBe(practiceReminder('janne', d).index);
    expect(practiceReminder('janne', '2026-12-17').url).toBe('/janne');
  });

  it('speaks in a holiday voice during a school break, the two children apart', () => {
    const days = Array.from({ length: 5 }, (_, i) => `2026-12-${String(21 + i).padStart(2, '0')}`);
    for (const d of days) {
      const kaspar = practiceReminder('kaspar', d);
      const janne = practiceReminder('janne', d);
      expect(kaspar.holiday).toBe(true);
      expect(`${kaspar.title} ${kaspar.body}`).toContain('Kaspar');
      expect(`${janne.title} ${janne.body}`).toContain('Janne');
      expect(kaspar.index).not.toBe(janne.index);
    }
    expect(new Set(days.map((d) => practiceReminder('kaspar', d).index)).size).toBe(5);
    expect(practiceReminder('kaspar', '2027-01-04').holiday).toBe(false);
  });

  it('reads the reminder time and its window', () => {
    expect(parseReminderTime(undefined)).toBe(17 * 60);
    expect(parseReminderTime('16:30')).toBe(16 * 60 + 30);
    expect(parseReminderTime('off')).toBeNull();
    expect(parseReminderTime('nonsense')).toBe(17 * 60);
    expect(reminderDue(17 * 60 - 1, 17 * 60)).toBe(false);
    expect(reminderDue(17 * 60, 17 * 60)).toBe(true);
    expect(reminderDue(20 * 60, 17 * 60)).toBe(false);
  });

  it('reads Tallinn wall-clock time across winter and summer', () => {
    expect(tallinnMinutes(new Date('2026-12-17T15:00:00Z'))).toBe(17 * 60);
    expect(tallinnMinutes(new Date('2026-06-17T14:00:00Z'))).toBe(17 * 60);
  });
});

describe('who a notification reaches', () => {
  it('sends a child reminder only to that child’s own phones and parent notices only to parent devices', () => {
    const kaspar = registerDevice({ id: null, binding: 'kaspar', device: 'iPhone', app: 'app' });
    const janne = registerDevice({ id: null, binding: 'janne', device: 'Android telefon', app: 'app' });
    const parent = registerDevice({ id: null, binding: 'both', device: 'iPhone', app: 'app' });
    addSubscription({ ...sub(1), deviceId: kaspar });
    addSubscription({ ...sub(2), deviceId: janne });
    addSubscription({ ...sub(3), deviceId: parent });
    expect(subscriptionsFor('kaspar').map((s) => s.deviceId)).toEqual([kaspar]);
    expect(subscriptionsFor('janne').map((s) => s.deviceId)).toEqual([janne]);
    expect(subscriptionsFor('parent').map((s) => s.deviceId)).toEqual([parent]);
    expect(deviceIdsWithNotifications().sort()).toEqual([kaspar, janne, parent].sort());

    // Re-binding Kaspar's phone to Janne moves the reminder with it.
    registerDevice({ id: kaspar, binding: 'janne', device: 'iPhone', app: 'app' });
    expect(subscriptionsFor('kaspar')).toEqual([]);
    expect(subscriptionsFor('janne')).toHaveLength(2);

    removeDeviceSubscriptions(janne);
    expect(subscriptionsFor('janne').map((s) => s.deviceId)).toEqual([kaspar]);
  });

  it('accepts only https push endpoints with keys', () => {
    const google = { ...sub(1), endpoint: 'https://fcm.googleapis.com/fcm/send/abc' };
    expect(parseSubscription(google)).toEqual(google);
    expect(parseSubscription({ ...sub(1), endpoint: 'http://fcm.googleapis.com/fcm/send/abc' })).toBeNull();
    expect(parseSubscription({ endpoint: 'https://x.test/1', keys: {} })).toBeNull();
    expect(parseSubscription(null)).toBeNull();
  });

  it('accepts only the browsers\' own push services as endpoints', () => {
    const at = (endpoint: string) => parseSubscription({ ...sub(1), endpoint })?.endpoint ?? null;
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QGx',
      'https://wns2-par02p.notify.windows.com/w/?token=abc'
    ]) expect(at(ok)).toBe(ok);
    for (const bad of [
      'https://push.example.test/1',
      'https://fcm.googleapis.com.evil.test/x',
      'https://evilfcm.googleapis.com.test/x',
      'https://notfcm.googleapis.co/x',
      'https://192.168.1.10/x',
      'https://localhost/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x'
    ]) expect(at(bad), bad).toBeNull();
  });

  it('words the parent notice with the child and the chore', () => {
    expect(noticeForChoreApproval('janne', 12, 'Tolmuimeja')).toEqual({
      title: 'Janne ootab kinnitust ✅', body: 'Janne märkis tehtuks: Tolmuimeja', url: '/vanem?otsus=a-12', tag: 'ask-a-12'
    });
    // Two requests in a row must not replace each other on the phone.
    expect(noticeForChoreApproval('janne', 13, 'Koer').tag).not.toBe(noticeForChoreApproval('janne', 12, 'Koer').tag);
  });
});

describe('the 17:00 run', () => {
  const at17 = new Date('2026-12-17T15:05:00Z');

  it('does nothing before the reminder time', async () => {
    expect(await runPracticeReminders(new Date('2026-12-17T14:00:00Z'), 17 * 60)).toEqual([]);
    expect(sendPush).not.toHaveBeenCalled();
  });

  it('reminds a child with no activity today, skips one who practised, and runs once a day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at17);
    try {
      const today = '2026-12-17';
      expect(learnerActiveOn('janne', today)).toBe(false);
      db.prepare(`
        INSERT INTO korrutusmang_rounds (clientRoundId, learner, levelId, seed, generatorVersion, startedAt, completedAt, playDate, total, firstTryCorrect, wrong, finished, crowns, answersJson)
        VALUES ('r1', 'janne', 'w1-l1', 1, 'v1', ?, ?, ?, 10, 10, 0, 1, 3, '[]')
      `).run(at17.toISOString(), at17.toISOString(), today);
      expect(learnerActiveOn('janne', today)).toBe(true);
      expect(learnerActiveOn('kaspar', today)).toBe(false);

      const outcomes = await runPracticeReminders(at17, 17 * 60);
      expect(outcomes).toEqual([
        { learner: 'kaspar', action: 'sent', sent: 1 },
        { learner: 'janne', action: 'active' }
      ]);
      expect(sendPush).toHaveBeenCalledTimes(1);
      expect(sendPush).toHaveBeenCalledWith('kaspar', expect.objectContaining({ url: '/kaspar' }));

      sendPush.mockClear();
      const again = await runPracticeReminders(new Date(at17.getTime() + 10 * 60_000), 17 * 60);
      expect(again.every((o) => o.action === 'already')).toBe(true);
      expect(sendPush).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('tries again after a push failure, a few times', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at17);
    try {
      sendPush.mockResolvedValueOnce({ sent: 0, failed: 1, removed: 0 });
      const first = await runPracticeReminders(at17, 17 * 60);
      expect(first[0]).toEqual({ learner: 'kaspar', action: 'failed' });
      const second = await runPracticeReminders(new Date(at17.getTime() + 5 * 60_000), 17 * 60);
      expect(second[0]).toEqual({ learner: 'kaspar', action: 'sent', sent: 1 });
      expect(second[1]).toEqual({ learner: 'janne', action: 'already' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the holiday lines in season and leaves out the team goal when it is off', () => {
    const july = Array.from({ length: 10 }, (_, i) => `2027-07-${String(10 + i)}`);
    const text = (options?: { teamGoal: boolean }) => july.map((d) => practiceReminder('kaspar', d, options)).map((m) => `${m.title} ${m.body}`).join(' ');
    expect(practiceReminder('kaspar', july[0]).holiday).toBe(true);
    expect(text()).not.toContain('❄️');
    expect(text()).toContain('ühine eesmärk');
    expect(text({ teamGoal: false })).not.toContain('ühine eesmärk');
  });
});
