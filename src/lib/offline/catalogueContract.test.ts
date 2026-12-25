import { describe, expect, it, vi } from 'vitest';
import { readCatalogueWhenReady } from '@/lib/offline/catalogueContract';

function setup({ readyAfter = Infinity, online = true }: { readyAfter?: number; online?: boolean }) {
  let clock = 0;
  const sync = vi.fn(async () => undefined);
  const deps = {
    read: async () => (clock >= readyAfter ? { version: 1 } : null),
    sync,
    online: () => online,
    cancelled: () => false,
    wait: async (ms: number) => { clock += ms; },
    now: () => clock
  };
  return { deps, sync, elapsed: () => clock };
}

describe('the catalogue of a device that has just signed in', () => {
  it('is used at once when it is there, without a sync', async () => {
    const { deps, sync } = setup({ readyAfter: 0 });
    expect(await readCatalogueWhenReady(deps)).toEqual({ version: 1 });
    expect(sync).not.toHaveBeenCalled();
  });

  it('is waited for while online', async () => {
    const { deps, sync } = setup({ readyAfter: 1500 });
    sync.mockRejectedValueOnce(new Error('busy'));
    expect(await readCatalogueWhenReady(deps)).toEqual({ version: 1 });
  });

  it('is not waited for without internet, nor for ever', async () => {
    const offline = setup({ online: false });
    expect(await readCatalogueWhenReady(offline.deps)).toBeNull();
    expect(offline.sync).not.toHaveBeenCalled();
    const never = setup({});
    expect(await readCatalogueWhenReady(never.deps)).toBeNull();
    expect(never.elapsed()).toBeLessThan(15_000);
  });

  it('stops when the page is left', async () => {
    const { deps, sync } = setup({});
    expect(await readCatalogueWhenReady({ ...deps, cancelled: () => true })).toBeNull();
    expect(sync).not.toHaveBeenCalled();
  });
});
