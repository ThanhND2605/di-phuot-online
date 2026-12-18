import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as shared from '../index.ts';
import * as protocol from './protocol.ts';
import type { TandemCtx, TandemResult, TandemSession, TandemState } from './protocol.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const share = { fuelL: 2, bike: { tyre: 80, brake: 80, chain: 80, oil: 80 }, faults: [] };
const pos = { segmentId: 'ha-giang', distM: 100, dir: 1 as const, lateralM: 0 };
const ctx: TandemCtx & { bikeId?: string } = {
  nowMs: 100,
  phase: 'riding',
  speedMps: 0,
  busy: false,
  share,
  pos,
};
interface RecoveryApi {
  reduceTandem(session: TandemSession, action: object, ctx: TandemCtx): TandemResult;
}
function isApi(value: object): value is RecoveryApi {
  return 'reduceTandem' in value && typeof value.reduceTandem === 'function';
}
function api(): RecoveryApi {
  if (!isApi(shared)) throw new Error('Missing reduceTandem');
  return shared;
}
function run(session: TandemSession, action: object, nowMs = 100, bikeId?: string) {
  return api().reduceTandem(session, action, { ...ctx, nowMs, ...(bikeId ? { bikeId } : {}) });
}
function pair(me = A, role: 'driver' | 'passenger' = 'driver', epoch = 4): TandemSession {
  return {
    me,
    incoming: null,
    outgoing: null,
    state: {
      kind: 'paired',
      partnerId: me === A ? B : A,
      role,
      epoch,
      partnerConnected: true,
      partnerLastSeenMs: 100,
    },
  };
}
function relinquish(session = pair(), nowMs = 100, bikeId?: string) {
  const requested = run(session, { type: 'request-swap', id: 'swap' }, nowMs);
  return run(
    requested.session,
    {
      type: 'receive',
      message: {
        v: 1,
        id: 'reply',
        from: session.state.kind === 'paired' ? session.state.partnerId : B,
        to: session.me,
        type: 'swap-reply',
        replyTo: 'swap',
        accept: true,
      },
    },
    nowMs,
    bikeId,
  );
}
function markedPassenger(): TandemSession {
  const session = pair(A, 'passenger', 5);
  return {
    ...session,
    state: { ...session.state, handoverAtMs: 100 } as TandemState & { handoverAtMs: number },
  };
}
describe('T31-R recovery protocol', () => {
  it('R1 exports a separate 2000ms grace constant from protocol and index', () => {
    expect(Reflect.get(protocol, 'TANDEM_HANDOVER_GRACE_MS')).toBe(2000);
    expect(Reflect.get(shared, 'TANDEM_HANDOVER_GRACE_MS')).toBe(2000);
  });
  it('R1 marks the relinquishing passenger at the context clock', () => {
    expect(relinquish().session.state).toMatchObject({
      role: 'passenger',
      epoch: 5,
      handoverAtMs: 100,
    });
  });
  it.each([2099, 2100])('R1 does not reclaim within inclusive grace at %i', (now) => {
    const result = run(markedPassenger(), { type: 'partner-state', tandemEpoch: 4 }, now);
    expect(result.session.state).toMatchObject({ role: 'passenger', epoch: 5, handoverAtMs: 100 });
    expect(result.effects).toEqual([]);
  });
  it.each([undefined, B])(
    'R1 reclaims lost handover after grace, passengerId=%s',
    (passengerId) => {
      const result = run(
        markedPassenger(),
        { type: 'partner-state', passengerId, tandemEpoch: 4 },
        2101,
      );
      expect(result.session.state).toMatchObject({ role: 'driver', epoch: 5 });
      expect(result.session.state).not.toHaveProperty('handoverAtMs');
      expect(result.effects).toEqual([{ type: 'become-driver', share: null, pos: null }]);
    },
  );
  it.each([5, 6])('R1 respects partner epoch %i', (tandemEpoch) => {
    const result = run(markedPassenger(), { type: 'partner-state', tandemEpoch }, 2101);
    expect(result.session.state).toMatchObject({ role: 'passenger', epoch: 5 });
    expect(result.effects).toEqual([]);
  });
  it('R1 acknowledged carriage clears the recovery marker even inside grace', () => {
    const result = run(
      markedPassenger(),
      { type: 'partner-state', passengerId: A, tandemEpoch: 5 },
      101,
    );
    expect(result.session.state).toMatchObject({ role: 'passenger', epoch: 5 });
    expect(result.session.state).not.toHaveProperty('handoverAtMs');
    expect(run(result.session, { type: 'partner-state', tandemEpoch: 4 }, 2200).effects).toEqual(
      [],
    );
  });
  it('R1 random handover losses and periodic snapshots converge to exactly one driver', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 12 }), (deliveries) => {
        let a = pair();
        let b = pair(B, 'passenger');
        let now = 100;
        for (const deliver of deliveries) {
          const driver = a.state.kind === 'paired' && a.state.role === 'driver' ? a : b;
          const handoff = relinquish(driver, now);
          if (driver.me === A) a = handoff.session;
          else b = handoff.session;
          if (deliver) {
            for (const message of handoff.send) {
              if (driver.me === A) b = run(b, { type: 'receive', message }, now).session;
              else a = run(a, { type: 'receive', message }, now).session;
            }
          }
          // Publish both live snapshots periodically, including a final delivery after grace.
          for (const elapsed of [500, 1500, 2001]) {
            const snapshot = (peer: TandemSession) =>
              peer.state.kind === 'paired'
                ? {
                    type: 'partner-state',
                    tandemEpoch: peer.state.epoch,
                    ...(peer.state.role === 'driver' ? { passengerId: peer.state.partnerId } : {}),
                  }
                : { type: 'partner-state' };
            const forA = snapshot(b),
              forB = snapshot(a);
            a = run(a, forA, now + elapsed).session;
            b = run(b, forB, now + elapsed).session;
          }
          expect(
            [a, b].filter((s) => s.state.kind === 'paired' && s.state.role === 'driver'),
          ).toHaveLength(1);
          now += 3000;
        }
      }),
      { numRuns: 100 },
    );
  });
  it('R2 returning driver retains authority when partner has not taken over', () => {
    const saved = pair().state;
    expect(shared.resolveRejoin(saved, A, { userId: B, tandemEpoch: 4 }, 500)).toEqual({
      ...saved,
      partnerConnected: true,
      partnerLastSeenMs: 500,
    });
  });
  it('R2 follows a partner that has taken over', () => {
    expect(
      shared.resolveRejoin(pair().state, A, { userId: B, passengerId: A, tandemEpoch: 5 }, 500),
    ).toMatchObject({ kind: 'paired', role: 'passenger', epoch: 5, partnerLastSeenMs: 500 });
  });
  it.each([undefined, 3, 5])('R2 strands uncarried saved driver with epoch %s', (tandemEpoch) => {
    expect(shared.resolveRejoin(pair().state, A, { userId: B, tandemEpoch }, 500)).toEqual({
      kind: 'stranded',
      status: 'walking',
    });
  });
  it('R2 equal-epoch passengers independently choose complementary roles by user ID', () => {
    const left = shared.resolveRejoin(
      pair(A, 'passenger').state,
      A,
      { userId: B, tandemEpoch: 4 },
      500,
    );
    const right = shared.resolveRejoin(
      pair(B, 'passenger').state,
      B,
      { userId: A, tandemEpoch: 4 },
      500,
    );
    expect(left).toMatchObject({
      kind: 'paired',
      role: 'driver',
      epoch: 4,
      partnerConnected: true,
      partnerLastSeenMs: 500,
    });
    expect(right).toMatchObject({
      kind: 'paired',
      role: 'passenger',
      epoch: 4,
      partnerConnected: true,
      partnerLastSeenMs: 500,
    });
  });
  it.each(['driver', 'passenger'] as const)(
    'R3 restores offline %s and times out only passenger once',
    (role) => {
      const state = shared.tandemFromSave({ status: 'riding', role, epoch: 4, partnerId: B }, 100);
      expect(state).toMatchObject({ partnerConnected: false, partnerLastSeenMs: 100 });
      const session = { ...pair(), state };
      expect(run(session, { type: 'tick' }, 10100).session.state).toEqual(state);
      const result = run(session, { type: 'tick' }, 10101);
      expect(result.session.state).toMatchObject({
        role: 'driver',
        epoch: role === 'passenger' ? 5 : 4,
        partnerConnected: false,
      });
      expect(result.effects).toEqual(
        role === 'passenger' ? [{ type: 'become-driver', share: null, pos: null }] : [],
      );
      expect(run(result.session, { type: 'tick' }, 20102).session.state).toEqual(
        result.session.state,
      );
    },
  );
  it.each(['handover', 'bike-state'])(
    'R5 accepts optional bike identity in %s, preserving legacy shape',
    (type) => {
      const message = {
        v: 1,
        id: 'bike',
        from: A,
        to: B,
        type,
        epoch: 5,
        share,
        ...(type === 'handover' ? { pos } : {}),
      };
      expect(shared.parseTandemMessage(message)).toEqual(message);
      expect(shared.parseTandemMessage({ ...message, bikeId: 'winner' })).toEqual({
        ...message,
        bikeId: 'winner',
      });
      expect(shared.parseTandemMessage({ ...message, bikeId: 12 })).toBeNull();
    },
  );
  it('R5 puts optional ctx bikeId into handover and transfers it to become-driver', () => {
    const result = relinquish(pair(), 100, 'winner');
    expect(result.send).toHaveLength(1);
    expect(result.send[0]).toMatchObject({ type: 'handover', bikeId: 'winner' });
    const received = run(pair(B, 'passenger'), { type: 'receive', message: result.send[0] });
    expect(received.effects).toEqual([{ type: 'become-driver', share, pos, bikeId: 'winner' }]);
  });
  it('R5 legacy handover keeps the exact legacy effect shape', () => {
    const result = relinquish();
    expect(result.send[0]).not.toHaveProperty('bikeId');
    expect(run(pair(B, 'passenger'), { type: 'receive', message: result.send[0] }).effects).toEqual(
      [{ type: 'become-driver', share, pos }],
    );
  });
});
