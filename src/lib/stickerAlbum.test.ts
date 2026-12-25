import { existsSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import db from '@/lib/db';
import { getStickerAlbum, giftSticker, isStickerAlbumEnabled, purchaseSticker, setStickerAlbumEnabled, stickerAlbumSwitches } from '@/lib/stickerAlbum';
import { ALL_STICKERS, STICKER_GIFT_PRICE_STARS, STICKER_PAGES, STICKER_PRICE_STARS, pageById, pickSticker } from '@/lib/stickers';
import { getChildStore, getParentStoreDashboard } from '@/lib/store';
import { getBalance, manualPointAdjustment } from '@/lib/tasks';

beforeEach(() => {
  db.pragma('foreign_keys = OFF');
  db.exec("DELETE FROM child_stickers; DELETE FROM store_purchases; DELETE FROM point_ledger; DELETE FROM parent_settings WHERE key LIKE 'sticker_album_enabled:%';");
  db.pragma('foreign_keys = ON');
});

const key = (n: number) => `018f47f6-9f2c-4b9a-8a2e-0000000a${String(n).padStart(4, '0')}`;

describe('sticker catalogue', () => {
  it('has unique ids and exactly one golden sticker per ordinary page', () => {
    expect(new Set(ALL_STICKERS.map((sticker) => sticker.id)).size).toBe(ALL_STICKERS.length);
    expect(STICKER_PAGES.find((page) => page.family)?.stickers.map((sticker) => sticker.name)).toEqual(['Sipsu', 'Linnu', 'Sipsu näugub', 'Rõõmus Linnu']);
    for (const page of STICKER_PAGES.filter((entry) => !entry.family)) {
      expect(page.stickers.filter((sticker) => sticker.golden), page.id).toHaveLength(1);
      expect(page.stickers.length, page.id).toBe(8);
    }
  });

  it('has a file in public/ for every sticker picture', () => {
    for (const sticker of ALL_STICKERS.filter((entry) => entry.image)) {
      expect(sticker.image, sticker.id).toMatch(/^\/stickers\/[a-z0-9-]+\.svg$/);
      expect(existsSync(path.join(process.cwd(), 'public', sticker.image!)), sticker.id).toBe(true);
    }
  });

  it('picks the golden sticker less often than an ordinary one', () => {
    const page = pageById('mets')!;
    const counts = new Map<string, number>();
    for (let i = 0; i < 1000; i++) {
      const picked = pickSticker(page.stickers, i / 1000)!;
      counts.set(picked.id, (counts.get(picked.id) ?? 0) + 1);
    }
    const golden = page.stickers.find((sticker) => sticker.golden)!;
    const ordinary = page.stickers.find((sticker) => !sticker.golden)!;
    expect(counts.get(golden.id)).toBeLessThan(counts.get(ordinary.id)!);
    expect(counts.get(golden.id)).toBeGreaterThan(0);
    expect(pickSticker([], 0.5)).toBeNull();
  });
});

describe('buying stickers', () => {
  it('spends the price, never repeats a sticker, and reports a full page', () => {
    manualPointAdjustment('janne', STICKER_PRICE_STARS * 8, 'test');
    const seen = new Set<string>();
    let last = null;
    for (let i = 0; i < 8; i++) {
      last = purchaseSticker('janne', 'mets', key(i), () => 0);
      expect(seen.has(last.sticker.id)).toBe(false);
      seen.add(last.sticker.id);
    }
    expect(last?.pageComplete).toBe(true);
    expect(getBalance('janne')).toBe(0);
    expect(getStickerAlbum('janne').owned).toHaveLength(8);
    expect(getStickerAlbum('kaspar').owned).toHaveLength(0);
    manualPointAdjustment('janne', STICKER_PRICE_STARS, 'test');
    expect(() => purchaseSticker('janne', 'mets', key(99))).toThrow('täis');
    expect(getBalance('janne')).toBe(STICKER_PRICE_STARS);
  });

  it('refuses without enough stars or for an unknown page', () => {
    manualPointAdjustment('kaspar', STICKER_PRICE_STARS - 1, 'test');
    expect(() => purchaseSticker('kaspar', 'mets')).toThrow('Tähti');
    expect(() => purchaseSticker('kaspar', 'nope')).toThrow();
    expect(getStickerAlbum('kaspar').owned).toHaveLength(0);
  });

  it('a retry with the same purchase id pays once and returns the same sticker', () => {
    manualPointAdjustment('kaspar', 10, 'test');
    const first = purchaseSticker('kaspar', 'kosmos', key(1));
    const retry = purchaseSticker('kaspar', 'kosmos', key(1));
    expect(retry.sticker.id).toBe(first.sticker.id);
    expect(getBalance('kaspar')).toBe(10 - STICKER_PRICE_STARS);
    expect(getStickerAlbum('kaspar').owned).toHaveLength(1);
    expect(() => purchaseSticker('kaspar', 'meri', key(1))).toThrow();
    expect(() => purchaseSticker('janne', 'kosmos', key(1))).toThrow();
  });

  it('shows up as the latest purchase in the shop', () => {
    manualPointAdjustment('kaspar', 10, 'test');
    const bought = purchaseSticker('kaspar', 'riigid', key(2));
    expect(getChildStore('kaspar').purchases[0]).toMatchObject({ titleSnapshot: `Kleeps: ${bought.sticker.emoji} ${bought.sticker.name}`, priceSnapshot: STICKER_PRICE_STARS });
  });
});

describe('parent switch (code review 5.12)', () => {
  it('is on for both children until the parent turns it off', () => {
    expect(stickerAlbumSwitches()).toEqual({ kaspar: true, janne: true });
    expect(getStickerAlbum('kaspar').enabled).toBe(true);
    expect(getChildStore('kaspar').albumEnabled).toBe(true);
    expect(getParentStoreDashboard().stickerAlbum).toEqual({ kaspar: true, janne: true });
  });

  it('turns one child off: no purchase, owned stickers kept, the other child unaffected', () => {
    manualPointAdjustment('kaspar', 20, 'test');
    manualPointAdjustment('janne', 20, 'test');
    purchaseSticker('kaspar', 'mets', key(901));
    setStickerAlbumEnabled('kaspar', false);
    expect(isStickerAlbumEnabled('kaspar')).toBe(false);
    expect(getChildStore('kaspar').albumEnabled).toBe(false);
    expect(getStickerAlbum('kaspar')).toMatchObject({ enabled: false, owned: [expect.objectContaining({ stickerId: expect.any(String) })] });
    const balance = getBalance('kaspar');
    expect(() => purchaseSticker('kaspar', 'mets', key(902))).toThrow('Kleepsualbum on praegu suletud.');
    expect(getBalance('kaspar')).toBe(balance);
    // A retry of the purchase made while the album was on still answers.
    expect(purchaseSticker('kaspar', 'mets', key(901)).pageId).toBe('mets');
    expect(getBalance('kaspar')).toBe(balance);
    expect(purchaseSticker('janne', 'mets', key(903)).pageId).toBe('mets');
    setStickerAlbumEnabled('kaspar', true);
    expect(purchaseSticker('kaspar', 'mets', key(904)).pageId).toBe('mets');
  });
});

describe('gifting a sticker (KO 14.12)', () => {
  it('moves the sticker to the other child and costs the giver 1 star', () => {
    expect(STICKER_GIFT_PRICE_STARS).toBe(1);
    manualPointAdjustment('janne', STICKER_PRICE_STARS + 1, 'test');
    const bought = purchaseSticker('janne', 'mets', key(1001));
    expect(getStickerAlbum('kaspar').sibling.owned).toEqual([bought.sticker.id]);
    const gift = giftSticker('janne', bought.sticker.id, key(1002));
    expect(gift).toMatchObject({ to: 'kaspar', balanceAfter: 0 });
    expect(getBalance('janne')).toBe(0);
    expect(getBalance('kaspar')).toBe(0);
    expect(getStickerAlbum('janne').owned).toEqual([]);
    expect(getStickerAlbum('kaspar').owned).toEqual([expect.objectContaining({ stickerId: bought.sticker.id, giftedBy: 'janne' })]);
    expect(getChildStore('janne').purchases[0]).toMatchObject({ titleSnapshot: `Kingitud kleeps Kasparile: ${bought.sticker.emoji} ${bought.sticker.name}`, priceSnapshot: 1 });
    const ledger = db.prepare("SELECT amount, source FROM point_ledger WHERE learner = 'janne' ORDER BY id DESC LIMIT 1").get();
    expect(ledger).toEqual({ amount: -1, source: 'sticker_gift' });
    // A bought sticker is not marked as a gift.
    manualPointAdjustment('kaspar', STICKER_PRICE_STARS, 'test');
    purchaseSticker('kaspar', 'meri', key(1003));
    expect(getStickerAlbum('kaspar').owned.filter((row) => row.giftedBy)).toHaveLength(1);
  });

  it('a retry with the same id gives once', () => {
    manualPointAdjustment('kaspar', STICKER_PRICE_STARS + 5, 'test');
    const bought = purchaseSticker('kaspar', 'kosmos', key(1011));
    giftSticker('kaspar', bought.sticker.id, key(1012));
    expect(giftSticker('kaspar', bought.sticker.id, key(1012)).to).toBe('janne');
    expect(getBalance('kaspar')).toBe(4);
    expect(getStickerAlbum('janne').owned).toHaveLength(1);
    expect(() => giftSticker('kaspar', 'pere-sipsu', key(1012))).toThrow('korrata');
  });

  it('refuses a sticker the giver lacks, one the receiver has, no stars, or a closed album', () => {
    manualPointAdjustment('kaspar', STICKER_PRICE_STARS * 2 + 1, 'test');
    manualPointAdjustment('janne', 20, 'test');
    expect(() => giftSticker('kaspar', 'pere-sipsu')).toThrow('Sul ei ole');
    expect(() => giftSticker('kaspar', 'no-such')).toThrow('Sul ei ole');
    const page = pageById('pere')!;
    for (let i = 0; i < page.stickers.length; i++) purchaseSticker('janne', 'pere', key(1020 + i));
    const mine = purchaseSticker('kaspar', 'pere', key(1030));
    expect(() => giftSticker('kaspar', mine.sticker.id)).toThrow('Jannel on see kleeps juba olemas.');
    const other = purchaseSticker('kaspar', 'mets', key(1031));
    expect(getBalance('kaspar')).toBe(1);
    setStickerAlbumEnabled('janne', false);
    expect(() => giftSticker('kaspar', other.sticker.id)).toThrow('Jannel on album praegu suletud.');
    setStickerAlbumEnabled('janne', true);
    setStickerAlbumEnabled('kaspar', false);
    expect(() => giftSticker('kaspar', other.sticker.id)).toThrow('Kleepsualbum on praegu suletud.');
    setStickerAlbumEnabled('kaspar', true);
    db.prepare("INSERT INTO point_ledger (learner, amount, source, description, createdAt) VALUES ('kaspar', -1, 'manual_adjustment', 'test', ?)").run(new Date().toISOString());
    expect(() => giftSticker('kaspar', other.sticker.id)).toThrow('Tähti');
    expect(getStickerAlbum('kaspar').owned).toHaveLength(2);
  });
});
