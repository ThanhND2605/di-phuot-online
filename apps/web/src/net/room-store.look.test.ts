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
function setup(getLook?: () => CharacterLook) {
  const transport = new FakeTransport();
  const store = createRoomStore(transport, () => 1000, undefined, { getLook });
  return { transport, store };
}
function setLook(store: ReturnType<typeof createRoomStore>, value: CharacterLook) {
  const action = store.getState().setLook;
  if (action === undefined) throw new Error('Store must expose setLook');
  return action(value);
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('Presence look room store acceptance', () => {
  it.each(['create', 'join'] as const)(
    '%s sends current getLook and omits look for legacy callers',
    async (mode) => {
      for (const withLook of [false, true]) {
        const { store, transport } = setup(withLook ? () => look : undefined);
        if (mode === 'create') await store.getState().create('Minh', 'real');
        else await store.getState().join('Minh', room.code);
        expect(store.getState().status).toBe('lobby');
        expect(transport.joinChannel).toHaveBeenCalledTimes(1);
        const call = transport.joinChannel.mock.lastCall;
        if (call === undefined) throw new Error('Missing joinChannel call');
        expect(call[1]).toEqual(withLook ? { ...me, look } : me);
        if (!withLook) expect(Object.hasOwn(call[1], 'look')).toBe(false);
        await store.getState().leave();
      }
    },
  );
  it('updates Presence exactly once in lobby, retaining identity and joinedAt', async () => {
    const { store, transport } = setup(() => look);
    await store.getState().create('Minh', 'real');
    await vi.advanceTimersByTimeAsync(500);
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(0);
    await setLook(store, changed);
    expect(transport.channel.updateMe).toHaveBeenCalledExactlyOnceWith({ ...me, look: changed });
  });
  it('deduplicates look by value including after a successful update', async () => {
    const { store, transport } = setup(() => look);
    await store.getState().create('Minh', 'real');
    await expect(setLook(store, { ...look })).resolves.toBeUndefined();
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(0);
    await setLook(store, changed);
    await setLook(store, { ...changed });
    expect(transport.channel.updateMe).toHaveBeenCalledExactlyOnceWith({ ...me, look: changed });
  });
  it('does not update Presence after start puts the room in riding', async () => {
    const { store, transport } = setup(() => look);
    await store.getState().create('Minh', 'real');
    await store.getState().start();
    expect(store.getState().status).toBe('started');
    expect(store.getState().room?.status).toBe('riding');
    await expect(setLook(store, changed)).resolves.toBeUndefined();
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(0);
  });
  it('resolves before entry and reads getLook afresh on later join', async () => {
    let current = look;
    const { store, transport } = setup(() => current);
    await expect(setLook(store, changed)).resolves.toBeUndefined();
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(0);
    expect(transport.joinChannel).toHaveBeenCalledTimes(0);
    current = { ...changed, helmetId: 'adventure' };
    await store.getState().join('Minh', room.code);
    const call = transport.joinChannel.mock.lastCall;
    if (call === undefined) throw new Error('Missing joinChannel call');
    expect(call[1]).toEqual({ ...me, look: current });
  });
  it('absorbs a network rejection without changing room state', async () => {
    const { store, transport } = setup(() => look);
    await store.getState().create('Minh', 'real');
    const before = store.getState();
    transport.channel.updateMe.mockRejectedValueOnce(new RoomTransportError('network'));
    await expect(setLook(store, changed)).resolves.toBeUndefined();
    expect(transport.channel.updateMe).toHaveBeenCalledExactlyOnceWith({ ...me, look: changed });
    expect(store.getState()).toEqual(before);
  });
  it('resolves with a legacy channel that has no updateMe', async () => {
    const { store, transport } = setup(() => look);
    transport.joinChannel.mockResolvedValueOnce({
      leave: transport.channel.leave,
      sendStart: transport.channel.sendStart,
    });
    await store.getState().create('Minh', 'real');
    const before = store.getState();
    await expect(setLook(store, changed)).resolves.toBeUndefined();
    expect(transport.channel.updateMe).toHaveBeenCalledTimes(0);
    expect(store.getState()).toEqual(before);
  });
});
