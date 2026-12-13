import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as shared from '../index.ts';
import type { BikeShare, TandemRole } from './tandem.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
interface Pos {
  segmentId: string;
  distM: number;
  dir: 1 | -1;
  lateralM: number;
}
type State =
  | { kind: 'solo'; status: 'riding' | 'rented' }
  | { kind: 'stranded'; status: 'walking' | 'waiting-support' | 'support-ride' }
  | {
      kind: 'paired';
      partnerId: string;
      role: TandemRole;
      epoch: number;
      partnerConnected: boolean;
      partnerLastSeenMs: number;
    };
interface Pending {
  type: 'invite' | 'swap' | 'board';
  id: string;
  peerId: string;
  atMs: number;
  driverId?: string;
}
interface Session {
  me: string;
  state: State;
  outgoing: Pending | null;
  incoming: Pending | null;
}
interface Ctx {
  nowMs: number;
  phase: 'lobby' | 'riding';
  speedMps: number;
  busy: boolean;
  share: BikeShare | null;
  pos: Pos | null;
}
type Directed = { v: 1; id: string; from: string; to: string };
type Message =
  | (Directed &
      (
        | { type: 'invite'; driverId: string }
        | { type: 'invite-reply' | 'swap-reply' | 'board-reply'; replyTo: string; accept: boolean }
        | { type: 'unpair' | 'swap-request' | 'board-offer' }
        | { type: 'handover'; epoch: number; share: BikeShare; pos: Pos }
        | { type: 'dismount'; epoch: number; share?: BikeShare; pos?: Pos }
        | { type: 'direction'; dir: 'left' | 'straight' | 'right' }
        | { type: 'bike-state'; epoch: number; share: BikeShare }
      ))
  | { v: 1; id: string; from: string; type: 'emote'; emote: 'wave' | 'cheer' | 'heart' | 'laugh' };
type Action =
  | { type: 'invite'; to: string; driverId: string; id: string }
  | { type: 'reply'; accept: boolean; id: string }
  | { type: 'unpair' | 'request-swap' | 'dismount'; id: string }
  | { type: 'offer-board'; to: string; id: string; distanceM: number; peerBusy: boolean }
  | { type: 'call-support' | 'support-arrived' | 'rent' | 'tick' | 'partner-seen' }
  | { type: 'receive'; message: Message }
  | { type: 'partner-driving'; epoch: number }
  | { type: 'direction'; dir: 'left' | 'straight' | 'right'; id: string }
  | { type: 'emote'; emote: 'wave' | 'cheer' | 'heart' | 'laugh'; id: string };
type Effect =
  | { type: 'paired'; partnerId: string; role: TandemRole }
  | { type: 'unpaired' | 'stranded' }
  | { type: 'become-driver'; share: BikeShare | null; pos: Pos | null }
  | { type: 'become-passenger'; driverId: string }
  | { type: 'request'; kind: 'invite' | 'swap' | 'board'; from: string }
  | { type: 'declined'; kind: 'invite' | 'swap' | 'board' }
  | { type: 'direction'; dir: string; from: string }
  | { type: 'emote'; emote: string; from: string }
  | { type: 'bike-state'; share: BikeShare };
interface Result {
  session: Session;
  send: Message[];
  effects: Effect[];
}
interface Api {
  createTandemSession(me: string): Session;
  reduceTandem(session: Session, action: Action, ctx: Ctx): Result;
}
function isApi(value: object): value is Api {
  return (
    'createTandemSession' in value &&
    typeof value.createTandemSession === 'function' &&
    'reduceTandem' in value &&
    typeof value.reduceTandem === 'function'
  );
}
function api(): Api {
  if (!isApi(shared)) throw new Error('Missing T31 D3 reducer exports');
  return shared;
}
const share: BikeShare = {
  fuelL: 2,
  bike: { tyre: 80, brake: 70, chain: 60, oil: 90 },
  faults: ['flatTyre'],
};
const pos: Pos = { segmentId: 'main-road', distM: 42, dir: -1, lateralM: -0.2 };
const ctx: Ctx = { nowMs: 100, phase: 'lobby', speedMps: 0, busy: false, share, pos };
function solo(me = A): Session {
  return { me, state: { kind: 'solo', status: 'riding' }, outgoing: null, incoming: null };
}
function pair(me = A, role: TandemRole = 'driver', epoch = 0): Session {
  return {
    ...solo(me),
    state: {
      kind: 'paired',
      partnerId: me === A ? B : A,
      role,
      epoch,
      partnerConnected: true,
      partnerLastSeenMs: 0,
    },
  };
}
function stranded(status: 'walking' | 'waiting-support' | 'support-ride' = 'walking'): Session {
  return { ...solo(), state: { kind: 'stranded', status } };
}
function envelope(from = B, to = A): Directed {
  return { v: 1, id: 'wire', from, to };
}
function run(session: Session, action: Action, overrides: Partial<Ctx> = {}): Result {
  const before = {
    ...session,
    state: { ...session.state },
    outgoing: session.outgoing === null ? null : { ...session.outgoing },
    incoming: session.incoming === null ? null : { ...session.incoming },
  };
  const driving =
    session.state.kind === 'solo' ||
    (session.state.kind === 'paired' && session.state.role === 'driver');
  const context = {
    ...ctx,
    share: driving ? share : null,
    pos: driving ? pos : null,
    ...overrides,
  };
  const contextBefore = {
    ...context,
    share:
      context.share === null
        ? null
        : { ...context.share, bike: { ...context.share.bike }, faults: [...context.share.faults] },
    pos: context.pos === null ? null : { ...context.pos },
  };
  const result = api().reduceTandem(session, action, context);
  expect(session).toEqual(before);
  expect(context).toEqual(contextBefore);
  return result;
}
function ignored(session: Session, action: Action, overrides: Partial<Ctx> = {}): void {
  const result = run(session, action, overrides);
  expect(result.session).toBe(session);
  expect(result.send).toEqual([]);
  expect(result.effects).toEqual([]);
}
function receive(session: Session, message: Message, overrides: Partial<Ctx> = {}): Result {
  return run(session, { type: 'receive', message }, overrides);
}
function pending(type: Pending['type'], incoming = false, session = pair()): Session {
  return {
    ...session,
    [incoming ? 'incoming' : 'outgoing']: {
      type,
      id: 'req',
      peerId: B,
      atMs: 0,
      ...(type === 'invite' ? { driverId: A } : {}),
    },
  };
}
function pairedState(role: TandemRole, epoch = 0, partnerId = B): State {
  return { kind: 'paired', partnerId, role, epoch, partnerConnected: true, partnerLastSeenMs: 100 };
}

describe('T31 D3 pair reducer acceptance', () => {
  it('creates solo riding without pending requests', () =>
    expect(api().createTandemSession(A)).toEqual(solo()));
  it.each([A, B])('4a sends lobby invite with selected driver %s', (driverId) => {
    const result = run(solo(), { type: 'invite', to: B, driverId, id: 'req' });
    expect(result.send).toEqual([{ v: 1, id: 'req', from: A, to: B, type: 'invite', driverId }]);
    expect(result.session.outgoing).toEqual({
      type: 'invite',
      id: 'req',
      peerId: B,
      atMs: 100,
      driverId,
    });
    expect(result.session.state).toEqual(solo().state);
  });
  it('4a receives lobby invite and requests consent', () => {
    const result = receive(solo(), { ...envelope(), type: 'invite', driverId: B });
    expect(result.session.incoming).toEqual({
      type: 'invite',
      id: 'wire',
      peerId: B,
      atMs: 100,
      driverId: B,
    });
    expect(result.effects).toEqual([{ type: 'request', kind: 'invite', from: B }]);
    expect(result.send).toEqual([]);
  });
  it('4a declines invite automatically when already paired', () => {
    const result = receive(pair(), { ...envelope(C), type: 'invite', driverId: C });
    expect(result.session.state).toEqual(pair().state);
    expect(result.send).toEqual([
      expect.objectContaining({
        v: 1,
        id: expect.stringMatching(/^.{1,64}$/),
        from: A,
        to: C,
        type: 'invite-reply',
        replyTo: 'wire',
        accept: false,
      }),
    ]);
  });
  it('4a ignores invite actions outside solo lobby or while outgoing', () => {
    const action: Action = { type: 'invite', to: B, driverId: A, id: 'req' };
    ignored(pair(), action);
    ignored(solo(), action, { phase: 'riding' });
    ignored(pending('invite', false, solo()), action);
    ignored(
      solo(),
      { type: 'receive', message: { ...envelope(), type: 'invite', driverId: A } },
      { phase: 'riding' },
    );
  });
  it.each([A, B])('4b accepts incoming invite and pairs, driver %s', (driverId) => {
    const session = {
      ...solo(),
      incoming: { type: 'invite' as const, id: 'req', peerId: B, atMs: 0, driverId },
    };
    const result = run(session, { type: 'reply', accept: true, id: 'answer' });
    const role = driverId === A ? 'driver' : 'passenger';
    expect(result.session.state).toEqual(pairedState(role));
    expect(result.session.incoming).toBeNull();
    expect(result.send).toEqual([
      { v: 1, id: 'answer', from: A, to: B, type: 'invite-reply', replyTo: 'req', accept: true },
    ]);
    expect(result.effects).toContainEqual({ type: 'paired', partnerId: B, role });
    const inviter = {
      ...solo(B),
      outgoing: { type: 'invite' as const, id: 'req', peerId: A, atMs: 0, driverId },
    };
    const message = result.send[0];
    if (message === undefined) throw new Error('Missing invite reply');
    const peer = receive(inviter, message);
    expect(peer.session.state).toEqual(
      pairedState(role === 'driver' ? 'passenger' : 'driver', 0, A),
    );
    expect(peer.session.outgoing).toBeNull();
    expect(peer.effects).toContainEqual({
      type: 'paired',
      partnerId: A,
      role: role === 'driver' ? 'passenger' : 'driver',
    });
  });
  it('4b declines invitation at both ends', () => {
    const reply = run(pending('invite', true, solo()), {
      type: 'reply',
      accept: false,
      id: 'answer',
    });
    expect(reply.session.incoming).toBeNull();
    expect(reply.send).toEqual([
      { v: 1, id: 'answer', from: A, to: B, type: 'invite-reply', replyTo: 'req', accept: false },
    ]);
    const result = receive(pending('invite', false, solo()), {
      ...envelope(),
      type: 'invite-reply',
      replyTo: 'req',
      accept: false,
    });
    expect(result.effects).toEqual([{ type: 'declined', kind: 'invite' }]);
    expect(result.session.outgoing).toBeNull();
  });
  it('4b ignores unmatched, foreign and expired replies, including no incoming', () => {
    const session = pending('invite', false, solo());
    for (const fields of [{ replyTo: 'wrong' }, { from: C }])
      ignored(session, {
        type: 'receive',
        message: { ...envelope(), type: 'invite-reply', replyTo: 'req', accept: true, ...fields },
      });
    ignored(
      session,
      {
        type: 'receive',
        message: { ...envelope(), type: 'invite-reply', replyTo: 'req', accept: true },
      },
      { nowMs: 30001 },
    );
    ignored(solo(), { type: 'reply', accept: true, id: 'answer' });
  });
  it('4b accepts reply at exactly TTL', () =>
    expect(
      receive(
        pending('invite', false, solo()),
        { ...envelope(), type: 'invite-reply', replyTo: 'req', accept: true },
        { nowMs: 30000 },
      ).session.state.kind,
    ).toBe('paired'));
  it('4c unpairs in lobby locally and remotely', () => {
    const result = run(pair(), { type: 'unpair', id: 'u' });
    expect(result.session.state).toEqual(solo().state);
    expect(result.send).toEqual([{ v: 1, id: 'u', from: A, to: B, type: 'unpair' }]);
    const message = result.send[0];
    if (message === undefined) throw new Error('Missing unpair');
    const peer = receive(pair(B, 'passenger'), message);
    expect(peer.session.state).toEqual(solo().state);
    expect(peer.effects).toEqual([{ type: 'unpaired' }]);
  });
  it('4c ignores unpair in ride and without partner', () => {
    ignored(pair(), { type: 'unpair', id: 'u' }, { phase: 'riding' });
    ignored(solo(), { type: 'unpair', id: 'u' });
    ignored(
      pair(),
      { type: 'receive', message: { ...envelope(), type: 'unpair' } },
      { phase: 'riding' },
    );
  });
  it('4d sends and receives swap requests', () => {
    const result = run(pair(), { type: 'request-swap', id: 'req' });
    expect(result.send).toEqual([{ v: 1, id: 'req', from: A, to: B, type: 'swap-request' }]);
    expect(result.session.outgoing).toEqual({ type: 'swap', id: 'req', peerId: B, atMs: 100 });
    const incoming = receive(pair(), { ...envelope(), type: 'swap-request' });
    expect(incoming.session.incoming).toEqual({ type: 'swap', id: 'wire', peerId: B, atMs: 100 });
    expect(incoming.effects).toEqual([{ type: 'request', kind: 'swap', from: B }]);
  });
  it.each(['incoming', 'outgoing'] as const)('4d driver hands over after %s consent', (source) => {
    const session = pending('swap', source === 'incoming');
    const result =
      source === 'incoming'
        ? run(session, { type: 'reply', accept: true, id: 'answer' })
        : receive(session, { ...envelope(), type: 'swap-reply', replyTo: 'req', accept: true });
    expect(result.session.state).toMatchObject({ role: 'passenger', epoch: 1 });
    expect(result.effects).toContainEqual({ type: 'become-passenger', driverId: B });
    if (source === 'incoming')
      expect(result.send[0]).toEqual({
        v: 1,
        id: 'answer',
        from: A,
        to: B,
        type: 'swap-reply',
        replyTo: 'req',
        accept: true,
      });
    expect(result.send.at(-1)).toEqual(
      expect.objectContaining({
        v: 1,
        id: expect.stringMatching(/^.{1,64}$/),
        from: A,
        to: B,
        type: 'handover',
        epoch: 1,
        share,
        pos,
      }),
    );
  });
  it.each([true, false])(
    '4d passenger waits for handover after consent, incoming=%s',
    (incoming) => {
      const session = pending('swap', incoming, pair(A, 'passenger'));
      const result = incoming
        ? run(session, { type: 'reply', accept: true, id: 'answer' })
        : receive(session, { ...envelope(), type: 'swap-reply', replyTo: 'req', accept: true });
      expect(result.session.state).toMatchObject({ role: 'passenger', epoch: 0 });
      expect(result.send.filter((m) => m.type === 'handover')).toEqual([]);
      const transferred = receive(result.session, {
        ...envelope(),
        type: 'handover',
        epoch: 1,
        share,
        pos,
      });
      expect(transferred.session.state).toMatchObject({ role: 'driver', epoch: 1 });
      expect(transferred.effects).toEqual([{ type: 'become-driver', share, pos }]);
    },
  );
  it('4d ignores unsafe swaps and stale handovers', () => {
    ignored(solo(), { type: 'request-swap', id: 's' });
    ignored(pair(), { type: 'request-swap', id: 's' }, { speedMps: 0.5 });
    ignored(pair(), { type: 'request-swap', id: 's' }, { busy: true });
    const disconnected = pair();
    if (disconnected.state.kind !== 'paired') throw new Error('Expected pair');
    disconnected.state.partnerConnected = false;
    ignored(disconnected, { type: 'request-swap', id: 's' });
    for (const epoch of [0, 1])
      ignored(pair(A, 'passenger', 1), {
        type: 'receive',
        message: { ...envelope(), type: 'handover', epoch, share, pos },
      });
  });
  it.each(['driver', 'passenger'] as const)(
    '4e dismounts %s and leaves bike with partner',
    (role) => {
      const result = run(pair(A, role), { type: 'dismount', id: 'd' });
      expect(result.session.state).toEqual({ kind: 'stranded', status: 'walking' });
      expect(result.effects).toEqual([{ type: 'stranded' }]);
      expect(result.send).toEqual([
        {
          v: 1,
          id: 'd',
          from: A,
          to: B,
          type: 'dismount',
          epoch: 0,
          ...(role === 'driver' ? { share, pos } : {}),
        },
      ]);
      const message = result.send[0];
      if (message === undefined) throw new Error('Missing dismount');
      const peer = receive(pair(B, role === 'driver' ? 'passenger' : 'driver'), message);
      expect(peer.session.state).toEqual({ kind: 'solo', status: 'riding' });
      if (role === 'driver')
        expect(peer.effects).toContainEqual({ type: 'become-driver', share, pos });
    },
  );
  it('4e falls back to null bike on received dismount without payload', () =>
    expect(
      receive(pair(A, 'passenger'), { ...envelope(), type: 'dismount', epoch: 0 }).effects,
    ).toContainEqual({ type: 'become-driver', share: null, pos: null }));
  it('4e ignores dismount while moving, busy or solo', () => {
    ignored(pair(), { type: 'dismount', id: 'd' }, { speedMps: 0.5 });
    ignored(pair(), { type: 'dismount', id: 'd' }, { busy: true });
    ignored(solo(), { type: 'dismount', id: 'd' });
  });
  it.each(['riding', 'rented'] as const)(
    '4f offers pickup from solo %s at inclusive radius',
    (status) => {
      const result = run(
        { ...solo(), state: { kind: 'solo', status } },
        { type: 'offer-board', to: B, id: 'req', distanceM: 10, peerBusy: false },
      );
      expect(result.send).toEqual([{ v: 1, id: 'req', from: A, to: B, type: 'board-offer' }]);
      expect(result.session.outgoing).toEqual({ type: 'board', id: 'req', peerId: B, atMs: 100 });
      const accepted = receive(result.session, {
        ...envelope(),
        type: 'board-reply',
        replyTo: 'req',
        accept: true,
      });
      expect(accepted.session.state).toEqual(pairedState('driver'));
      expect(accepted.effects).toContainEqual({ type: 'paired', partnerId: B, role: 'driver' });
    },
  );
  it.each(['walking', 'waiting-support'] as const)('4f picks up walker in %s', (status) => {
    const incoming = receive(stranded(status), { ...envelope(), type: 'board-offer' });
    expect(incoming.session.incoming).toEqual({ type: 'board', id: 'wire', peerId: B, atMs: 100 });
    expect(incoming.effects).toEqual([{ type: 'request', kind: 'board', from: B }]);
    const result = run(incoming.session, { type: 'reply', accept: true, id: 'answer' });
    expect(result.session.state).toEqual(pairedState('passenger'));
    expect(result.effects).toContainEqual({ type: 'become-passenger', driverId: B });
    expect(result.send).toEqual([
      { v: 1, id: 'answer', from: A, to: B, type: 'board-reply', replyTo: 'wire', accept: true },
    ]);
  });
  it('4f ignores unsafe pickup, support ride, and rented walker', () => {
    const action: Action = { type: 'offer-board', to: B, id: 'o', distanceM: 10, peerBusy: false };
    ignored(pair(), action);
    ignored(solo(), action, { share: null, pos: null });
    ignored(solo(), action, { speedMps: 0.5 });
    ignored(solo(), { ...action, distanceM: 10.01 });
    ignored(solo(), { ...action, peerBusy: true });
    ignored(stranded('support-ride'), {
      type: 'receive',
      message: { ...envelope(), type: 'board-offer' },
    });
    ignored(
      { ...solo(), state: { kind: 'solo', status: 'rented' } },
      { type: 'receive', message: { ...envelope(), type: 'board-offer' } },
    );
  });
  it('4g calls support, arrives and rents', () => {
    const waiting = run(stranded(), { type: 'call-support' });
    expect(waiting.session.state).toEqual({ kind: 'stranded', status: 'waiting-support' });
    const ride = run(waiting.session, { type: 'support-arrived' });
    expect(ride.session.state).toEqual({ kind: 'stranded', status: 'support-ride' });
    for (const session of [stranded(), ride.session])
      expect(run(session, { type: 'rent' }).session.state).toEqual({
        kind: 'solo',
        status: 'rented',
      });
  });
  it('4g ignores support and rent from invalid states', () => {
    for (const type of ['call-support', 'support-arrived', 'rent'] as const)
      ignored(pair(), { type });
    ignored(stranded('waiting-support'), { type: 'rent' });
    ignored(stranded(), { type: 'support-arrived' });
    ignored(stranded('support-ride'), { type: 'call-support' });
  });
  it('4h times out passenger only after 10000ms and does not increment again', () => {
    const session = pair(A, 'passenger');
    ignored(session, { type: 'tick' }, { nowMs: 10000 });
    const result = run(session, { type: 'tick' }, { nowMs: 10001 });
    expect(result.session.state).toMatchObject({
      role: 'driver',
      epoch: 1,
      partnerConnected: false,
    });
    expect(result.effects).toEqual([{ type: 'become-driver', share: null, pos: null }]);
    expect(run(result.session, { type: 'tick' }, { nowMs: 20002 }).session.state).toMatchObject({
      role: 'driver',
      epoch: 1,
    });
    const driver = run(pair(), { type: 'tick' }, { nowMs: 10001 });
    expect(driver.session.state).toMatchObject({
      role: 'driver',
      epoch: 0,
      partnerConnected: false,
    });
    expect(driver.effects).toEqual([]);
  });
  it.each(['invite', 'swap', 'board'] as const)('4h expires pending %s after TTL', (type) => {
    const session = pending(type, false, solo());
    ignored(session, { type: 'tick' }, { nowMs: 30000 });
    const expired = run(session, { type: 'tick' }, { nowMs: 30001 });
    expect(expired.session.outgoing).toBeNull();
    expect(expired.effects).toEqual([{ type: 'declined', kind: type }]);
    const incoming = run(pending(type, true, solo()), { type: 'tick' }, { nowMs: 30001 });
    expect(incoming.session.incoming).toBeNull();
    expect(incoming.effects).toEqual([]);
  });
  it('4i refreshes partner presence; solo ignores it', () => {
    expect(run(pair(), { type: 'partner-seen' }).session.state).toEqual(pairedState('driver'));
    ignored(solo(), { type: 'partner-seen' });
  });
  it.each([0, 2])('4i2 passenger refreshes presence and keeps max epoch from %s', (epoch) => {
    expect(run(pair(A, 'passenger', 1), { type: 'partner-driving', epoch }).session.state).toEqual(
      pairedState('passenger', Math.max(1, epoch)),
    );
  });
  it('4i2 keeps newer driver but refreshes presence; solo ignores driving notice', () => {
    const result = run(pair(A, 'driver', 2), { type: 'partner-driving', epoch: 1 });
    expect(result.session.state).toEqual(pairedState('driver', 2));
    expect(result.effects).toEqual([]);
    ignored(solo(), { type: 'partner-driving', epoch: 2 });
  });
  it('4j passenger sends direction and driver receives it', () => {
    const result = run(pair(A, 'passenger'), { type: 'direction', dir: 'left', id: 'dir' });
    expect(result.send).toEqual([
      { v: 1, id: 'dir', from: A, to: B, type: 'direction', dir: 'left' },
    ]);
    expect(receive(pair(), { ...envelope(), type: 'direction', dir: 'right' }).effects).toEqual([
      { type: 'direction', dir: 'right', from: B },
    ]);
    ignored(pair(), { type: 'direction', dir: 'left', id: 'dir' });
    ignored(solo(), { type: 'direction', dir: 'left', id: 'dir' });
    ignored(pair(A, 'passenger'), {
      type: 'receive',
      message: { ...envelope(), type: 'direction', dir: 'left' },
    });
  });
  it.each([solo(), pair(), stranded()])(
    '4j everyone broadcasts and receives group emotes from strangers: %j',
    (session) => {
      expect(run(session, { type: 'emote', emote: 'heart', id: 'e' }).send).toEqual([
        { v: 1, id: 'e', from: A, type: 'emote', emote: 'heart' },
      ]);
      expect(
        receive(session, { v: 1, id: 'e', from: C, type: 'emote', emote: 'wave' }).effects,
      ).toEqual([{ type: 'emote', emote: 'wave', from: C }]);
    },
  );
  it('4k passenger accepts only current bike state; driver ignores it', () => {
    const message: Message = { ...envelope(), type: 'bike-state', epoch: 1, share };
    expect(receive(pair(A, 'passenger', 1), message).effects).toEqual([
      { type: 'bike-state', share },
    ]);
    ignored(pair(A, 'driver', 1), { type: 'receive', message });
    for (const epoch of [0, 2])
      ignored(pair(A, 'passenger', 1), { type: 'receive', message: { ...message, epoch } });
  });
  const pairMessages: Message[] = [
    { ...envelope(), type: 'unpair' },
    { ...envelope(), type: 'swap-request' },
    { ...envelope(), type: 'swap-reply', replyTo: 'req', accept: true },
    { ...envelope(), type: 'handover', epoch: 2, share, pos },
    { ...envelope(), type: 'dismount', epoch: 0 },
    { ...envelope(), type: 'direction', dir: 'left' },
    { ...envelope(), type: 'bike-state', epoch: 0, share },
  ];
  it.each(pairMessages)(
    '4l ignores pair message from stranger or wrong destination: %j',
    (message) => {
      ignored(pair(), { type: 'receive', message: { ...message, from: C } });
      if (!('to' in message)) throw new Error('Expected directed pair message');
      ignored(pair(), { type: 'receive', message: { ...message, to: C } });
      ignored(solo(), { type: 'receive', message });
    },
  );
});

// Delivery is deliberately observable one packet at a time, including the handover gap.
function driverCount(sessions: Session[]): number {
  return sessions.filter((s) => s.state.kind === 'paired' && s.state.role === 'driver').length;
}
it('split network elects promoted passenger by greater epoch after snapshots resume', () => {
  const a = run(pair(), { type: 'tick' }, { nowMs: 10001 }).session;
  const b = run(pair(B, 'passenger'), { type: 'tick' }, { nowMs: 10001 }).session;
  expect(driverCount([a, b])).toBe(2);
  expect(a.state).toMatchObject({ epoch: 0 });
  expect(b.state).toMatchObject({ epoch: 1 });
  const reconciledA = run(a, { type: 'partner-driving', epoch: 1 }, { nowMs: 10002 });
  const reconciledB = run(b, { type: 'partner-driving', epoch: 0 }, { nowMs: 10002 });
  expect(reconciledA.session.state).toMatchObject({
    role: 'passenger',
    epoch: 1,
    partnerConnected: true,
    partnerLastSeenMs: 10002,
  });
  expect(reconciledA.effects).toEqual([{ type: 'become-passenger', driverId: B }]);
  expect(reconciledB.session.state).toMatchObject({ role: 'driver', epoch: 1 });
  expect(driverCount([reconciledA.session, reconciledB.session])).toBe(1);
});
it('equal epoch conflict keeps the lexicographically smaller UUID', () => {
  const a = run(pair(A, 'driver', 1), { type: 'partner-driving', epoch: 1 });
  const b = run(pair(B, 'driver', 1), { type: 'partner-driving', epoch: 1 });
  expect(a.session.state).toMatchObject({ role: 'driver', epoch: 1 });
  expect(a.effects).toEqual([]);
  expect(b.session.state).toMatchObject({ role: 'passenger', epoch: 1 });
  expect(b.effects).toEqual([{ type: 'become-passenger', driverId: A }]);
});
it('property: arbitrary swap/reply/presence sequence never has two drivers; epoch never decreases; drained pair has exactly one', () => {
  const protocol = api();
  fc.assert(
    fc.property(
      fc.array(
        fc.record({
          peer: fc.boolean(),
          action: fc.constantFrom('request-swap', 'reply', 'partner-seen'),
          accept: fc.boolean(),
          deliver: fc.boolean(),
        }),
        { maxLength: 80 },
      ),
      (steps) => {
        let a = pair();
        let b = pair(B, 'passenger');
        let nowMs = 0;
        const queue: Message[] = [];
        function apply(me: string, action: Action): void {
          const before = me === A ? a : b;
          const result = protocol.reduceTandem(before, action, {
            ...ctx,
            phase: 'riding',
            nowMs,
            share: before.state.kind === 'paired' && before.state.role === 'driver' ? share : null,
            pos: before.state.kind === 'paired' && before.state.role === 'driver' ? pos : null,
          });
          if (before.state.kind === 'paired' && result.session.state.kind === 'paired')
            expect(result.session.state.epoch).toBeGreaterThanOrEqual(before.state.epoch);
          if (me === A) a = result.session;
          else b = result.session;
          queue.push(...result.send);
          expect(driverCount([a, b])).toBeLessThanOrEqual(1);
        }
        function deliver(): void {
          const message = queue.shift();
          if (message === undefined) return;
          if (!('to' in message)) throw new Error('Swap emitted an unexpected broadcast');
          apply(message.to, { type: 'partner-seen' });
          apply(message.to, { type: 'receive', message });
        }
        for (const [index, step] of steps.entries()) {
          nowMs = index + 1;
          apply(
            step.peer ? B : A,
            step.action === 'reply'
              ? { type: 'reply', accept: step.accept, id: `reply-${index}` }
              : step.action === 'request-swap'
                ? { type: 'request-swap', id: `swap-${index}` }
                : { type: 'partner-seen' },
          );
          if (step.deliver) deliver();
          apply(A, { type: 'tick' });
          apply(B, { type: 'tick' });
        }
        let deliveries = 0;
        while (queue.length > 0) {
          if (++deliveries > 1000) throw new Error('Swap delivery failed to terminate');
          deliver();
        }
        expect(nowMs).toBeLessThan(10000);
        expect(a.state.kind).toBe('paired');
        expect(b.state.kind).toBe('paired');
        expect(driverCount([a, b])).toBe(1);
      },
    ),
    { numRuns: 200 },
  );
});

it.each(['swap', 'board'] as const)(
  'declines %s request with correlated reply at both ends',
  (kind) => {
    const session = kind === 'swap' ? pair() : stranded();
    const result = run(pending(kind, true, session), {
      type: 'reply',
      accept: false,
      id: 'answer',
    });
    expect(result.session.state).toEqual(session.state);
    expect(result.session.incoming).toBeNull();
    expect(result.send).toEqual([
      {
        v: 1,
        id: 'answer',
        from: A,
        to: B,
        type: kind === 'swap' ? 'swap-reply' : 'board-reply',
        replyTo: 'req',
        accept: false,
      },
    ]);
    const requester = pending(kind, false, kind === 'swap' ? pair() : solo());
    const declined = receive(requester, {
      ...envelope(),
      type: kind === 'swap' ? 'swap-reply' : 'board-reply',
      replyTo: 'req',
      accept: false,
    });
    expect(declined.session.outgoing).toBeNull();
    expect(declined.effects).toEqual([{ type: 'declined', kind }]);
  },
);
it.each(['swap-reply', 'board-reply'] as const)('ignores unmatched or expired %s', (type) => {
  const session = pending(
    type === 'swap-reply' ? 'swap' : 'board',
    false,
    type === 'swap-reply' ? pair() : solo(),
  );
  for (const fields of [{ replyTo: 'wrong' }, { from: C }])
    ignored(session, {
      type: 'receive',
      message: { ...envelope(), type, replyTo: 'req', accept: true, ...fields },
    });
  ignored(
    session,
    { type: 'receive', message: { ...envelope(), type, replyTo: 'req', accept: true } },
    { nowMs: 30001 },
  );
});
it.each([
  { ...envelope(), type: 'invite' as const, driverId: B },
  { ...envelope(), type: 'invite-reply' as const, replyTo: 'req', accept: true },
  { ...envelope(), type: 'board-offer' as const },
  { ...envelope(), type: 'board-reply' as const, replyTo: 'req', accept: true },
])('4l ignores other directed message addressed to another UUID: %j', (message) => {
  ignored(solo(), { type: 'receive', message: { ...message, to: C } });
});

it.each([A, B])(
  'two clients finish a complete swap requested by %s with exact bike transfer',
  (requester) => {
    let a = pair();
    let b = pair(B, 'passenger');
    const queue: Message[] = [];
    function step(me: string, action: Action): void {
      const current = me === A ? a : b;
      const driving = current.state.kind === 'paired' && current.state.role === 'driver';
      const result = run(current, action, {
        phase: 'riding',
        share: driving ? share : null,
        pos: driving ? pos : null,
      });
      if (me === A) a = result.session;
      else b = result.session;
      queue.push(...result.send);
      expect(driverCount([a, b])).toBeLessThanOrEqual(1);
    }
    function deliver(): Message {
      const message = queue.shift();
      if (message === undefined || !('to' in message))
        throw new Error('Expected queued directed message');
      step(message.to, { type: 'partner-seen' });
      step(message.to, { type: 'receive', message });
      return message;
    }
    step(requester, { type: 'request-swap', id: 'swap' });
    expect(deliver()).toEqual({
      v: 1,
      id: 'swap',
      from: requester,
      to: requester === A ? B : A,
      type: 'swap-request',
    });
    step(requester === A ? B : A, { type: 'reply', accept: true, id: 'answer' });
    expect(deliver()).toEqual({
      v: 1,
      id: 'answer',
      from: requester === A ? B : A,
      to: requester,
      type: 'swap-reply',
      replyTo: 'swap',
      accept: true,
    });
    expect(driverCount([a, b])).toBe(0);
    expect(deliver()).toEqual(
      expect.objectContaining({
        v: 1,
        id: expect.stringMatching(/^.{1,64}$/),
        from: A,
        to: B,
        type: 'handover',
        epoch: 1,
        share,
        pos,
      }),
    );
    expect(queue).toEqual([]);
    expect(a.state).toMatchObject({ kind: 'paired', role: 'passenger', epoch: 1 });
    expect(b.state).toMatchObject({ kind: 'paired', role: 'driver', epoch: 1 });
    expect(driverCount([a, b])).toBe(1);
  },
);
it('presence reconnects a timed-out pair without reverting driver or epoch', () => {
  const timedOut = run(pair(A, 'passenger'), { type: 'tick' }, { nowMs: 10001 }).session;
  const result = run(timedOut, { type: 'partner-seen' }, { nowMs: 10002 });
  expect(result.session.state).toEqual({
    kind: 'paired',
    partnerId: B,
    role: 'driver',
    epoch: 1,
    partnerConnected: true,
    partnerLastSeenMs: 10002,
  });
  expect(result.send).toEqual([]);
  expect(result.effects).toEqual([]);
});
