import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { SignalRoomState } from './chat-store';
import type { SignalKind } from './room-transport';
import { createHornStore } from './horn-store';

const self = '00000000-0000-4000-8000-000000000001';
const peer = '00000000-0000-4000-8000-000000000002';
const other = '00000000-0000-4000-8000-000000000003';
const stranger = '00000000-0000-4000-8000-000000000004';
const uuid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const signal = (n = 1, userId = peer) => ({ id: uuid(n), userId });
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function setup() {
  let now = 1000;
  let serial = 100;
  const listeners = new Set<(kind: SignalKind, data: unknown) => void>();
  const offSignal = vi.fn();
  const offRoom = vi.fn();
  const sendSignal = vi.fn<SignalRoomState['sendSignal']>().mockResolvedValue(true);
  const play = vi.fn<(gain: number) => void>();
  const distanceTo = vi.fn<(userId: string) => number | null>().mockReturnValue(10);
  const randomUUID = vi.fn(() => uuid(serial++));
  const room = createStore<SignalRoomState>(() => ({
    status: 'started',
    userId: self,
    room: { code: 'ABC234', hostId: self, difficultyId: 'real', seed: 777, status: 'riding' },
    members: [self, peer, other].map((userId, i) => ({
      userId,
      nickname: `Rider ${i}`,
      joinedAt: i,
      isHost: i === 0,
    })),
    sendSignal,
    onSignal: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        offSignal();
      };
    },
  }));
  const horn = createHornStore(
    {
      getState: room.getState,
      subscribe: (listener) => {
        const off = room.subscribe(listener);
        return () => {
          off();
          offRoom();
        };
      },
    },
    { now: () => now, randomUUID, play, distanceTo },
  );
  cleanups.push(() => horn.dispose());
  return {
    horn,
    room,
    play,
    distanceTo,
    sendSignal,
    randomUUID,
    offSignal,
    offRoom,
    at: (ms: number) => {
      now = ms;
    },
    receive: (kind: SignalKind, data: unknown) => {
      for (const listener of listeners) listener(kind, data);
    },
  };
}

function deferred() {
  let resolve: ((sent: boolean) => void) | undefined;
  let reject: ((error: Error) => void) | undefined;
  const promise = new Promise<boolean>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return {
    promise,
    resolve: (sent: boolean) => {
      if (resolve === undefined) throw new Error('Missing resolver');
      resolve(sent);
    },
    reject: (error: Error) => {
      if (reject === undefined) throw new Error('Missing rejecter');
      reject(error);
    },
  };
}

describe('horn store acceptance (SPEC §8.1)', () => {
  it('plays synchronously before transport, sends exact data, ignores self echo', async () => {
    const { horn, play, sendSignal, randomUUID, receive } = setup();
    const pending = deferred();
    sendSignal.mockImplementationOnce(() => {
      expect(play).toHaveBeenCalledExactlyOnceWith(1);
      return pending.promise;
    });
    const sending = horn.honk();
    expect(play).toHaveBeenCalledExactlyOnceWith(1);
    expect(randomUUID).toHaveBeenCalledOnce();
    expect(sendSignal).toHaveBeenCalledExactlyOnceWith('horn', signal(100, self));
    receive('horn', signal(100, self));
    expect(play).toHaveBeenCalledOnce();
    pending.resolve(true);
    await expect(sending).resolves.toBe('sent');
  });

  it('reserves three concurrent sends, rejects fourth without play/send, expires at exactly 5 s', async () => {
    const { horn, play, sendSignal, at } = setup();
    const pending = deferred();
    sendSignal.mockReturnValue(pending.promise);
    const sending = [horn.honk(), horn.honk(), horn.honk()];
    await expect(horn.honk()).resolves.toBe('rateLimited');
    at(5999);
    await expect(horn.honk()).resolves.toBe('rateLimited');
    expect(play).toHaveBeenCalledTimes(3);
    expect(sendSignal).toHaveBeenCalledTimes(3);
    at(6000);
    const next = horn.honk();
    expect(play).toHaveBeenCalledTimes(4);
    expect(sendSignal).toHaveBeenCalledTimes(4);
    pending.resolve(true);
    expect(await Promise.all([...sending, next])).toEqual(['sent', 'sent', 'sent', 'sent']);
  });

  it('uses a rolling window for staggered sends and cannot bypass the limit by rolling the clock back', async () => {
    const { horn, at, play, sendSignal } = setup();
    for (const time of [1000, 2000, 3000]) {
      at(time);
      await expect(horn.honk()).resolves.toBe('sent');
    }
    at(5999);
    await expect(horn.honk()).resolves.toBe('rateLimited');
    at(6000);
    await expect(horn.honk()).resolves.toBe('sent');
    at(6999);
    await expect(horn.honk()).resolves.toBe('rateLimited');
    at(7000);
    await expect(horn.honk()).resolves.toBe('sent');
    at(500);
    await expect(horn.honk()).resolves.toBe('rateLimited');
    expect(play).toHaveBeenCalledTimes(5);
    expect(sendSignal).toHaveBeenCalledTimes(5);
  });

  it('counts local horns toward the same sending limit when the room starts', async () => {
    const { horn, room, play, sendSignal } = setup();
    room.setState({ status: 'lobby' });
    for (let i = 0; i < 3; i++) await expect(horn.honk()).resolves.toBe('local');
    room.setState({ status: 'started' });
    await expect(horn.honk()).resolves.toBe('rateLimited');
    expect(play).toHaveBeenCalledTimes(3);
    expect(sendSignal).not.toHaveBeenCalled();
  });

  it.each(['idle', 'busy', 'lobby', 'missing-self'] as const)(
    'plays locally and limits in %s',
    async (mode) => {
      const { horn, room, play, sendSignal } = setup();
      if (mode === 'missing-self')
        room.setState({ members: room.getState().members.filter((m) => m.userId !== self) });
      else room.setState({ status: mode });
      for (let i = 0; i < 3; i++) await expect(horn.honk()).resolves.toBe('local');
      await expect(horn.honk()).resolves.toBe('rateLimited');
      expect(play.mock.calls).toEqual([[1], [1], [1]]);
      expect(sendSignal).not.toHaveBeenCalled();
    },
  );

  it.each(['false', 'reject', 'throw'] as const)(
    'contains send failure %s and consumes budget',
    async (mode) => {
      const { horn, sendSignal, play } = setup();
      if (mode === 'false') sendSignal.mockResolvedValue(false);
      if (mode === 'reject') sendSignal.mockRejectedValue(new Error('network rejected'));
      if (mode === 'throw')
        sendSignal.mockImplementation(() => {
          throw new Error('network threw');
        });
      for (let i = 0; i < 3; i++) await expect(horn.honk()).resolves.toBe('failed');
      await expect(horn.honk()).resolves.toBe('rateLimited');
      expect(play).toHaveBeenCalledTimes(3);
      expect(sendSignal).toHaveBeenCalledTimes(3);
    },
  );

  it.each(
    [
      undefined,
      null,
      [],
      'horn',
      {},
      { id: uuid(1) },
      { userId: peer },
      { id: 'bad', userId: peer },
      { id: uuid(1), userId: 'bad' },
      { ...signal(), extra: true },
      signal(1, stranger),
      signal(1, self),
    ].map((data) => ({ data })),
  )('ignores invalid, unknown or self signal $data without consuming peer budget', ({ data }) => {
    const { receive, play, distanceTo } = setup();
    expect(() => receive('horn', data)).not.toThrow();
    expect(play).not.toHaveBeenCalled();
    expect(distanceTo).not.toHaveBeenCalled();
    for (let i = 1; i <= 3; i++) receive('horn', signal(i));
    expect(play).toHaveBeenCalledTimes(3);
  });

  it.each(['chat', 'photo', 'pose', 'tandem'] as const)('ignores %s', (kind) => {
    const { receive, play, distanceTo } = setup();
    receive(kind, signal());
    expect(play).not.toHaveBeenCalled();
    expect(distanceTo).not.toHaveBeenCalled();
  });

  it.each(['idle', 'busy', 'lobby'] as const)('ignores incoming horn in %s', (status) => {
    const { room, receive, play, distanceTo } = setup();
    room.setState({ status });
    receive('horn', signal());
    expect(play).not.toHaveBeenCalled();
    expect(distanceTo).not.toHaveBeenCalled();
    room.setState({ status: 'started' });
    receive('horn', signal());
    expect(play).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('deduplicates IDs without charging duplicate receipts to the sender', () => {
    const { receive, play } = setup();
    for (let i = 0; i < 10; i++) receive('horn', signal());
    receive('horn', signal(2));
    receive('horn', signal(3));
    receive('horn', signal(4));
    expect(play.mock.calls).toEqual([[1], [1], [1]]);
  });

  it('limits each sender independently, separately from local sends, with exact expiry', async () => {
    const { horn, receive, play, at } = setup();
    for (let i = 1; i <= 10; i++) receive('horn', signal(i));
    expect(play).toHaveBeenCalledTimes(3);
    for (let i = 11; i <= 14; i++) receive('horn', signal(i, other));
    expect(play).toHaveBeenCalledTimes(6);
    await expect(horn.honk()).resolves.toBe('sent');
    expect(play).toHaveBeenCalledTimes(7);
    at(5999);
    receive('horn', signal(20));
    expect(play).toHaveBeenCalledTimes(7);
    at(6000);
    receive('horn', signal(21));
    expect(play).toHaveBeenCalledTimes(8);
  });

  it.each([
    [0, 1],
    [10, 1],
    [45, 0.75],
    [80, 0.5],
    [115, 0.25],
    [150, 0],
    [151, 0],
    [null, 0],
  ] as const)(
    'plays gain %s -> %s and silent receipts consume the sender budget',
    (distance, gain) => {
      const { receive, play, distanceTo } = setup();
      distanceTo.mockReturnValue(distance);
      for (let i = 1; i <= 3; i++) receive('horn', signal(i));
      expect(distanceTo).toHaveBeenCalledWith(peer);
      expect(play.mock.calls).toEqual(gain === 0 ? [] : [[gain], [gain], [gain]]);
      distanceTo.mockReturnValue(10);
      receive('horn', signal(4));
      expect(play).toHaveBeenCalledTimes(gain === 0 ? 0 : 3);
    },
  );

  it.each([NaN, Infinity, -Infinity, -1, 'throw'] as const)(
    'silences invalid distance %s without crashing',
    (distance) => {
      const { receive, play, distanceTo } = setup();
      if (distance === 'throw')
        distanceTo.mockImplementationOnce(() => {
          throw new RangeError('distance unavailable');
        });
      else distanceTo.mockReturnValueOnce(distance);
      expect(() => receive('horn', signal())).not.toThrow();
      expect(play).not.toHaveBeenCalled();
      receive('horn', signal(2, other));
      expect(play).toHaveBeenCalledExactlyOnceWith(1);
    },
  );

  it.each(['room', 'userId', 'idle'] as const)(
    'clears IDs, incoming and outgoing budgets on %s change',
    async (change) => {
      const { horn, room, receive, play } = setup();
      for (let i = 1; i <= 3; i++) receive('horn', signal(i));
      for (let i = 0; i < 3; i++) await horn.honk();
      await expect(horn.honk()).resolves.toBe('rateLimited');
      if (change === 'room') {
        const current = room.getState().room;
        if (current === undefined) throw new Error('Missing room fixture');
        room.setState({ room: { ...current, code: 'XYZ234' } });
      }
      if (change === 'userId') room.setState({ userId: other });
      if (change === 'idle') {
        room.setState({ status: 'idle' });
        room.setState({ status: 'started' });
      }
      play.mockClear();
      for (let i = 1; i <= 3; i++) receive('horn', signal(i));
      receive('horn', signal(4));
      expect(play).toHaveBeenCalledTimes(3);
      for (let i = 0; i < 3; i++) await expect(horn.honk()).resolves.toBe('sent');
      await expect(horn.honk()).resolves.toBe('rateLimited');
      expect(play).toHaveBeenCalledTimes(6);
    },
  );

  it('preserves recent dedup and limits after many valid receipts spread over time', () => {
    const { receive, at, play } = setup();
    // Do not constrain a cache implementation or require retention beyond the 5 s window.
    for (let i = 1; i <= 20000; i++) {
      at(i * 5000);
      receive('horn', signal(i));
    }
    expect(play).toHaveBeenCalledTimes(20000);
    receive('horn', signal(20000));
    expect(play).toHaveBeenCalledTimes(20000);
    receive('horn', signal(20001));
    receive('horn', signal(20002));
    receive('horn', signal(20003));
    expect(play).toHaveBeenCalledTimes(20002);
  });

  it.each([true, false, 'reject'] as const)(
    'disposes twice safely while send is pending (%s)',
    async (result) => {
      const { horn, sendSignal, play, receive, room, offSignal, offRoom } = setup();
      const pending = deferred();
      sendSignal.mockReturnValueOnce(pending.promise);
      const sending = horn.honk();
      horn.dispose();
      expect(() => horn.dispose()).not.toThrow();
      expect(offSignal).toHaveBeenCalledOnce();
      expect(offRoom).toHaveBeenCalledOnce();
      receive('horn', signal());
      room.setState({ status: 'idle' });
      await expect(horn.honk()).resolves.toBe('local');
      expect(play).toHaveBeenCalledExactlyOnceWith(1);
      expect(sendSignal).toHaveBeenCalledOnce();
      if (result === 'reject') pending.reject(new Error('late network failure'));
      else pending.resolve(result);
      await expect(sending).resolves.toBe(result === true ? 'sent' : 'failed');
    },
  );
});
