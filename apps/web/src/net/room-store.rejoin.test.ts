import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PresenceMember, Room } from '@phuot/shared';
import { createRoomStore, type RoomStoreState } from './room-store';
import {
  RoomTransportError,
  type RoomChannel,
  type RoomHandlers,
  type RoomTransport,
} from './room-transport';

const hostId = '00000000-0000-4000-8000-000000000001';
const userId = '00000000-0000-4000-8000-000000000002';
const room: Room = { code: 'ABC234', hostId, difficultyId: 'real', seed: 777, status: 'lobby' };
const ridingRoom: Room = { ...room, status: 'riding' };
const snapshot = { userId, seq: 1, distM: 123, lateralM: -0.2, speedMps: 8, leanRad: 0.1 };

// Test-first structural contracts until the production APIs / shared RideSnapshot exist.
interface RideChannel extends RoomChannel {
  sendRide(value: typeof snapshot): Promise<void>;
}
interface RideHandlers extends RoomHandlers {
  onRide(payload: unknown): void;
}
interface RejoinState extends RoomStoreState {
  rejoin(nickname: string, code: string): Promise<void>;
  sendRide(value: typeof snapshot): Promise<boolean>;
  onRide(listener: (payload: unknown) => void): () => void;
}
class FakeTransport implements RoomTransport {
  readonly channel = {
    leave: vi.fn<RoomChannel['leave']>().mockResolvedValue(undefined),
    sendStart: vi.fn<RoomChannel['sendStart']>().mockResolvedValue(undefined),
    sendRide: vi.fn<RideChannel['sendRide']>().mockResolvedValue(undefined),
  } satisfies RideChannel;
  readonly handlers: RideHandlers[] = [];
  readonly signIn = vi.fn<RoomTransport['signIn']>().mockResolvedValue(userId);
  readonly createRoom = vi.fn<RoomTransport['createRoom']>().mockResolvedValue(room);
  readonly getRoom = vi.fn<RoomTransport['getRoom']>().mockResolvedValue(ridingRoom);
  readonly startRoom = vi.fn<RoomTransport['startRoom']>().mockResolvedValue(ridingRoom);
  readonly joinChannel = vi.fn(
    async (
      _code: string,
      _me: PresenceMember,
      handlers: RoomHandlers,
      _hostId: string,
      _options?: { rejoin?: boolean },
    ) => {
      void _hostId;
      void _options;
      this.handlers.push(handlers as RideHandlers);
      return this.channel;
    },
  );
  latestHandlers() {
    const handlers = this.handlers.at(-1);
    if (!handlers) throw new Error('No channel has been joined');
    return handlers;
  }
}
function setup() {
  const transport = new FakeTransport();
  const store = createRoomStore(transport, () => 1000);
  return { transport, store, state: () => store.getState() as RejoinState };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function started() {
  const fixture = setup();
  fixture.transport.signIn.mockResolvedValue(hostId);
  await fixture.state().create('Minh', 'real');
  await fixture.state().start();
  expect(fixture.state().status).toBe('started');
  return fixture;
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('room-store rejoin acceptance (§3.1)', () => {
  it('normalizes rejoin and enters started directly without passing through lobby', async () => {
    const { store, state, transport } = setup();
    const history: RoomStoreState['status'][] = [state().status];
    const unsubscribe = store.subscribe((value) => history.push(value.status));
    const lookup = deferred<Room>();
    transport.getRoom.mockReturnValueOnce(lookup.promise);
    const joining = state().rejoin(' Lan ', ' abc-234 ');
    await Promise.resolve();
    expect(transport.getRoom).toHaveBeenCalledExactlyOnceWith('ABC234');
    expect(state().status).toBe('busy');
    lookup.resolve(ridingRoom);
    await joining;
    expect(transport.joinChannel).toHaveBeenCalledExactlyOnceWith(
      'ABC234',
      { userId, nickname: 'Lan', joinedAt: 1000 },
      transport.latestHandlers(),
      hostId,
      { rejoin: true },
    );
    expect(state()).toMatchObject({
      status: 'started',
      room: ridingRoom,
      userId,
      error: undefined,
    });
    expect(history).toContain('busy');
    expect(history.at(-1)).toBe('started');
    expect(history).not.toContain('lobby');
    expect(transport.createRoom).not.toHaveBeenCalled();
    unsubscribe();
    await state().leave();
  });

  it.each([
    { found: room, error: 'notStarted' },
    { found: null, error: 'notFound' },
  ])('rejects $error before joining the channel', async ({ found, error }) => {
    const { state, transport } = setup();
    transport.getRoom.mockResolvedValueOnce(found);
    await state().rejoin('Lan', room.code);
    expect(state()).toMatchObject({ status: 'idle', error, room: undefined, userId: undefined });
    expect(transport.getRoom).toHaveBeenCalledExactlyOnceWith(room.code);
    expect(transport.joinChannel).not.toHaveBeenCalled();
  });

  it.each([
    { nickname: '   ', code: room.code, error: 'invalidNickname' },
    { nickname: 'Lan', code: 'ABCDE0', error: 'invalidCode' },
  ])('rejects $error without network calls', async ({ nickname, code, error }) => {
    const { state, transport } = setup();
    await state().rejoin(nickname, code);
    expect(state()).toMatchObject({ status: 'idle', error });
    expect(transport.signIn).not.toHaveBeenCalled();
    expect(transport.getRoom).not.toHaveBeenCalled();
    expect(transport.createRoom).not.toHaveBeenCalled();
    expect(transport.startRoom).not.toHaveBeenCalled();
    expect(transport.joinChannel).not.toHaveBeenCalled();
  });

  it('returns idle with full when the rejoin subscription fails', async () => {
    const { state, transport } = setup();
    transport.joinChannel.mockRejectedValueOnce(new RoomTransportError('full'));
    await state().rejoin('Lan', room.code);
    expect(transport.joinChannel).toHaveBeenCalledOnce();
    expect(state()).toMatchObject({
      status: 'idle',
      error: 'full',
      room: undefined,
      userId: undefined,
    });
  });
});

describe('room-store ride acceptance (§3.1)', () => {
  it('sends the exact snapshot only when started and returns true', async () => {
    const { state, transport } = await started();
    expect(await state().sendRide(snapshot)).toBe(true);
    expect(transport.channel.sendRide).toHaveBeenCalledExactlyOnceWith(snapshot);
    expect(transport.channel.sendRide.mock.calls[0]?.[0]).toBe(snapshot);
    await state().leave();
  });

  it.each(['idle', 'lobby'] as const)('returns false without sending in %s', async (status) => {
    const { state, transport } = setup();
    if (status === 'lobby') await state().create('Lan', 'real');
    expect(state().status).toBe(status);
    expect(await state().sendRide(snapshot)).toBe(false);
    expect(transport.channel.sendRide).not.toHaveBeenCalled();
    await state().leave();
  });

  it('returns false on send failure without changing status or error', async () => {
    const { state, transport } = await started();
    const before = state();
    transport.channel.sendRide.mockRejectedValueOnce(new RoomTransportError('network'));
    expect(await state().sendRide(snapshot)).toBe(false);
    expect(transport.channel.sendRide).toHaveBeenCalledExactlyOnceWith(snapshot);
    expect(state().status).toBe('started');
    expect(state().error).toBe(before.error);
    expect(state().error).toBeUndefined();
    await state().leave();
  });

  it('fans out raw payloads by reference without changing Zustand state', async () => {
    const { store, state, transport } = await started();
    const first = vi.fn<(payload: unknown) => void>();
    const second = vi.fn<(payload: unknown) => void>();
    const unsubscribe = state().onRide(first);
    state().onRide(second);
    const changed = vi.fn();
    const stopWatching = store.subscribe(changed);
    const before = store.getState();
    for (const payload of [snapshot, 'malformed', null]) {
      transport.latestHandlers().onRide(payload);
      expect(first).toHaveBeenLastCalledWith(payload);
      expect(second).toHaveBeenLastCalledWith(payload);
      expect(first.mock.lastCall?.[0]).toBe(payload);
      expect(second.mock.lastCall?.[0]).toBe(payload);
      expect(store.getState()).toBe(before);
    }
    expect(first).toHaveBeenCalledTimes(3);
    expect(second).toHaveBeenCalledTimes(3);
    expect(changed).not.toHaveBeenCalled();
    unsubscribe();
    transport.latestHandlers().onRide(snapshot);
    expect(first).toHaveBeenCalledTimes(3);
    expect(second).toHaveBeenCalledTimes(4);
    stopWatching();
    const staleHandlers = transport.latestHandlers();
    await state().leave();
    staleHandlers.onRide(snapshot);
    expect(first).toHaveBeenCalledTimes(3);
    expect(second).toHaveBeenCalledTimes(4);
    expect(state().status).toBe('idle');
  });
});
