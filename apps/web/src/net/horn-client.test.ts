import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { SignalRoomState } from './chat-store';
import type { SignalKind } from './room-transport';
import { createHornClient, type HornSession } from './horn-client';

const me = '11111111-1111-4111-8111-111111111111';
const peer = '22222222-2222-4222-8222-222222222222';
function fixture(offline = false) {
  let now = 1000;
  let hidden = false;
  let enabled = true;
  let serial = 0;
  let subscriptions = 0;
  const listeners = new Set<(kind: SignalKind, data: unknown) => void>();
  const sendSignal = vi.fn<SignalRoomState['sendSignal']>().mockResolvedValue(true);
  const room = createStore<SignalRoomState>(() => ({
    status: 'started',
    userId: me,
    room: { code: 'ABC234', hostId: me, seed: 1, difficultyId: 'real', status: 'riding' },
    members: [me, peer].map((userId) => ({
      userId,
      nickname: userId,
      joinedAt: 0,
      isHost: userId === me,
    })),
    sendSignal,
    onSignal: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  }));
  const client = createHornClient(
    offline
      ? undefined
      : {
          getState: room.getState,
          subscribe: (listener) => {
            subscriptions++;
            const off = room.subscribe(listener);
            return () => {
              subscriptions--;
              off();
            };
          },
        },
    {
      now: () => now,
      randomUUID: () => `33333333-3333-4333-8333-${String(++serial).padStart(12, '0')}`,
      hidden: () => hidden,
    },
  );
  const play = vi.fn<(gain: number) => void>();
  const session: HornSession = { enabled: () => enabled, play, distanceTo: () => 10 };
  const receive = (id = ++serial) => {
    for (const listener of listeners)
      listener('horn', {
        id: `44444444-4444-4444-8444-${String(id).padStart(12, '0')}`,
        userId: peer,
      });
  };
  return {
    client,
    room,
    session,
    play,
    sendSignal,
    receive,
    subscriptions: () => [subscriptions, listeners.size],
    at: (value: number) => {
      now = value;
    },
    hide: (value: boolean) => {
      hidden = value;
    },
    enable: (value: boolean) => {
      enabled = value;
    },
  };
}

describe('World horn binding', () => {
  it('uses one listener across StrictMode cleanup/remount and ignores stale cleanup', async () => {
    const f = fixture();
    const off = f.client.attach(f.session);
    expect(f.subscriptions()).toEqual([1, 1]);
    off();
    off();
    expect(f.subscriptions()).toEqual([0, 0]);
    const dispose = f.client.attach(f.session);
    const latestPlay = vi.fn<(gain: number) => void>();
    const latestOff = f.client.attach({ ...f.session, play: latestPlay });
    dispose();
    expect(f.subscriptions()).toEqual([1, 1]);
    f.receive();
    expect(latestPlay).toHaveBeenCalledExactlyOnceWith(1);
    expect(f.play).not.toHaveBeenCalled();
    await expect(f.client.honk()).resolves.toBe('sent');
    latestOff();
    f.receive();
    expect(f.client.honk()).toBeUndefined();
    expect(latestPlay).toHaveBeenCalledTimes(2);
    expect(f.subscriptions()).toEqual([0, 0]);
  });

  it('keeps one local/group budget through lobby, leave, room/user change and remount', async () => {
    const f = fixture();
    let off = f.client.attach(f.session);
    f.room.setState({ status: 'lobby' });
    await expect(f.client.honk()).resolves.toBe('local');
    f.room.setState({ status: 'started' });
    await expect(f.client.honk()).resolves.toBe('sent');
    f.room.setState({ status: 'idle', room: undefined });
    await expect(f.client.honk()).resolves.toBe('local');
    expect(f.client.limitedUntil()).toBe(6000);
    off();
    off = f.client.attach(f.session);
    f.room.setState({
      status: 'started',
      userId: peer,
      room: {
        code: 'DEF234',
        hostId: peer,
        seed: 2,
        difficultyId: 'real',
        status: 'riding',
      },
    });
    await expect(f.client.honk()).resolves.toBe('rateLimited');
    expect(f.play).toHaveBeenCalledTimes(3);
    expect(f.sendSignal).toHaveBeenCalledOnce();
    f.at(6000);
    expect(f.client.limitedUntil()).toBe(0);
    await expect(f.client.honk()).resolves.toBe('sent');
    off();
  });

  it('offline mode has the same budget and contains playback failures', async () => {
    const f = fixture(true);
    const off = f.client.attach({
      ...f.session,
      play: () => {
        throw new Error('device lost');
      },
    });
    for (let i = 0; i < 3; i++) await expect(f.client.honk()).resolves.toBe('local');
    await expect(f.client.honk()).resolves.toBe('rateLimited');
    expect(f.sendSignal).not.toHaveBeenCalled();
    off();
  });

  it('paused receiver still hears horns; hidden receipts are discarded without replay', async () => {
    const f = fixture();
    const off = f.client.attach(f.session);
    f.enable(false);
    expect(f.client.honk()).toBeUndefined();
    f.receive();
    expect(f.play).toHaveBeenCalledExactlyOnceWith(1);
    f.hide(true);
    f.receive();
    f.enable(true);
    expect(f.client.honk()).toBeUndefined();
    f.hide(false);
    expect(f.play).toHaveBeenCalledOnce();
    f.receive();
    expect(f.play).toHaveBeenCalledTimes(2);
    off();
  });

  it('contains incoming playback exceptions and clears receipt IDs when changing room', () => {
    const f = fixture();
    f.play.mockImplementation(() => {
      throw new Error('audio failed');
    });
    const off = f.client.attach(f.session);
    expect(() => f.receive(7)).not.toThrow();
    f.room.setState({
      room: { code: 'DEF234', hostId: me, seed: 1, difficultyId: 'real', status: 'riding' },
    });
    expect(() => f.receive(7)).not.toThrow();
    expect(f.play).toHaveBeenCalledTimes(2);
    off();
  });
});
