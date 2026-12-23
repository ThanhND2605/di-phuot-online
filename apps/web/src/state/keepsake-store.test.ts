import { afterEach, expect, it, vi } from 'vitest';
import { keepsakes } from '@phuot/content';
const owned = vi.hoisted(() => ({ ids: [] as string[], fail: false }));
const worn = vi.hoisted(() => ({ ids: [] as string[], fail: false, readFail: false }));
vi.mock('../lib/keepsake-storage', () => ({
  loadKeepsakes: () =>
    owned.fail ? { ok: false, reason: 'unavailable' } : { ok: true, value: owned.ids },
}));
vi.mock('../lib/keepsake-worn-storage', () => ({
  loadWornKeepsakes: () =>
    worn.readFail ? { ok: false, reason: 'unavailable' } : { ok: true, value: worn.ids },
  saveWornKeepsakes: (ids: readonly string[]) => {
    if (worn.fail) return { ok: false, reason: 'write-failed' };
    worn.ids = [...ids];
    return { ok: true, value: [...ids] };
  },
}));
function id(kind: string) {
  const item = keepsakes.find((k) => k.kind === kind);
  if (item === undefined) throw new Error('Missing content kind ' + kind);
  return item.id;
}
async function setup(ids: string[] = [], wearing: string[] = []) {
  vi.resetModules();
  owned.ids = ids;
  worn.ids = wearing;
  return (await import('./keepsake-store')).useKeepsakeStore;
}
afterEach(() => {
  owned.ids = [];
  owned.fail = false;
  worn.ids = [];
  worn.fail = false;
  worn.readFail = false;
});
it('initialization reconciles ownership', async () => {
  const a = id('bike-sticker'),
    b = id('wrist');
  const store = await setup([a], [a, b]);
  expect(store.getState().owned).toEqual([a]);
  expect(store.getState().worn).toEqual([a]);
});
it('unowned wear does not change selection', async () => {
  const store = await setup();
  store.getState().wear(id('bike-sticker'));
  expect(store.getState().worn).toEqual([]);
  expect(worn.ids).toEqual([]);
});
it('earned rereads ownership, auto wears and persists', async () => {
  const store = await setup();
  const a = id('bike-sticker');
  owned.ids = [a];
  store.getState().earned(Object.freeze([a]));
  expect(store.getState().owned).toEqual([a]);
  expect(store.getState().worn).toEqual([a]);
  expect(worn.ids).toEqual([a]);
});
it('earned ignores ids absent from owned', async () => {
  const store = await setup();
  store.getState().earned([id('bike-sticker')]);
  expect(store.getState().worn).toEqual([]);
});
it('take off persists across reload and refresh', async () => {
  const a = id('bike-sticker');
  const store = await setup([a], [a]);
  store.getState().takeOff(a);
  expect(worn.ids).toEqual([]);
  store.getState().refresh();
  expect(store.getState().worn).toEqual([]);
  const reload = await setup([a], worn.ids);
  expect(reload.getState().worn).toEqual([]);
});
it('failed write retains selection in memory', async () => {
  const a = id('bike-sticker');
  const store = await setup([a]);
  worn.fail = true;
  store.getState().wear(a);
  expect(store.getState().worn).toEqual([a]);
});
it('refresh tolerates failed reads', async () => {
  const store = await setup();
  worn.readFail = true;
  store.getState().refresh();
  expect(store.getState().worn).toEqual([]);
});

it('failed owned reads become empty on refresh', async () => {
  const a = id('bike-sticker');
  const store = await setup([a], [a]);
  owned.fail = true;
  store.getState().refresh();
  expect(store.getState().owned).toEqual([]);
  expect(store.getState().worn).toEqual([]);
});
it('room-client reads current worn selection and forwards store changes', async () => {
  const a = id('bike-sticker');
  const store = await setup([a]);
  vi.stubGlobal('window', { location: { search: '?net=local' } });
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('sessionStorage', { getItem: () => null });
  const rooms = await import('../net/room-store');
  const factory = vi.spyOn(rooms, 'createRoomStore');
  try {
    const client = await import('../net/room-client');
    const roomStore = client.getRoomStore();
    if (roomStore === undefined) throw new Error('Missing room store');
    const call = factory.mock.lastCall;
    if (call === undefined) throw new Error('Missing room factory call');
    const getKeepsakes = call[3]?.getKeepsakes;
    if (getKeepsakes === undefined) throw new Error('Missing getKeepsakes bridge');
    expect(getKeepsakes()).toEqual([]);
    const publish = vi.fn<(ids: readonly string[]) => Promise<void>>().mockResolvedValue(undefined);
    roomStore.setState({ setKeepsakes: publish });
    store.setState({ worn: [a] });
    expect(getKeepsakes()).toEqual([a]);
    expect(publish).toHaveBeenCalledWith([a]);
  } finally {
    factory.mockRestore();
    vi.unstubAllGlobals();
  }
});
