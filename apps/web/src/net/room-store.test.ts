import { describe, expect, it, vi } from 'vitest';
import type { LobbyMember, Room } from '@phuot/shared';
import {
  RoomTransportError,
  type RoomChannel,
  type RoomHandlers,
  type RoomTransport,
} from './room-transport';
import { createRoomStore } from './room-store';

const hostId = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const guestId = '7f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const room: Room = { code: 'ABC234', hostId, difficultyId: 'real', seed: 777, status: 'lobby' };
const ridingRoom: Room = { ...room, status: 'riding' };
const host: LobbyMember = { userId: hostId, nickname: 'Minh', joinedAt: 1000, isHost: true };
const guest: LobbyMember = { userId: guestId, nickname: 'Lan', joinedAt: 1000, isHost: false };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

class FakeTransport implements RoomTransport {
  readonly channel = {
    leave: vi.fn<RoomChannel['leave']>().mockResolvedValue(undefined),
    sendStart: vi.fn<RoomChannel['sendStart']>().mockResolvedValue(undefined),
  } satisfies RoomChannel;
  readonly handlers: RoomHandlers[] = [];
  readonly signIn = vi.fn<RoomTransport['signIn']>().mockResolvedValue(hostId);
  readonly createRoom = vi.fn<RoomTransport['createRoom']>().mockResolvedValue(room);
  readonly getRoom = vi.fn<RoomTransport['getRoom']>().mockResolvedValue(room);
  readonly startRoom = vi.fn<RoomTransport['startRoom']>().mockResolvedValue(ridingRoom);
  readonly joinChannel = vi.fn<RoomTransport['joinChannel']>(async (...args) => {
    this.handlers.push(args[2]);
    return this.channel;
  });

  latestHandlers(): RoomHandlers {
    const handlers = this.handlers.at(-1);
    if (!handlers) throw new Error('No channel has been joined');
    return handlers;
  }
}

function setup() {
  const transport = new FakeTransport();
  const store = createRoomStore(transport, () => 1000);
  return { transport, store };
}

function expectIdle(store: ReturnType<typeof createRoomStore>) {
  const state = store.getState();
  expect(state.status).toBe('idle');
  expect(state.room).toBe(undefined);
  expect(state.members).toEqual([]);
  expect(state.hostLeft).toBe(false);
}

describe('room store acceptance', () => {
  it('starts idle without a room, identity, members or error', () => {
    const { store } = setup();
    expectIdle(store);
    expect(store.getState().userId).toBe(undefined);
    expect(store.getState().error).toBe(undefined);
  });

  it('rejects a blank nickname before authentication or creation', async () => {
    const { store, transport } = setup();
    await store.getState().create('   ', 'real');
    expectIdle(store);
    expect(store.getState().error).toBe('invalidNickname');
    expect(transport.signIn).toHaveBeenCalledTimes(0);
    expect(transport.createRoom).toHaveBeenCalledTimes(0);
    expect(transport.joinChannel).toHaveBeenCalledTimes(0);
  });

  it('stays busy during creation and joins with a normalized nickname and injected time', async () => {
    const { store, transport } = setup();
    const pending = deferred<Room>();
    transport.createRoom.mockReturnValueOnce(pending.promise);
    const creating = store.getState().create('  Minh  ', 'real');
    expect(store.getState().status).toBe('busy');
    await vi.waitFor(() => expect(transport.createRoom).toHaveBeenCalledWith('real'));
    expect(store.getState().status).toBe('busy');
    pending.resolve(room);
    await creating;
    expect(store.getState().status).toBe('lobby');
    expect(store.getState().room).toEqual(room);
    expect(store.getState().userId).toBe(hostId);
    expect(transport.signIn).toHaveBeenCalledTimes(1);
    expect(transport.createRoom).toHaveBeenCalledTimes(1);
    expect(transport.joinChannel).toHaveBeenCalledTimes(1);
    expect(transport.joinChannel).toHaveBeenCalledWith(
      room.code,
      { userId: hostId, nickname: 'Minh', joinedAt: 1000 },
      transport.latestHandlers(),
      room.hostId,
    );
  });

  it.each([
    { failure: new RoomTransportError('rateLimited'), error: 'rateLimited' },
    { failure: new Error('connection lost'), error: 'network' },
  ])('returns idle with $error after createRoom fails', async ({ failure, error }) => {
    const { store, transport } = setup();
    transport.createRoom.mockRejectedValueOnce(failure);
    await store.getState().create('Minh', 'real');
    expectIdle(store);
    expect(store.getState().error).toBe(error);
    expect(transport.joinChannel).toHaveBeenCalledTimes(0);
  });

  it('returns idle with full when joining the newly created channel fails', async () => {
    const { store, transport } = setup();
    transport.joinChannel.mockRejectedValueOnce(new RoomTransportError('full'));
    await store.getState().create('Minh', 'real');
    expectIdle(store);
    expect(store.getState().error).toBe('full');
    expect(transport.joinChannel).toHaveBeenCalledTimes(1);
  });

  it('normalizes the room code and joins a lobby using its host identity', async () => {
    const { store, transport } = setup();
    transport.signIn.mockResolvedValue(guestId);
    await store.getState().join('  Lan  ', ' abc-234 ');
    expect(transport.getRoom).toHaveBeenCalledWith('ABC234');
    expect(transport.getRoom).toHaveBeenCalledTimes(1);
    expect(store.getState().status).toBe('lobby');
    expect(store.getState().room).toEqual(room);
    expect(store.getState().userId).toBe(guestId);
    expect(transport.joinChannel).toHaveBeenCalledWith(
      'ABC234',
      { userId: guestId, nickname: 'Lan', joinedAt: 1000 },
      transport.latestHandlers(),
      hostId,
    );
  });

  it('rejects an invalid code before authentication or lookup', async () => {
    const { store, transport } = setup();
    await store.getState().join('Minh', 'ABCDE0');
    expectIdle(store);
    expect(store.getState().error).toBe('invalidCode');
    expect(transport.signIn).toHaveBeenCalledTimes(0);
    expect(transport.getRoom).toHaveBeenCalledTimes(0);
    expect(transport.joinChannel).toHaveBeenCalledTimes(0);
  });

  it.each([
    { found: null, error: 'notFound' },
    { found: ridingRoom, error: 'started' },
  ])('rejects lookup result $error without joining a channel', async ({ found, error }) => {
    const { store, transport } = setup();
    transport.getRoom.mockResolvedValueOnce(found);
    await store.getState().join('Minh', room.code);
    expectIdle(store);
    expect(store.getState().error).toBe(error);
    expect(transport.getRoom).toHaveBeenCalledWith(room.code);
    expect(transport.joinChannel).toHaveBeenCalledTimes(0);
  });

  it('ignores repeated create and join while creation is pending', async () => {
    const { store, transport } = setup();
    const pending = deferred<Room>();
    transport.createRoom.mockReturnValueOnce(pending.promise);
    const creating = store.getState().create('Minh', 'real');
    await vi.waitFor(() => expect(transport.createRoom).toHaveBeenCalledTimes(1));
    await store.getState().create('Lan', 'relaxed');
    await store.getState().join('Lan', room.code);
    expect(store.getState().status).toBe('busy');
    expect(transport.signIn).toHaveBeenCalledTimes(1);
    expect(transport.createRoom).toHaveBeenCalledTimes(1);
    expect(transport.getRoom).toHaveBeenCalledTimes(0);
    expect(transport.joinChannel).toHaveBeenCalledTimes(0);
    pending.resolve(room);
    await creating;
    expect(transport.joinChannel).toHaveBeenCalledTimes(1);
    expect(store.getState().status).toBe('lobby');
  });

  it('clears a previous error as soon as a new action begins and after it succeeds', async () => {
    const { store, transport } = setup();
    transport.createRoom.mockRejectedValueOnce(new RoomTransportError('rateLimited'));
    await store.getState().create('Minh', 'real');
    expect(store.getState().error).toBe('rateLimited');
    const pending = deferred<Room | null>();
    transport.getRoom.mockReturnValueOnce(pending.promise);
    const joining = store.getState().join('Minh', room.code);
    expect(store.getState().error).toBe(undefined);
    pending.resolve(room);
    await joining;
    expect(store.getState().status).toBe('lobby');
    expect(store.getState().error).toBe(undefined);
  });

  it('updates members and tracks the host leaving and returning', async () => {
    const { store, transport } = setup();
    await store.getState().create('Minh', 'real');
    const handlers = transport.latestHandlers();
    handlers.onMembers([host, guest]);
    expect(store.getState().members).toEqual([host, guest]);
    expect(store.getState().hostLeft).toBe(false);
    handlers.onMembers([guest]);
    expect(store.getState().members).toEqual([guest]);
    expect(store.getState().hostLeft).toBe(true);
    handlers.onMembers([]);
    expect(store.getState().members).toEqual([]);
    expect(store.getState().hostLeft).toBe(true);
    handlers.onMembers([host]);
    expect(store.getState().members).toEqual([host]);
    expect(store.getState().hostLeft).toBe(false);
  });

  it('prevents a guest from starting the room', async () => {
    const { store, transport } = setup();
    transport.signIn.mockResolvedValue(guestId);
    await store.getState().join('Lan', room.code);
    await store.getState().start();
    expect(store.getState().status).toBe('lobby');
    expect(store.getState().error).toBe('notHost');
    expect(transport.startRoom).toHaveBeenCalledTimes(0);
    expect(transport.channel.sendStart).toHaveBeenCalledTimes(0);
  });

  it('starts on the server before broadcasting, then keeps the started channel open', async () => {
    const { store, transport } = setup();
    await store.getState().create('Minh', 'real');
    const pending = deferred<Room>();
    transport.startRoom.mockReturnValueOnce(pending.promise);
    const starting = store.getState().start();
    expect(transport.startRoom).toHaveBeenCalledWith(room.code);
    expect(transport.channel.sendStart).toHaveBeenCalledTimes(0);
    pending.resolve(ridingRoom);
    await starting;
    expect(transport.startRoom).toHaveBeenCalledTimes(1);
    expect(transport.channel.sendStart).toHaveBeenCalledTimes(1);
    expect(store.getState().status).toBe('started');
    expect(store.getState().room).toEqual(ridingRoom);
    expect(transport.channel.leave).toHaveBeenCalledTimes(0);
  });

  it('keeps the lobby after startRoom fails and allows retrying', async () => {
    const { store, transport } = setup();
    await store.getState().create('Minh', 'real');
    transport.startRoom.mockRejectedValueOnce(new RoomTransportError('network'));
    await store.getState().start();
    expect(store.getState().status).toBe('lobby');
    expect(store.getState().error).toBe('network');
    expect(transport.channel.sendStart).toHaveBeenCalledTimes(0);
    await store.getState().start();
    expect(transport.startRoom).toHaveBeenCalledTimes(2);
    expect(transport.channel.sendStart).toHaveBeenCalledTimes(1);
    expect(store.getState().status).toBe('started');
    expect(store.getState().error).toBe(undefined);
  });

  it('keeps the lobby after sendStart fails', async () => {
    const { store, transport } = setup();
    await store.getState().create('Minh', 'real');
    transport.channel.sendStart.mockRejectedValueOnce(new Error('broadcast failed'));
    await store.getState().start();
    expect(store.getState().status).toBe('lobby');
    expect(store.getState().error).toBe('network');
    expect(transport.startRoom).toHaveBeenCalledWith(room.code);
    expect(transport.channel.sendStart).toHaveBeenCalledTimes(1);
    expect(transport.channel.leave).toHaveBeenCalledTimes(0);
  });

  it.each([
    { found: room, status: 'lobby' },
    { found: ridingRoom, status: 'started' },
  ])('verifies onStart against the server before moving to $status', async ({ found, status }) => {
    const { store, transport } = setup();
    await store.getState().create('Minh', 'real');
    transport.getRoom.mockResolvedValueOnce(found);
    await transport.latestHandlers().onStart();
    expect(transport.getRoom).toHaveBeenCalledTimes(1);
    expect(transport.getRoom).toHaveBeenCalledWith(room.code);
    expect(store.getState().status).toBe(status);
    expect(store.getState().room).toEqual(found);
    expect(transport.channel.leave).toHaveBeenCalledTimes(0);
  });

  it('keeps the lobby if verifying onStart fails', async () => {
    const { store, transport } = setup();
    await store.getState().create('Minh', 'real');
    transport.getRoom.mockRejectedValueOnce(new RoomTransportError('network'));
    await transport.latestHandlers().onStart();
    expect(transport.getRoom).toHaveBeenCalledWith(room.code);
    expect(store.getState().status).toBe('lobby');
    expect(store.getState().room).toEqual(room);
  });

  it.each(['lobby', 'started'] as const)(
    'leaves %s once and ignores all old channel callbacks',
    async (status) => {
      const { store, transport } = setup();
      await store.getState().create('Minh', 'real');
      const handlers = transport.latestHandlers();
      handlers.onMembers([guest]);
      expect(store.getState().hostLeft).toBe(true);
      if (status === 'started') await store.getState().start();
      expect(store.getState().status).toBe(status);
      expect(transport.channel.leave).toHaveBeenCalledTimes(0);
      await store.getState().leave();
      expect(transport.channel.leave).toHaveBeenCalledTimes(1);
      expectIdle(store);
      const afterLeave = store.getState();
      handlers.onMembers([host, guest]);
      await handlers.onStart();
      expect(store.getState()).toEqual(afterLeave);
      expect(transport.getRoom).toHaveBeenCalledTimes(0);
      await store.getState().leave();
      expect(transport.channel.leave).toHaveBeenCalledTimes(1);
      expectIdle(store);
    },
  );
});

// New regression coverage for T14 entry races and connection recovery.
describe('room recovery', () => {
  const timers = {
    setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
    clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
    setInterval: (callback: () => void, ms: number) => setInterval(callback, ms),
    clearInterval: (timer: ReturnType<typeof setInterval>) => clearInterval(timer),
  };
  const timedSetup = () => {
    const transport = new FakeTransport();
    return { transport, store: createRoomStore(transport, () => 1000, timers) };
  };

  it.each([ridingRoom, room])(
    'defers early onStart until entry completes ($status)',
    async (found) => {
      const { transport, store } = timedSetup();
      const pending = deferred<RoomChannel>();
      transport.joinChannel.mockImplementationOnce(async (...args) => {
        transport.handlers.push(args[2]);
        return pending.promise;
      });
      const statuses: string[] = [];
      store.subscribe((state, previous) => {
        if (state.status !== previous.status) statuses.push(state.status);
      });
      const entering = store.getState().create('Minh', 'real');
      await vi.waitFor(() => expect(transport.joinChannel).toHaveBeenCalledOnce());
      await transport.latestHandlers().onStart();
      await transport.latestHandlers().onStart();
      expect(store.getState().status).toBe('busy');
      expect(transport.getRoom).not.toHaveBeenCalled();
      transport.getRoom.mockResolvedValueOnce(found);
      pending.resolve(transport.channel);
      await entering;
      expect(transport.getRoom).toHaveBeenCalledOnce();
      expect(statuses).toEqual(
        found.status === 'riding' ? ['busy', 'lobby', 'started'] : ['busy', 'lobby'],
      );
      expect(store.getState().status).toBe(found.status === 'riding' ? 'started' : 'lobby');
      await store.getState().leave();
    },
  );

  it('ignores early onStart when join subsequently rejects with started', async () => {
    const { transport, store } = timedSetup();
    transport.joinChannel.mockImplementationOnce(async (...args) => {
      await args[2].onStart();
      throw new RoomTransportError('started');
    });
    const statuses: string[] = [];
    store.subscribe((state) => statuses.push(state.status));
    await store.getState().create('Minh', 'real');
    expect(statuses).not.toContain('started');
    expectIdle(store);
    expect(store.getState().error).toBe('started');
    expect(transport.getRoom).not.toHaveBeenCalled();
  });

  it('retries a network verification after 2 seconds and starts', async () => {
    vi.useFakeTimers();
    try {
      const { transport, store } = timedSetup();
      await store.getState().create('Minh', 'real');
      transport.getRoom
        .mockRejectedValueOnce(new RoomTransportError('network'))
        .mockResolvedValueOnce(ridingRoom);
      await transport.latestHandlers().onStart();
      expect(store.getState().status).toBe('lobby');
      await vi.advanceTimersByTimeAsync(1999);
      expect(transport.getRoom).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(transport.getRoom).toHaveBeenCalledTimes(2);
      expect(store.getState().status).toBe('started');
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(60000);
      expect(transport.getRoom).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('bounds retries to three at 2, 5 and 10 seconds after four network failures', async () => {
    vi.useFakeTimers();
    try {
      const { transport, store } = timedSetup();
      await store.getState().create('Minh', 'real');
      transport.getRoom.mockRejectedValue(new RoomTransportError('network'));
      await transport.latestHandlers().onStart();
      for (const [index, delay] of [2000, 5000, 10000].entries()) {
        await vi.advanceTimersByTimeAsync(delay - 1);
        expect(transport.getRoom).toHaveBeenCalledTimes(index + 1);
        await vi.advanceTimersByTimeAsync(1);
        expect(transport.getRoom).toHaveBeenCalledTimes(index + 2);
      }
      expect(store.getState().status).toBe('lobby');
      // Only the independent 20-second reconciliation remains.
      expect(vi.getTimerCount()).toBe(1);
      await vi.advanceTimersByTimeAsync(2999);
      expect(transport.getRoom).toHaveBeenCalledTimes(4);
      await store.getState().leave();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('polls every 20 seconds, recovers a missed broadcast and stops after started', async () => {
    vi.useFakeTimers();
    try {
      const { transport, store } = timedSetup();
      await store.getState().create('Minh', 'real');
      await vi.advanceTimersByTimeAsync(19999);
      expect(transport.getRoom).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(transport.getRoom).toHaveBeenCalledTimes(1);
      transport.getRoom.mockResolvedValueOnce(ridingRoom);
      await vi.advanceTimersByTimeAsync(20000);
      expect(store.getState().status).toBe('started');
      await vi.advanceTimersByTimeAsync(60000);
      expect(transport.getRoom).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels retry and polling on leave and ignores verification from a previous room', async () => {
    vi.useFakeTimers();
    try {
      const { transport, store } = timedSetup();
      await store.getState().create('Minh', 'real');
      transport.getRoom.mockRejectedValueOnce(new RoomTransportError('network'));
      await transport.latestHandlers().onStart();
      await store.getState().leave();
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(60000);
      expect(transport.getRoom).toHaveBeenCalledTimes(1);
      await store.getState().create('Minh', 'real');
      const pending = deferred<Room | null>();
      transport.getRoom.mockReturnValueOnce(pending.promise);
      const verifying = transport.latestHandlers().onStart();
      await store.getState().leave();
      await store.getState().create('Minh', 'real');
      pending.resolve(ridingRoom);
      await verifying;
      expect(store.getState().status).toBe('lobby');
      await store.getState().leave();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not retry lobby results or non-network errors, and stops polling on local start', async () => {
    vi.useFakeTimers();
    try {
      const { transport, store } = timedSetup();
      await store.getState().create('Minh', 'real');
      await transport.latestHandlers().onStart();
      await vi.advanceTimersByTimeAsync(19000);
      expect(transport.getRoom).toHaveBeenCalledTimes(1);
      transport.getRoom.mockRejectedValueOnce(new RoomTransportError('auth'));
      await transport.latestHandlers().onStart();
      expect(vi.getTimerCount()).toBe(1);
      await store.getState().start();
      await vi.advanceTimersByTimeAsync(60000);
      expect(transport.getRoom).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
