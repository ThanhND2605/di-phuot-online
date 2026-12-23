import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterLook, PresenceMember, Room } from '@phuot/shared';
import { RoomTransportError, type RoomChannel, type RoomTransport } from './room-transport';
import { createRoomStore } from './room-store';

const hostId = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const room: Room = { code: 'ABC234', hostId, difficultyId: 'real', seed: 777, status: 'lobby' };
const look: CharacterLook = {
  gender: 'female',
  hairId: 'twin-buns',
  helmetId: 'half',
  shirtColor: 'pink',
  pantsColor: 'sky',
  helmetColor: 'lemon',
};
const changed: CharacterLook = { ...look, shirtColor: 'mint', hairId: 'long' };
const me: PresenceMember = { userId: hostId, nickname: 'Minh', joinedAt: 1000 };

class FakeTransport implements RoomTransport {
  readonly channel = {
    leave: vi.fn<RoomChannel['leave']>().mockResolvedValue(undefined),
    sendStart: vi.fn<RoomChannel['sendStart']>().mockResolvedValue(undefined),
    updateMe: vi.fn<(me: PresenceMember) => Promise<void>>().mockResolvedValue(undefined),
  } satisfies RoomChannel;
  readonly signIn = vi.fn<RoomTransport['signIn']>().mockResolvedValue(hostId);
  readonly createRoom = vi.fn<RoomTransport['createRoom']>().mockResolvedValue(room);
  readonly getRoom = vi.fn<RoomTransport['getRoom']>().mockResolvedValue(room);
  readonly startRoom = vi
    .fn<RoomTransport['startRoom']>()
    .mockResolvedValue({ ...room, status: 'riding' });
  readonly joinChannel = vi
    .fn<RoomTransport['joinChannel']>()
    .mockImplementation(async () => this.channel);
}
function setup(getKeepsakes?: () => readonly string[]) {
  const transport = new FakeTransport();
  const store = createRoomStore(transport, () => 1000, undefined, {
    getLook: () => look,
    getKeepsakes,
  });
  return { transport, store };
}
function setLook(store: ReturnType<typeof createRoomStore>, value: CharacterLook) {
  const action = store.getState().setLook;
  if (action === undefined) throw new Error('Store must expose setLook');
  return action(value);
}
// Same deferred helper as room-store.rejoin.test.ts, to control network completion.
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

function setKeepsakes(store: ReturnType<typeof createRoomStore>, ids: readonly string[]) {
  const action = store.getState().setKeepsakes;
  if (action === undefined) throw new Error('Store must expose setKeepsakes');
  return action(ids);
}
describe('keepsake Presence acceptance', () => {
  it.each(['create', 'join'] as const)('%s includes keepsakes', async (mode) => {
    const { store, transport } = setup(() => ['sticker-km-0']);
    if (mode === 'create') await store.getState().create('Minh', 'real');
    else await store.getState().join('Minh', room.code);
    const call = transport.joinChannel.mock.lastCall;
    if (call === undefined) throw new Error('Missing join');
    expect(call[1]).toEqual({ ...me, look, keepsakes: ['sticker-km-0'] });
  });
  it('legacy entry omits keepsakes', async () => {
    const { store, transport } = setup();
    await store.getState().create('Minh', 'real');
    const call = transport.joinChannel.mock.lastCall;
    if (call === undefined) throw new Error('Missing join');
    expect(call[1]).toEqual({ ...me, look });
    expect(Object.hasOwn(call[1], 'keepsakes')).toBe(false);
  });
  it('look and keepsake updates preserve latest counterpart', async () => {
    const { store, transport } = setup(() => []);
    await store.getState().create('Minh', 'real');
    await setLook(store, changed);
    await setKeepsakes(store, ['sticker-km-0']);
    expect(transport.channel.updateMe).toHaveBeenLastCalledWith({
      ...me,
      look: changed,
      keepsakes: ['sticker-km-0'],
    });
    await setLook(store, look);
    expect(transport.channel.updateMe).toHaveBeenLastCalledWith({
      ...me,
      look,
      keepsakes: ['sticker-km-0'],
    });
  });
  it('coalesces both fields while a send is in flight', async () => {
    const { store, transport } = setup(() => []);
    await store.getState().create('Minh', 'real');
    const pending = deferred<void>();
    transport.channel.updateMe.mockReturnValueOnce(pending.promise);
    const first = setKeepsakes(store, ['sticker-km-0']);
    const second = setLook(store, changed);
    const third = setKeepsakes(store, ['other']);
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(1);
    pending.resolve(undefined);
    await Promise.all([first, second, third]);
    expect(transport.channel.updateMe).toHaveBeenLastCalledWith({
      ...me,
      look: changed,
      keepsakes: ['other'],
    });
  });
  it('does not send unchanged values', async () => {
    const { store, transport } = setup(() => ['sticker-km-0']);
    await store.getState().create('Minh', 'real');
    await setKeepsakes(store, ['sticker-km-0']);
    expect(transport.channel.updateMe).not.toHaveBeenCalled();
  });
  it('retries after 2s then 5s with three total attempts', async () => {
    const { store, transport } = setup(() => []);
    await store.getState().create('Minh', 'real');
    transport.channel.updateMe.mockRejectedValue(new RoomTransportError('network'));
    await setKeepsakes(store, ['sticker-km-0']);
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4999);
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(60000);
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(3);
  });
  it('leave cancels retries', async () => {
    const { store, transport } = setup(() => []);
    await store.getState().create('Minh', 'real');
    transport.channel.updateMe.mockRejectedValue(new RoomTransportError('network'));
    await setKeepsakes(store, ['sticker-km-0']);
    await store.getState().leave();
    await vi.advanceTimersByTimeAsync(60000);
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(1);
  });
});
it('completion from a departed session cannot publish into a new room session', async () => {
  const { store, transport } = setup(() => []);
  await store.getState().create('Minh', 'real');
  const pending = deferred<void>();
  transport.channel.updateMe.mockReturnValueOnce(pending.promise);
  const old = setKeepsakes(store, ['sticker-km-0']);
  await store.getState().leave();
  await store.getState().join('Minh', room.code);
  await setKeepsakes(store, ['other']);
  pending.resolve(undefined);
  await old;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(transport.channel.updateMe).toHaveBeenCalledTimes(2);
  expect(transport.channel.updateMe).toHaveBeenLastCalledWith({
    ...me,
    look,
    keepsakes: ['other'],
  });
});
