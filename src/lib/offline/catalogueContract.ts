// On a device that has just signed in, an exercise opened by its address can
// ask for the catalogue before the first sync has stored it. While the device
// is online, sync and ask again for a while instead of telling the child to
// connect to the internet.

const GIVE_UP_MS = 12_000;
const ASK_AGAIN_MS = 500;

type Deps<Contract> = {
  read: () => Promise<Contract | null>;
  sync: () => Promise<unknown>;
  online: () => boolean;
  cancelled: () => boolean;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
};

export async function readCatalogueWhenReady<Contract>({ read, sync, online, cancelled, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), now = Date.now }: Deps<Contract>): Promise<Contract | null> {
  const started = now();
  let contract = await read();
  while (!contract && online() && !cancelled() && now() - started < GIVE_UP_MS) {
    // Returns at once when the app's own start-up sync is already running.
    await sync().catch(() => undefined);
    contract = await read();
    if (!contract) await wait(ASK_AGAIN_MS);
  }
  return contract;
}
