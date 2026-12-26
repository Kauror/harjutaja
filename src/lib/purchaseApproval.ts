import db from '@/lib/db';
import { nowIso, type Learner } from '@/lib/tasks';

// A shop purchase (screen time, ice cream) takes the child's stars at once and
// then waits for a parent (KO 26.12): "Kinnita" closes it, "Lükka tagasi"
// gives the stars and the item's stock back. Stickers and streak freezes are
// delivered by the app itself, so they never wait.

export type PendingPurchase = { id: number; learner: Learner; title: string; price: number; purchasedAt: string };

export function listPendingPurchases(): PendingPurchase[] {
  return db.prepare(`
    SELECT id, learner, titleSnapshot AS title, priceSnapshot AS price, purchasedAt
    FROM store_purchases WHERE approvalStatus = 'pending' ORDER BY purchasedAt, id
  `).all() as PendingPurchase[];
}

export function countPendingPurchases(): number {
  return (db.prepare("SELECT COUNT(*) AS count FROM store_purchases WHERE approvalStatus = 'pending'").get() as { count: number }).count;
}

// Either parent decides, once: the second answer is refused, so the stars
// cannot come back twice.
export function resolvePurchase(purchaseId: number, action: 'approve' | 'reject') {
  db.transaction(() => {
    const now = nowIso();
    const updated = db.prepare("UPDATE store_purchases SET approvalStatus = ?, approvalResolvedAt = ? WHERE id = ? AND approvalStatus = 'pending'")
      .run(action === 'approve' ? 'approved' : 'rejected', now, purchaseId);
    if (updated.changes !== 1) throw new Error('See ost ei oota enam otsust.');
    if (action === 'approve') return;

    const purchase = db.prepare('SELECT learner, storeItemId, titleSnapshot, priceSnapshot, stockTypeSnapshot FROM store_purchases WHERE id = ?').get(purchaseId) as {
      learner: Learner; storeItemId: number | null; titleSnapshot: string; priceSnapshot: number; stockTypeSnapshot: string;
    };
    db.prepare(`
      INSERT INTO point_ledger (learner, amount, source, sourceId, description, createdAt)
      VALUES (?, ?, 'store_refund', ?, ?, ?)
    `).run(purchase.learner, purchase.priceSnapshot, purchaseId, `Ost tagasi: ${purchase.titleSnapshot}`, now);
    // Daily and one-time items count their purchases, and skip refused ones.
    if (purchase.stockTypeSnapshot === 'fixed_stock') {
      db.prepare("UPDATE store_items SET fixedStockRemaining = fixedStockRemaining + 1, updatedAt = ? WHERE id = ? AND stockType = 'fixed_stock'").run(now, purchase.storeItemId);
    }
  })();
}
