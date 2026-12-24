import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as duo from './duo.ts';
import {
  createDuo,
  DuoMessageSchema,
  stepDuo,
  type DuoEvent,
  type DuoMessage,
  type DuoOffer,
  type DuoState,
} from './duo.ts';
import type { RhythmJudgement } from './rhythm.ts';

// Thứ tự chuỗi: LOW < MID < HIGH, vì luật mời chéo so sánh mã người chơi.
const LOW = '11111111-1111-4111-8111-111111111111';
const MID = '22222222-2222-4222-8222-222222222222';
const HIGH = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const ROUND = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_ROUND = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const THIRD_ROUND = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const T0 = 1000;
const GRACE = 5000;
const FULL = 'hmhhmhhhmh';

const offer: DuoOffer = { gameId: 'pound-cake', placeId: 'meo-vac', easy: false, seed: 7 };
const tick: DuoEvent = { type: 'tick' };
const members = (...ids: string[]): DuoEvent => ({ type: 'members', ids });
const marks = (text: string): RhythmJudgement[] =>
  [...text].map((mark) => (mark === 'h' ? 'hit' : 'miss'));
const judge = (text: string): DuoEvent => ({ type: 'judged', judged: marks(text) });
const inviteFrom = (from: string, roundId = ROUND, change: Partial<DuoOffer> = {}): DuoMessage => ({
  type: 'invite',
  roundId,
  from,
  offer: { ...offer, ...change },
});
const direct = (
  type: 'accept' | 'start' | 'leave',
  from: string,
  to: string,
  roundId = ROUND,
): DuoMessage => ({ type, roundId, from, to });
const result = (from: string, to: string, judged: string, roundId = ROUND): DuoMessage => ({
  type: 'judged',
  roundId,
  from,
  to,
  judged,
});

const step = (state: DuoState, event: DuoEvent, nowMs = T0) => stepDuo(state, event, nowMs);
const receive = (state: DuoState, message: DuoMessage, nowMs = T0) =>
  step(state, { type: 'receive', message }, nowMs);
/** Chạy một chuỗi sự kiện, chỉ giữ trạng thái cuối. */
const after = (state: DuoState, ...events: readonly (readonly [DuoEvent, number])[]) =>
  events.reduce((current, [event, nowMs]) => step(current, event, nowMs).state, state);

const inviting = (me: string) =>
  step(createDuo(me), { type: 'invite', roundId: ROUND, offer }).state;
const joining = (me = MID, host = LOW) =>
  step(receive(createDuo(me), inviteFrom(host)).state, { type: 'accept', roundId: ROUND }).state;
const hostPlaying = () => receive(inviting(LOW), direct('accept', MID, LOW)).state;
const guestPlaying = () => receive(joining(), direct('start', LOW, MID)).state;
const sides = [
  ['host', hostPlaying, LOW, MID],
  ['guest', guestPlaying, MID, LOW],
] as const;

function expectIgnored(state: DuoState, event: DuoEvent, nowMs = T0) {
  const next = step(state, event, nowMs);
  expect(next.state).toBe(state);
  expect(next.send).toEqual([]);
}

describe('a partner who drops out of the room for a moment', () => {
  it('allows five seconds', () => {
    // Lấy qua namespace để typecheck vẫn chạy khi hằng chưa có.
    const constants: Record<string, unknown> = { ...duo };
    expect(constants.DUO_ABSENT_GRACE_MS).toBe(GRACE);
  });

  it.each(sides)('is waited for by the %s, counting from the first absence', (_, playing, me) => {
    const gone = step(playing(), members(me), T0);
    expect(gone.state.phase).toMatchObject({ absentSinceMs: T0, partnerLeft: false });
    expect(gone.send).toEqual([]);
    // Danh sách đổi vì người khác không được đẩy lùi mốc.
    expectIgnored(gone.state, members(me, HIGH), T0 + 3000);
    expectIgnored(gone.state, tick, T0 + GRACE - 1);
    const left = step(gone.state, tick, T0 + GRACE);
    expect(left.state.phase).toMatchObject({ kind: 'playing', partnerLeft: true });
    expect(left.send).toEqual([]);
  });

  it.each(sides)('is forgiven by the %s after coming back', (_, playing, me) => {
    const back = after(playing(), [members(me), T0], [members(LOW, MID), T0 + 4999]);
    expect(back.phase).toMatchObject({ absentSinceMs: null, partnerLeft: false });
    expectIgnored(back, tick, T0 + 60_000);
    // Lần vắng sau được tính lại từ đầu.
    const again = step(back, members(me), T0 + 60_000).state;
    expect(again.phase).toMatchObject({ absentSinceMs: T0 + 60_000 });
    expectIgnored(again, tick, T0 + 64_999);
    expect(step(again, tick, T0 + 65_000).state.phase).toMatchObject({ partnerLeft: true });
  });

  it.each([
    ['new results', hostPlaying, LOW, result(MID, LOW, 'hmh'), 'hmh', []],
    ['repeated results', hostPlaying, LOW, result(MID, LOW, 'hm'), 'hm', []],
    [
      'a repeated accept',
      hostPlaying,
      LOW,
      direct('accept', MID, LOW),
      'hm',
      [direct('start', LOW, MID)],
    ],
    ['a repeated start', guestPlaying, MID, direct('start', LOW, MID), 'hm', []],
  ] as const)('is known to be alive from %s', (_, playing, me, message, theirs, send) => {
    const partner = me === LOW ? MID : LOW;
    const gone = after(receive(playing(), result(partner, me, 'hm')).state, [members(me), T0]);
    const heard = receive(gone, message, T0 + 4000);
    expect(heard.state.phase).toMatchObject({
      absentSinceMs: null,
      partnerLeft: false,
      theirs: marks(theirs),
    });
    expect(heard.send).toEqual(send);
    expectIgnored(heard.state, tick, T0 + GRACE);
  });

  it.each([
    ['a stranger', result(HIGH, LOW, 'h')],
    ['another round', result(MID, LOW, 'h', OTHER_ROUND)],
    ['someone else', result(MID, HIGH, 'h')],
  ])('is not excused by a message for or from %s', (_, message) => {
    const gone = after(hostPlaying(), [members(LOW), T0]);
    expect(gone.phase).toMatchObject({ absentSinceMs: T0 });
    expectIgnored(gone, { type: 'receive', message }, T0 + 1000);
  });

  it('stays gone for the rest of the round once given up on', () => {
    const left = after(hostPlaying(), [members(LOW), T0], [tick, T0 + GRACE]);
    const back = after(
      left,
      [members(LOW, MID), T0 + 6000],
      [{ type: 'receive', message: result(MID, LOW, 'h') }, T0 + 6100],
      [tick, T0 + 7000],
    );
    expect(left.phase).toMatchObject({ partnerLeft: true });
    expect(back.phase).toMatchObject({ partnerLeft: true });
    expect(step(back, judge('hh'), T0 + 7000).send).toEqual([]);
    expect(step(back, { type: 'leave' }, T0 + 7000).send).toEqual([]);
  });

  it('is gone at once when saying goodbye, even while absent', () => {
    for (const state of [hostPlaying(), after(hostPlaying(), [members(LOW), T0])]) {
      const left = receive(state, direct('leave', MID, LOW), T0 + 1).state;
      expect(left.phase).toMatchObject({ partnerLeft: true });
    }
  });
});

describe('sending my own results again', () => {
  it.each(sides)('keeps the longest results of the %s', (_, playing) => {
    const start = playing();
    expect(start.phase).toMatchObject({ mine: [] });
    const known = after(start, [judge('hm'), T0]);
    expect(known.phase).toMatchObject({ mine: marks('hm') });
    for (const text of ['', 'h', 'hm', 'mm']) expect(step(known, judge(text)).state).toBe(known);
    expect(after(known, [judge('hmh'), T0]).phase).toMatchObject({ mine: marks('hmh') });
  });

  it('still sends to a partner who is only absent', () => {
    const gone = after(hostPlaying(), [members(LOW), T0]);
    const next = step(gone, judge('hm'), T0 + 1000);
    expect(next.send).toEqual([result(LOW, MID, 'hm')]);
    expect(next.state.phase).toMatchObject({ mine: marks('hm'), absentSinceMs: T0 });
  });

  it.each(sides)('repeats the full results of the %s on every tick', (_, playing, me, partner) => {
    const done = after(playing(), [judge(FULL), T0]);
    for (const nowMs of [T0 + 1000, T0 + 2000, T0 + 60_000]) {
      const next = step(done, tick, nowMs);
      expect(next.state).toBe(done);
      expect(next.send).toEqual([result(me, partner, FULL)]);
    }
  });

  it('does not repeat unfinished results: the next one carries them anyway', () => {
    for (const text of ['', 'h', FULL.slice(0, 9)]) {
      expectIgnored(after(hostPlaying(), [judge(text), T0]), tick, T0 + 1000);
    }
  });

  it('repeats while the partner is absent, never after they left', () => {
    const gone = after(hostPlaying(), [judge(FULL), T0], [members(LOW), T0]);
    expect(step(gone, tick, T0 + GRACE - 1).send).toEqual([result(LOW, MID, FULL)]);
    const timedOut = step(gone, tick, T0 + GRACE);
    expect(timedOut.state.phase).toMatchObject({ partnerLeft: true });
    expect(step(timedOut.state, tick, T0 + 9000).send).toEqual([]);
    const saidBye = receive(
      after(hostPlaying(), [judge(FULL), T0]),
      direct('leave', MID, LOW),
    ).state;
    expectIgnored(saidBye, tick, T0 + 1000);
  });

  it.each(sides)('hands over the results of the %s before saying goodbye', (_, playing, me, to) => {
    for (const text of ['m', FULL]) {
      const next = step(after(playing(), [judge(text), T0]), { type: 'leave' });
      expect(next.state.phase).toEqual({ kind: 'idle' });
      expect(next.send).toEqual([result(me, to, text), direct('leave', me, to)]);
    }
    expect(step(playing(), { type: 'leave' }).send).toEqual([direct('leave', me, to)]);
  });

  it('says nothing on leaving when the partner already left', () => {
    const alone = receive(after(hostPlaying(), [judge('hh'), T0]), direct('leave', MID, LOW)).state;
    const next = step(alone, { type: 'leave' });
    expect(next.state.phase).toEqual({ kind: 'idle' });
    expect(next.send).toEqual([]);
  });

  it('lets both sides know everything after one clean tick, whatever was lost before', () => {
    const texts = [FULL, 'mhhmhhmmhh'];
    const losses = fc.array(fc.boolean(), { minLength: 20, maxLength: 20 });
    fc.assert(
      fc.property(losses, (lost) => {
        const states = [hostPlaying(), guestPlaying()];
        const deliver = (send: readonly DuoMessage[], to: number) => {
          for (const message of send) {
            const wired = DuoMessageSchema.parse(JSON.parse(JSON.stringify(message)));
            states[to] = receive(states[to]!, wired).state;
          }
        };
        const act = (who: number, event: DuoEvent, drop: boolean) => {
          const next = step(states[who]!, event);
          states[who] = next.state;
          if (!drop) deliver(next.send, 1 - who);
        };
        lost.forEach((drop, i) => {
          act(i % 2, judge(texts[i % 2]!.slice(0, Math.floor(i / 2) + 1)), drop);
        });
        act(0, tick, false);
        act(1, tick, false);
        expect(states[0]!.phase).toMatchObject({ theirs: marks(texts[1]!) });
        expect(states[1]!.phase).toMatchObject({ theirs: marks(texts[0]!) });
      }),
    );
  });
});

describe('joining over a lossy network', () => {
  it('asks again on every tick without extending the deadline', () => {
    const waiting = joining();
    for (const nowMs of [T0 + 1000, T0 + 4999]) {
      const next = step(waiting, tick, nowMs);
      expect(next.state).toBe(waiting);
      expect(next.send).toEqual([direct('accept', MID, LOW)]);
    }
    const late = step(waiting, tick, T0 + 5000);
    expect(late.state.phase).toEqual({ kind: 'idle' });
    expect(late.send).toEqual([direct('leave', MID, LOW)]);
  });

  it.each(['accept', 'start'])('recovers from a lost %s', (lost) => {
    let guest = joining();
    let host = inviting(LOW);
    if (lost === 'start') host = receive(host, direct('accept', MID, LOW)).state;
    const [again] = step(guest, tick, T0 + 1000).send;
    if (!again) throw new Error('the guest did not ask again');
    const reply = receive(host, again, T0 + 1100);
    expect(reply.state.phase).toMatchObject({ kind: 'playing', role: 0, partnerId: MID });
    const [start] = reply.send;
    if (!start) throw new Error('the host did not answer');
    guest = receive(guest, start, T0 + 1200).state;
    expect(guest.phase).toMatchObject({ kind: 'playing', role: 1, partnerId: LOW });
  });
});

describe('inviting while someone already invited me', () => {
  const invite: DuoEvent = { type: 'invite', roundId: THIRD_ROUND, offer };

  it('accepts the waiting invite instead, with the terms of the host', () => {
    // Chế độ dễ và seed khác nhau vẫn là cùng một trò ở cùng một nơi.
    const terms = { easy: true, seed: 99 };
    const invited = receive(createDuo(MID), inviteFrom(LOW, ROUND, terms)).state;
    const next = step(invited, invite, T0 + 29_999);
    expect(next.state).toEqual({
      me: MID,
      phase: {
        kind: 'joining',
        roundId: ROUND,
        hostId: LOW,
        offer: { ...offer, ...terms },
        sentAtMs: T0 + 29_999,
      },
      invites: [],
    });
    expect(next.send).toEqual([direct('accept', MID, LOW)]);
  });

  it.each([
    [LOW, HIGH],
    [HIGH, LOW],
  ])('picks the newest of several and keeps the rest (%s first)', (older, newer) => {
    let state = receive(createDuo(MID), inviteFrom(older)).state;
    state = receive(state, inviteFrom(newer, OTHER_ROUND), T0 + 10).state;
    // Mới nhất nhưng khác nơi thì không được chọn.
    const elsewhere = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    state = receive(state, inviteFrom(elsewhere, elsewhere, { placeId: 'du-gia' }), T0 + 20).state;
    const next = step(state, invite, T0 + 30);
    expect(next.state.phase).toMatchObject({
      kind: 'joining',
      roundId: OTHER_ROUND,
      hostId: newer,
    });
    expect(next.state.invites.map(({ from }) => from)).toEqual([older, elsewhere]);
    expect(next.send).toEqual([direct('accept', MID, newer, OTHER_ROUND)]);
  });

  it.each([
    ['has expired', {}, T0 + 30_000],
    ['is for another game', { gameId: 'shuttlecock' }, T0],
    ['is for another place', { placeId: 'du-gia' }, T0],
  ] as const)('opens a new round when the waiting invite %s', (_, change, nowMs) => {
    const invited = receive(createDuo(MID), inviteFrom(LOW, ROUND, change)).state;
    const next = step(invited, invite, nowMs);
    expect(next.state.phase).toMatchObject({ kind: 'inviting', roundId: THIRD_ROUND, offer });
    expect(next.send).toEqual([inviteFrom(MID, THIRD_ROUND)]);
  });
});

describe('inviting each other at the same time', () => {
  it('gives way to the smaller id: withdraws, then accepts', () => {
    const theirs = { easy: true, seed: 99 };
    const next = receive(inviting(MID), inviteFrom(LOW, OTHER_ROUND, theirs), T0 + 50);
    expect(next.state).toEqual({
      me: MID,
      phase: {
        kind: 'joining',
        roundId: OTHER_ROUND,
        hostId: LOW,
        offer: { ...offer, ...theirs },
        sentAtMs: T0 + 50,
      },
      invites: [],
    });
    expect(next.send).toEqual([
      { type: 'leave', roundId: ROUND, from: MID, to: null },
      direct('accept', MID, LOW, OTHER_ROUND),
    ]);
  });

  it('keeps inviting when the other id is larger', () => {
    const mine = inviting(MID);
    const next = receive(mine, inviteFrom(HIGH, OTHER_ROUND), T0 + 50);
    expect(next.state.phase).toEqual(mine.phase);
    expect(next.state.invites.map(({ from }) => from)).toEqual([HIGH]);
    expect(next.send).toEqual([]);
  });

  it.each([{ gameId: 'shuttlecock' }, { placeId: 'du-gia' }] as const)(
    'only stores an invite for something else: %j',
    (change) => {
      const mine = inviting(MID);
      const next = receive(mine, inviteFrom(LOW, OTHER_ROUND, change));
      expect(next.state.phase).toEqual(mine.phase);
      expect(next.state.invites.map(({ from }) => from)).toEqual([LOW]);
      expect(next.send).toEqual([]);
    },
  );

  it('never abandons a round that was already accepted', () => {
    const waiting = joining(HIGH, MID);
    const playing = receive(waiting, direct('start', MID, HIGH)).state;
    for (const state of [waiting, playing]) {
      const next = receive(state, inviteFrom(LOW, OTHER_ROUND));
      expect(next.state.phase).toEqual(state.phase);
      expect(next.send).toEqual([]);
    }
  });

  it.each([
    ['the smaller id first', [LOW, MID]],
    ['the larger id first', [MID, LOW]],
  ] as const)('ends in one shared round, delivering %s', (_, order) => {
    const rounds = { [LOW]: ROUND, [MID]: OTHER_ROUND };
    const states = new Map<string, DuoState>();
    const wire: DuoMessage[] = [];
    const act = (id: string, event: DuoEvent) => {
      const next = step(states.get(id) ?? createDuo(id), event);
      states.set(id, next.state);
      wire.push(...next.send);
    };
    for (const id of order) act(id, { type: 'invite', roundId: rounds[id], offer });
    for (let message = wire.shift(); message; message = wire.shift()) {
      for (const id of order) act(id, { type: 'receive', message });
    }
    const phase = { kind: 'playing', roundId: ROUND, partnerLeft: false };
    expect(states.get(LOW)).toMatchObject({ phase: { ...phase, role: 0 }, invites: [] });
    expect(states.get(MID)).toMatchObject({ phase: { ...phase, role: 1 }, invites: [] });
  });
});
