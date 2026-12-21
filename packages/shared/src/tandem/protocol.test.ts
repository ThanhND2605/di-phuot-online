import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import * as shared from '../index.ts';
import type { BikeShare } from './tandem.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const share: BikeShare = {
  fuelL: 2,
  bike: { tyre: 80, brake: 81, chain: 82, oil: 83 },
  faults: [],
};
const pos = { segmentId: 'ha-giang', distM: 20, dir: -1, lateralM: -0.2 };
type State =
  | { kind: 'solo'; status: 'riding' | 'rented' }
  | { kind: 'stranded'; status: 'walking' | 'waiting-support' | 'support-ride' }
  | {
      kind: 'paired';
      partnerId: string;
      role: 'driver' | 'passenger';
      epoch: number;
      partnerConnected: boolean;
      partnerLastSeenMs: number;
    };
interface Saved {
  status: 'riding' | 'rented' | 'walking' | 'waiting-support' | 'support-ride';
  partnerId?: string;
  role?: 'driver' | 'passenger';
  epoch?: number;
}
interface Api {
  TANDEM_PROTOCOL: object;
  TANDEM_EMOTES: readonly string[];
  TANDEM_DIRECTIONS: readonly string[];
  TandemMessageSchema: z.ZodType;
  parseTandemMessage(data: unknown): object | null;
  shouldSendBikeState(
    last: { atMs: number; share: BikeShare } | null,
    nowMs: number,
    share: BikeShare,
  ): boolean;
  resolveDriverConflict(input: {
    meId: string;
    myEpoch: number;
    peerId: string;
    peerEpoch: number;
  }): 'keep' | 'yield';
  resolveRejoin(
    saved: State,
    me: string,
    partner: { userId: string; passengerId?: string; tandemEpoch?: number } | null,
    nowMs: number,
  ): State;
  tandemToSave(state: State): Saved;
  tandemFromSave(save: Saved | undefined, nowMs: number): State;
}
function isApi(value: object): value is Api {
  return (
    'TandemMessageSchema' in value &&
    value.TandemMessageSchema instanceof z.ZodType &&
    [
      'parseTandemMessage',
      'shouldSendBikeState',
      'resolveDriverConflict',
      'resolveRejoin',
      'tandemToSave',
      'tandemFromSave',
    ].every((key) => key in value && typeof Reflect.get(value, key) === 'function') &&
    'TANDEM_PROTOCOL' in value &&
    'TANDEM_EMOTES' in value &&
    'TANDEM_DIRECTIONS' in value
  );
}
function api(): Api {
  if (!isApi(shared)) throw new Error('Missing T31 D3 protocol exports');
  return shared;
}
const base = { v: 1, id: 'm1', from: A, to: B };
const messages = [
  { ...base, type: 'invite', driverId: A },
  { ...base, type: 'invite', driverId: B },
  { ...base, type: 'invite-reply', replyTo: 'req', accept: true },
  { ...base, type: 'unpair' },
  { ...base, type: 'bike-choice', bikeId: 'wave-alpha' },
  { ...base, type: 'swap-request' },
  { ...base, type: 'swap-reply', replyTo: 'req', accept: false },
  { ...base, type: 'handover', epoch: 0, share, pos },
  { ...base, type: 'dismount', epoch: 1, share, pos },
  { ...base, type: 'dismount', epoch: 0 },
  { ...base, type: 'board-offer' },
  { ...base, type: 'board-reply', replyTo: 'req', accept: true },
  ...['left', 'straight', 'right'].map((dir) => ({ ...base, type: 'direction', dir })),
  ...['wave', 'cheer', 'heart', 'laugh'].map((emote) => ({
    v: 1,
    id: 'm1',
    from: A,
    type: 'emote',
    emote,
  })),
  { ...base, type: 'bike-state', epoch: 2, share },
];
const paired: State = {
  kind: 'paired',
  partnerId: B,
  role: 'driver',
  epoch: 3,
  partnerConnected: true,
  partnerLastSeenMs: 10,
};

describe('T31 D3 protocol acceptance', () => {
  it('exports exact protocol constants and ordered vocabularies', () => {
    expect(api().TANDEM_PROTOCOL).toEqual({
      requestTtlMs: 30000,
      driverTimeoutMs: 10000,
      bikeStateMinIntervalMs: 1000,
      bikeStateHeartbeatMs: 5000,
      bikeStateFuelDeltaL: 0.05,
    });
    expect(api().TANDEM_EMOTES).toEqual(['wave', 'cheer', 'heart', 'laugh']);
    expect(api().TANDEM_DIRECTIONS).toEqual(['left', 'straight', 'right']);
  });
  it.each(messages)('preserves valid message %j', (message) => {
    expect(api().TandemMessageSchema.parse(message)).toEqual(message);
    expect(api().parseTandemMessage(message)).toEqual(message);
  });
  it.each(messages)('makes message objects strict: %j', (message) => {
    expect(() => api().TandemMessageSchema.parse({ ...message, extra: 1 })).toThrow(z.ZodError);
    expect(api().parseTandemMessage({ ...message, extra: 1 })).toBeNull();
  });
  const invalid: unknown[] = [
    null,
    [],
    {},
    { ...base, type: 'unknown' },
    ...[
      { v: 2 },
      { id: '' },
      { id: 'x'.repeat(65) },
      { from: 'bad' },
      { to: 'bad' },
      { driverId: C },
    ].map((fields) => ({ ...base, type: 'invite', driverId: A, ...fields })),
    { ...base, type: 'emote', emote: 'wave' },
    { v: 1, id: 'e', from: A, type: 'emote', emote: 'dance' },
    { ...base, type: 'direction', dir: 'back' },
    { ...base, type: 'bike-choice', bikeId: 'Wave Alpha' },
    ...['', 'x'.repeat(65)].map((replyTo) => ({
      ...base,
      type: 'swap-reply',
      replyTo,
      accept: true,
    })),
    { ...base, type: 'invite-reply', replyTo: 'req', accept: 1 },
    ...[-1, 0.5, Infinity, NaN].map((epoch) => ({ ...base, type: 'bike-state', epoch, share })),
    ...[-0.01, shared.SIM_CONSTANTS.tankL + 0.01, Infinity, NaN].map((fuelL) => ({
      ...base,
      type: 'bike-state',
      epoch: 0,
      share: { ...share, fuelL },
    })),
    ...['tyre', 'brake', 'chain', 'oil'].flatMap((part) =>
      [-1, 101, Infinity, NaN].map((value) => ({
        ...base,
        type: 'bike-state',
        epoch: 0,
        share: { ...share, bike: { ...share.bike, [part]: value } },
      })),
    ),
    ...[['flatTyre', 'flatTyre'], ['unknown']].map((faults) => ({
      ...base,
      type: 'bike-state',
      epoch: 0,
      share: { ...share, faults },
    })),
    { ...base, type: 'bike-state', epoch: 0, share: { ...share, extra: 1 } },
    {
      ...base,
      type: 'bike-state',
      epoch: 0,
      share: { ...share, bike: { ...share.bike, extra: 1 } },
    },
    ...[
      { segmentId: 'Bad slug' },
      { distM: -1 },
      { distM: Infinity },
      { dir: 0 },
      { lateralM: Infinity },
      { lateralM: NaN },
      { extra: 1 },
    ].map((fields) => ({ ...base, type: 'handover', epoch: 0, share, pos: { ...pos, ...fields } })),
    { ...base, type: 'dismount', epoch: 0, share },
    { ...base, type: 'dismount', epoch: 0, pos },
  ];
  it.each(invalid)('rejects malformed message %j without throwing from parser', (value) => {
    expect(() => api().TandemMessageSchema.parse(value)).toThrow(z.ZodError);
    expect(api().parseTandemMessage(value)).toBeNull();
  });
  it.each([0, shared.SIM_CONSTANTS.tankL])(
    'accepts tank boundary %s and all four unique faults',
    (fuelL) => {
      const message = {
        ...base,
        type: 'bike-state',
        epoch: 0,
        share: {
          fuelL,
          bike: { tyre: 0, brake: 100, chain: 0, oil: 100 },
          faults: ['flatTyre', 'brakeFade', 'brokenChain', 'overheat'],
        },
      };
      expect(api().parseTandemMessage(message)).toEqual(message);
    },
  );
  it('never throws for arbitrary parser input', () => {
    const protocol = api();
    fc.assert(
      fc.property(fc.anything(), (value) => {
        const parsed = protocol.parseTandemMessage(value);
        expect(parsed === null || protocol.TandemMessageSchema.safeParse(parsed).success).toBe(
          true,
        );
      }),
    );
  });
  it('sends initial state immediately', () =>
    expect(api().shouldSendBikeState(null, 0, share)).toBe(true));
  it.each([
    [999, { ...share, fuelL: 0 }, false],
    [1000, share, false],
    [4999, share, false],
    [5000, share, true],
    [1000, { ...share, fuelL: 1.9375 }, true],
    [1000, { ...share, fuelL: 2.0625 }, true],
    [1000, { ...share, fuelL: 2.04 }, false],
    [1000, { ...share, faults: ['flatTyre'] }, true],
    ...(['tyre', 'brake', 'chain', 'oil'] as const).flatMap((part) => [
      [1000, { ...share, bike: { ...share.bike, [part]: share.bike[part] + 1 } }, true] as const,
      [
        1000,
        { ...share, bike: { ...share.bike, [part]: share.bike[part] - 0.99 } },
        false,
      ] as const,
    ]),
  ] as const)('bike state throttle at %s ms with %j → %s', (nowMs, current, expected) => {
    expect(
      api().shouldSendBikeState({ atMs: 0, share }, nowMs, {
        ...current,
        faults: [...current.faults],
      } as BikeShare),
    ).toBe(expected);
  });
  it.each([
    [0, 1, 'yield'],
    [2, 1, 'keep'],
    [1, 1, 'keep'],
  ] as const)('resolves epochs %s/%s', (myEpoch, peerEpoch, expected) => {
    expect(api().resolveDriverConflict({ meId: A, peerId: B, myEpoch, peerEpoch })).toBe(expected);
    expect(
      api().resolveDriverConflict({ meId: B, peerId: A, myEpoch: peerEpoch, peerEpoch: myEpoch }),
    ).toBe(expected === 'keep' ? 'yield' : 'keep');
  });
  it.each([null, { userId: C, passengerId: A }])(
    'marks absent or mismatched saved partner disconnected: %j',
    (partner) => {
      expect(api().resolveRejoin(paired, A, partner, 50)).toEqual({
        ...paired,
        partnerConnected: false,
      });
    },
  );
  it.each([undefined, 8])('rejoin always sits behind present partner, epoch %s', (tandemEpoch) => {
    expect(api().resolveRejoin(paired, A, { userId: B, passengerId: A, tandemEpoch }, 50)).toEqual({
      ...paired,
      role: 'passenger',
      epoch: tandemEpoch ?? 3,
      partnerConnected: true,
      partnerLastSeenMs: 50,
    });
  });
  it.each([undefined, C])('rejoin strands a player no longer carried: %s', (passengerId) => {
    expect(api().resolveRejoin(paired, A, { userId: B, passengerId }, 50)).toEqual({
      kind: 'stranded',
      status: 'walking',
    });
  });
  it.each<State>([
    { kind: 'solo', status: 'riding' },
    { kind: 'solo', status: 'rented' },
    { kind: 'stranded', status: 'walking' },
    { kind: 'stranded', status: 'waiting-support' },
    { kind: 'stranded', status: 'support-ride' },
    paired,
    { ...paired, role: 'passenger', partnerConnected: false },
  ])('saves and restores %j', (state) => {
    const saved =
      state.kind === 'paired'
        ? { status: 'riding', partnerId: B, role: state.role, epoch: state.epoch }
        : { status: state.status };
    expect(api().tandemToSave(state)).toEqual(saved);
    expect(api().tandemFromSave(api().tandemToSave(state), 70)).toEqual(
      state.kind === 'paired'
        ? { ...state, partnerConnected: false, partnerLastSeenMs: 70 }
        : state,
    );
    if (state.kind !== 'paired')
      expect(api().resolveRejoin(state, A, { userId: B, passengerId: A }, 70)).toBe(state);
  });
  it('restores absent legacy tandem as solo riding', () =>
    expect(api().tandemFromSave(undefined, 70)).toEqual({ kind: 'solo', status: 'riding' }));
});

it.each(messages)('requires every mandatory field in message %j', (message) => {
  for (const key of Object.keys(message)) {
    if (message.type === 'dismount' && (key === 'share' || key === 'pos')) continue;
    const incomplete = Object.fromEntries(
      Object.entries(message).filter(([field]) => field !== key),
    );
    expect(api().parseTandemMessage(incomplete)).toBeNull();
    expect(() => api().TandemMessageSchema.parse(incomplete)).toThrow(z.ZodError);
  }
});
it('uses inclusive exact fuel delta boundary with zero baseline', () => {
  const last = { atMs: 0, share: { ...share, fuelL: 0 } };
  expect(api().shouldSendBikeState(last, 1000, { ...share, fuelL: 0.05 })).toBe(true);
  expect(api().shouldSendBikeState(last, 1000, { ...share, fuelL: 0.049 })).toBe(false);
});
it('fault removal sends bike state after minimum interval', () => {
  expect(
    api().shouldSendBikeState({ atMs: 0, share: { ...share, faults: ['overheat'] } }, 1000, share),
  ).toBe(true);
});
it.each([1, 64])('accepts message id length boundary %s', (length) => {
  const message = { ...base, id: 'x'.repeat(length), type: 'invite', driverId: A };
  expect(api().parseTandemMessage(message)).toEqual(message);
});
