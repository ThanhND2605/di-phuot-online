import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import type { Room } from '@phuot/shared';
import { createRoomStore, type RoomStoreState } from './room-store';
import {
  RoomTransportError,
  type RoomChannel,
  type RoomHandlers,
  type RoomTransport,
} from './room-transport';

type Kind = 'chat' | 'photo' | 'pose';
interface SignalState extends RoomStoreState {
  sendSignal(kind: Kind, data: unknown): Promise<boolean>;
  onSignal(listener: (kind: Kind, data: unknown) => void): () => void;
}
interface SignalHandlers extends RoomHandlers {
  onSignal(kind: Kind, data: unknown): void;
}
const hostId = '00000000-0000-4000-8000-000000000001';
const room: Room = { code: 'ABC234', hostId, difficultyId: 'real', seed: 777, status: 'lobby' };
const data = { id: '00000000-0000-4000-8000-000000000002', userId: hostId, text: 'hi' };
function setup(supported = true) {
  const sendSignal = vi
    .fn<(kind: Kind, data: unknown) => Promise<void>>()
    .mockResolvedValue(undefined);
  const channel: RoomChannel = {
    leave: vi.fn(async () => {}),
    sendStart: vi.fn(async () => {}),
    ...(supported ? { sendSignal } : {}),
  };
  const handlers: SignalHandlers[] = [];
  const transport = {
    signIn: vi.fn(async () => hostId),
    createRoom: vi.fn(async () => room),
    getRoom: vi.fn(async (code: string) => ({ ...room, code })),
    startRoom: vi.fn(async (): Promise<Room> => ({ ...room, status: 'riding' })),
    joinChannel: vi.fn<RoomTransport['joinChannel']>(async (_code, _me, h) => {
      handlers.push(h as SignalHandlers);
      return channel;
    }),
  } satisfies RoomTransport;
  const store = createRoomStore(transport, () => 1000) as StoreApi<SignalState>;
  return { store, sendSignal, handlers };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('room-store signals (§3.1)', () => {
  it.each(['lobby', 'started'] as const)('sends in %s and preserves data', async (status) => {
    const { store, sendSignal } = setup();
    await store.getState().create('Minh', 'real');
    try {
      if (status === 'started') await store.getState().start();
      expect(store.getState().status).toBe(status);
      expect(await store.getState().sendSignal('chat', data)).toBe(true);
      expect(sendSignal).toHaveBeenCalledExactlyOnceWith('chat', data);
      expect(sendSignal.mock.lastCall?.[1]).toBe(data);
    } finally {
      await store.getState().leave();
    }
  });
  it.each(['idle', 'busy'] as const)('returns false in %s without sending', async (status) => {
    const { store, sendSignal } = setup();
    if (status === 'busy') {
      await store.getState().create('Minh', 'real');
      store.setState({ status });
    }
    try {
      expect(await store.getState().sendSignal('photo', data)).toBe(false);
      expect(sendSignal).not.toHaveBeenCalled();
    } finally {
      if (status === 'busy') store.setState({ status: 'lobby' });
      await store.getState().leave();
    }
  });
  it('returns false for an unsupported channel', async () => {
    const { store } = setup(false);
    await store.getState().create('Minh', 'real');
    try {
      expect(await store.getState().sendSignal('chat', data)).toBe(false);
    } finally {
      await store.getState().leave();
    }
  });
  it('returns false on rejection without setting a UI error', async () => {
    const { store, sendSignal } = setup();
    await store.getState().create('Minh', 'real');
    try {
      sendSignal.mockRejectedValueOnce(new RoomTransportError('network'));
      expect(await store.getState().sendSignal('chat', data)).toBe(false);
      expect(store.getState().error).toBeUndefined();
    } finally {
      await store.getState().leave();
    }
  });
  it('forwards kind and data and stops after unsubscribe', async () => {
    const { store, handlers } = setup();
    await store.getState().create('Minh', 'real');
    try {
      const listener = vi.fn();
      const off = store.getState().onSignal(listener);
      for (const kind of ['chat', 'photo', 'pose'] as const) handlers[0]!.onSignal(kind, data);
      expect(listener.mock.calls).toEqual([
        ['chat', data],
        ['photo', data],
        ['pose', data],
      ]);
      expect(listener.mock.calls[0]?.[1]).toBe(data);
      off();
      handlers[0]!.onSignal('chat', data);
      expect(listener).toHaveBeenCalledTimes(3);
    } finally {
      await store.getState().leave();
    }
  });
  it('rejects stale channel callbacks after leave and entry into a new room', async () => {
    const { store, handlers } = setup();
    await store.getState().create('Minh', 'real');
    const old = handlers[0]!;
    const listener = vi.fn();
    store.getState().onSignal(listener);
    await store.getState().leave();
    old.onSignal('chat', data);
    expect(listener).not.toHaveBeenCalled();
    await store.getState().join('Minh', 'XYZ234');
    try {
      expect(store.getState().room?.code).toBe('XYZ234');
      const fresh = vi.fn();
      store.getState().onSignal(fresh);
      old.onSignal('chat', data);
      expect(fresh).not.toHaveBeenCalled();
      handlers[1]!.onSignal('photo', data);
      expect(fresh).toHaveBeenCalledExactlyOnceWith('photo', data);
    } finally {
      await store.getState().leave();
    }
  });
});
