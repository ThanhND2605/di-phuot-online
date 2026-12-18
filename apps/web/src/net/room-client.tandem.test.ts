import { afterEach, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import { createTandemSession, type RideSnapshot, type TandemRole } from '@phuot/shared';
import type { TandemStoreState } from './tandem-store';
import type { RoomHandlers, RoomTransport } from './room-transport';

interface TandemAccessor {
  getTandemStore(): StoreApi<TandemStoreState> | undefined;
}
function hasTandemAccessor(value: unknown): value is TandemAccessor {
  return (
    typeof value === 'object' &&
    value !== null &&
    'getTandemStore' in value &&
    typeof value.getTandemStore === 'function'
  );
}
const me = '11111111-1111-4111-8111-111111111111';
const partner = '22222222-2222-4222-8222-222222222222';
const room = {
  code: 'ABC234',
  hostId: me,
  difficultyId: 'real',
  seed: 1,
  status: 'lobby',
} as const;
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.doUnmock('./room-transport');
  vi.doUnmock('../lib/supabase');
  vi.resetModules();
});
async function setup() {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('window', { location: { search: '?net=local' } });
  const handlers: RoomHandlers[] = [];
  const sendRide = vi.fn<(snapshot: RideSnapshot) => Promise<void>>().mockResolvedValue(undefined);
  const transport: RoomTransport = {
    signIn: async () => me,
    createRoom: async () => room,
    getRoom: async () => room,
    startRoom: async () => ({ ...room, status: 'riding' }),
    joinChannel: async (_code, _member, listener) => {
      handlers.push(listener);
      return {
        leave: async () => {},
        sendStart: async () => {},
        sendRide,
        sendSignal: async () => {},
      };
    },
  };
  vi.doMock('./room-transport', async (importOriginal) => ({
    ...(await importOriginal<typeof import('./room-transport')>()),
    createLocalRoomTransport: () => transport,
  }));
  vi.doMock('../lib/supabase', () => ({ isSupabaseConfigured: () => false }));
  const client = await import('./room-client');
  const current = client.getRoomStore();
  if (!current) throw new Error('Expected configured local room store');
  cleanups.push(() => {
    void current.getState().leave();
  });
  if (!hasTandemAccessor(client)) throw new Error('Missing D4a-2 room-client.getTandemStore');
  const accessor = client;
  const tandem = () => {
    const store = accessor.getTandemStore();
    if (!store) throw new Error('Expected tandem store in active room');
    return store;
  };
  const pair = (role: TandemRole = 'driver') => {
    const store = tandem();
    store.setState({
      session: {
        ...createTandemSession(current.getState().userId ?? me),
        state: {
          kind: 'paired',
          role,
          partnerId: partner,
          epoch: 4,
          partnerConnected: true,
          partnerLastSeenMs: Date.now(),
        },
      },
    });
    return store;
  };
  return { client, accessor, current, tandem, pair, sendRide, handlers };
}
it('returns undefined in idle/busy or without identity and creates one singleton in lobby', async () => {
  const h = await setup();
  expect(h.accessor.getTandemStore()).toBeUndefined();
  h.current.setState({ status: 'busy' });
  expect(h.accessor.getTandemStore()).toBeUndefined();
  h.current.setState({ status: 'lobby', room, userId: undefined });
  expect(h.accessor.getTandemStore()).toBeUndefined();
  h.current.setState({ status: 'lobby', room, userId: me });
  const first = h.tandem();
  expect(h.tandem()).toBe(first);
  expect(first.getState().session).toEqual(createTandemSession(me));
});
it('keeps the lobby pair and pending session through start and shares it with GroupRideSync', async () => {
  const h = await setup();
  await h.current.getState().create('Minh', 'real');
  const store = h.pair();
  const session = store.getState().session;
  expect(h.client.getGroupRideSync()).toBeUndefined();
  await h.current.getState().start();
  expect(h.current.getState().status).toBe('started');
  expect(h.tandem()).toBe(store);
  expect(h.tandem().getState().session).toBe(session);
  const sync = h.client.getGroupRideSync();
  if (!sync) throw new Error('Expected started GroupRideSync');
  expect(h.client.getGroupRideSync()).toBe(sync);
  sync.tick({ distM: 12, lateralM: 0, speedMps: 0, leanRad: 0 }, false);
  expect(h.sendRide).toHaveBeenCalledExactlyOnceWith({
    userId: me,
    seq: 0,
    distM: 12,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
    passengerId: partner,
    tandemEpoch: 4,
  });
});
it('creates tandem directly in started rooms and passenger sync uses heartbeat with live bridge roles', async () => {
  const h = await setup();
  await h.current.getState().create('Minh', 'real');
  h.current.setState({ status: 'started', room: { ...room, status: 'riding' } });
  h.pair('passenger');
  const sync = h.client.getGroupRideSync();
  if (!sync) throw new Error('Expected sync');
  sync.tick({ distM: 12, lateralM: 0, speedMps: 0, leanRad: 0 }, false);
  vi.advanceTimersByTime(200);
  sync.tick({ distM: 120, lateralM: 1, speedMps: 10, leanRad: 0.1 }, false);
  expect(h.sendRide).toHaveBeenCalledTimes(1);
  expect(h.sendRide.mock.calls[0]?.[0]).toEqual({
    userId: me,
    seq: 0,
    distM: 12,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
    tandemEpoch: 4,
  });
  h.pair('driver');
  vi.advanceTimersByTime(200);
  sync.tick({ distM: 130, lateralM: 1, speedMps: 10, leanRad: 0.1 }, false);
  expect(h.sendRide).toHaveBeenCalledTimes(2);
  expect(h.sendRide.mock.calls[1]?.[0]).toMatchObject({ passengerId: partner, tandemEpoch: 4 });
});
it('sync forwards partner snapshots to the same lobby-created tandem store', async () => {
  const h = await setup();
  await h.current.getState().create('Minh', 'real');
  const store = h.pair('passenger');
  const note = vi.spyOn(store.getState(), 'notePartnerSnapshot');
  await h.current.getState().start();
  const channel = h.handlers[0];
  if (!channel) throw new Error('Expected channel');
  channel.onMembers(
    [me, partner].map((userId) => ({
      userId,
      nickname: userId,
      joinedAt: 0,
      isHost: userId === me,
    })),
  );
  h.client.getGroupRideSync();
  channel.onRide?.({
    userId: partner,
    seq: 0,
    distM: 10,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
    passengerId: me,
    tandemEpoch: 5,
  });
  expect(note).toHaveBeenCalledExactlyOnceWith({
    userId: partner,
    passengerId: me,
    tandemEpoch: 5,
  });
  expect(store.getState().session.state).toMatchObject({ kind: 'paired', epoch: 5 });
});
it.each(['room', 'user'] as const)(
  'disposes and replaces tandem on %s changes, even before another accessor call',
  async (change) => {
    const h = await setup();
    await h.current.getState().create('Minh', 'real');
    const first = h.pair();
    const dispose = vi.spyOn(first.getState(), 'dispose');
    h.current.setState(
      change === 'room' ? { room: { ...room, code: 'DEF234' } } : { userId: partner },
    );
    expect(dispose).toHaveBeenCalledTimes(1);
    const next = h.tandem();
    expect(next).not.toBe(first);
    expect(h.tandem()).toBe(next);
    expect(next.getState().session).toEqual(createTandemSession(change === 'user' ? partner : me));
    expect(dispose).toHaveBeenCalledTimes(1);
  },
);
it('idle disposes without polling, removes effects/timer and never revives the old pair', async () => {
  const h = await setup();
  await h.current.getState().create('Minh', 'real');
  const first = h.pair();
  const dispose = vi.spyOn(first.getState(), 'dispose');
  const session = first.getState().session;
  await h.current.getState().leave();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(h.accessor.getTandemStore()).toBeUndefined();
  vi.advanceTimersByTime(31000);
  first.getState().dispatch({ type: 'unpair' });
  expect(first.getState().session).toBe(session);
  await h.current.getState().create('Minh', 'real');
  expect(h.tandem()).not.toBe(first);
  expect(h.tandem().getState().session).toEqual(createTandemSession(me));
});
