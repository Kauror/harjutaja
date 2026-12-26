import { beforeEach, describe, expect, it, vi } from 'vitest';
import db from '@/lib/db';

const queuePush = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/push/send', async (original) => ({ ...(await original<typeof import('@/lib/server/push/send')>()), queuePush }));

const { countPendingPurchases, listPendingPurchases, resolvePurchase } = await import('@/lib/purchaseApproval');
const { createStoreItem, getChildStore, purchaseStoreItem } = await import('@/lib/store');
const { purchaseStreakFreeze } = await import('@/lib/streakFreeze');
const { getBalance, manualPointAdjustment } = await import('@/lib/tasks');
const { getWeeklyDigest } = await import('@/lib/weeklyDigest');
const { parentDecisionCount } = await import('@/lib/server/parentPending');

// KO 26.12: buying screen time tells the parents, and one of them accepts it.

const KEY = '018f47f6-9f2c-4b9a-8a2e-00000000d001';

beforeEach(() => {
  db.pragma('foreign_keys = OFF');
  db.exec('DELETE FROM store_purchases; DELETE FROM store_items; DELETE FROM streak_freezes; DELETE FROM point_ledger;');
  db.pragma('foreign_keys = ON');
  manualPointAdjustment('kaspar', 50, 'test');
  queuePush.mockClear();
});

function item(stockType: 'unlimited' | 'fixed_stock' | 'daily_stock' | 'one_time_global' = 'unlimited') {
  return Number(createStoreItem({
    title: '30 min ekraaniaega', price: 20, visibility: 'both', stockType,
    fixedStockRemaining: stockType === 'fixed_stock' ? 1 : null, dailyStockLimit: stockType === 'daily_stock' ? 1 : null
  }));
}
const canBuy = (id: number) => getChildStore('kaspar').items.find((row) => row.id === id)?.canBuy;

describe('a shop purchase waits for a parent', () => {
  it('tells the parents once, however often the request is retried', () => {
    const id = item();
    const { purchaseId } = purchaseStoreItem('kaspar', id, undefined, KEY);
    purchaseStoreItem('kaspar', id, undefined, KEY);
    expect(queuePush).toHaveBeenCalledTimes(1);
    expect(queuePush).toHaveBeenCalledWith('parent', {
      title: 'Kaspar ostis poest 🛒', body: '30 min ekraaniaega (20 ⭐) ootab sinu kinnitust.', url: `/vanem?otsus=p-${purchaseId}`, tag: `ask-p-${purchaseId}`
    });
    expect(listPendingPurchases()).toMatchObject([{ id: purchaseId, learner: 'kaspar', title: '30 min ekraaniaega', price: 20 }]);
    expect(parentDecisionCount()).toBe(1);
  });

  it('approving keeps the stars spent and can happen only once', () => {
    const { purchaseId } = purchaseStoreItem('kaspar', item());
    resolvePurchase(purchaseId, 'approve');
    expect(getBalance('kaspar')).toBe(30);
    expect(countPendingPurchases()).toBe(0);
    expect(() => resolvePurchase(purchaseId, 'reject')).toThrow('ei oota enam otsust');
    expect(getBalance('kaspar')).toBe(30);
  });

  it('refusing returns the stars once and does not count them as earned', () => {
    const before = getWeeklyDigest().learners.kaspar.starsEarned;
    const { purchaseId } = purchaseStoreItem('kaspar', item());
    resolvePurchase(purchaseId, 'reject');
    expect(() => resolvePurchase(purchaseId, 'reject')).toThrow();
    expect(getBalance('kaspar')).toBe(50);
    expect(getWeeklyDigest().learners.kaspar.starsEarned).toBe(before);
    expect(getChildStore('kaspar').purchases[0].approvalStatus).toBe('rejected');
  });

  it.each(['fixed_stock', 'daily_stock', 'one_time_global'] as const)('refusing puts a %s item back on sale', (stockType) => {
    const id = item(stockType);
    const { purchaseId } = purchaseStoreItem('kaspar', id);
    expect(canBuy(id)).toBe(false);
    resolvePurchase(purchaseId, 'reject');
    expect(canBuy(id)).toBe(true);
    expect(() => purchaseStoreItem('kaspar', id)).not.toThrow();
  });

  it('a streak freeze works at once and asks nobody', () => {
    purchaseStreakFreeze('kaspar');
    expect(countPendingPurchases()).toBe(0);
    expect(queuePush).not.toHaveBeenCalled();
  });
});
