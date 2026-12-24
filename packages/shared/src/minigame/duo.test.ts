import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

interface RhythmNote {
  readonly atMs: number;
  readonly lane: number;
}
type RhythmJudgement = 'hit' | 'miss';
interface RhythmTiming {
  readonly windowMs: number;
  readonly spoilMs: number;
}
interface RhythmState extends RhythmTiming {
  readonly notes: readonly RhythmNote[];
  readonly judged: readonly RhythmJudgement[];
}
type Merged = readonly (RhythmJudgement | null)[];
type DuoRole = 0 | 1;
interface DuoOffer {
  gameId: 'pound-cake' | 'shuttlecock';
  placeId: string;
  easy: boolean;
  seed: number;
}
type DuoMessage =
  | { type: 'invite'; roundId: string; from: string; offer: DuoOffer }
  | { type: 'accept' | 'start'; roundId: string; from: string; to: string }
  | { type: 'judged'; roundId: string; from: string; to: string; judged: string }
  | { type: 'leave'; roundId: string; from: string; to: string | null };
interface DuoInvite {
  roundId: string;
  from: string;
  offer: DuoOffer;
  receivedAtMs: number;
}
type DuoPhase =
  | { kind: 'idle' }
  | { kind: 'inviting'; roundId: string; offer: DuoOffer; sentAtMs: number }
  | { kind: 'joining'; roundId: string; hostId: string; offer: DuoOffer; sentAtMs: number }
  | {
      kind: 'playing';
      roundId: string;
      partnerId: string;
      role: DuoRole;
      offer: DuoOffer;
      theirs: readonly RhythmJudgement[];
      mine: readonly RhythmJudgement[];
      absentSinceMs: number | null;
      partnerLeft: boolean;
    };
interface DuoState {
  readonly me: string;
  readonly phase: DuoPhase;
  readonly invites: readonly DuoInvite[];
}
type DuoEvent =
  | { type: 'invite'; roundId: string; offer: DuoOffer }
  | { type: 'accept'; roundId: string }
  | { type: 'leave' }
  | { type: 'judged'; judged: readonly RhythmJudgement[] }
  | { type: 'receive'; message: DuoMessage }
  | { type: 'members'; ids: readonly string[] }
  | { type: 'tick' };
interface DuoStep {
  state: DuoState;
  send: readonly DuoMessage[];
}
interface DuoModule {
  DUO_INVITE_TTL_MS: number;
  DUO_START_TIMEOUT_MS: number;
  DuoMessageSchema: {
    parse(input: unknown): DuoMessage;
    safeParse(input: unknown): { success: boolean };
  };
  duoNotes(notes: readonly RhythmNote[], role: DuoRole): readonly RhythmNote[];
  mergeDuo(options: {
    total: number;
    role: DuoRole;
    mine: readonly RhythmJudgement[];
    theirs: readonly RhythmJudgement[];
  }): Merged;
  duoJudged(merged: Merged): readonly RhythmJudgement[];
  createDuo(me: string): DuoState;
  stepDuo(state: DuoState, event: DuoEvent, nowMs: number): DuoStep;
  createRhythm(options: { notes: readonly RhythmNote[] } & RhythmTiming): RhythmState;
  advanceRhythm(state: RhythmState, elapsedMs: number): RhythmState;
  pressRhythm(state: RhythmState, lane: number, elapsedMs: number): RhythmState;
  poundCakeTiming(easy: boolean): RhythmTiming;
  poundCakeNotes(easy: boolean): readonly RhythmNote[];
  poundCakeScore(judged: readonly RhythmJudgement[]): number;
  shuttlecockTiming(easy: boolean): RhythmTiming;
  shuttlecockNotes(seed: number, easy: boolean): readonly RhythmNote[];
  shuttlecockScore(judged: readonly RhythmJudgement[]): number;
}

// tại sao: đường dẫn nằm trong biến để typecheck vẫn chạy được khi các file này chưa có.
const loadErrors: string[] = [];
const load = (path: string): Promise<object> =>
  import(path).catch((error: unknown) => {
    loadErrors.push(String(error));
    return {};
  });
const mod: Partial<DuoModule> = Object.assign(
  {},
  await load('./duo.ts'),
  await load('./rhythm.ts'),
  await load('./pound-cake.ts'),
  await load('./shuttlecock.ts'),
);

function need<K extends keyof DuoModule>(name: K): DuoModule[K] {
  const value = mod[name];
  if (value === undefined) throw new Error(`Missing ${name}: ${loadErrors.join('; ')}`);
  return value as DuoModule[K];
}

const stepDuo: DuoModule['stepDuo'] = (state, event, nowMs) => need('stepDuo')(state, event, nowMs);
const createDuo: DuoModule['createDuo'] = (me) => need('createDuo')(me);
const receive = (state: DuoState, message: DuoMessage, nowMs: number) =>
  stepDuo(state, { type: 'receive', message }, nowMs);

const HOST = '11111111-1111-4111-8111-111111111111';
const GUEST = '22222222-2222-4222-8222-222222222222';
const STRANGER = '33333333-3333-4333-8333-333333333333';
const ROUND = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_ROUND = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const offer: DuoOffer = { gameId: 'pound-cake', placeId: 'meo-vac', easy: false, seed: 7 };
const otherOffer: DuoOffer = { gameId: 'shuttlecock', placeId: 'cot-co', easy: true, seed: 8 };

const invite: DuoMessage = { type: 'invite', roundId: ROUND, from: HOST, offer };
const accept: DuoMessage = { type: 'accept', roundId: ROUND, from: GUEST, to: HOST };
const start: DuoMessage = { type: 'start', roundId: ROUND, from: HOST, to: GUEST };
const leaveTo = (from: string, to: string | null, roundId = ROUND): DuoMessage => ({
  type: 'leave',
  roundId,
  from,
  to,
});
const judgedMsg = (from: string, to: string, judged: string, roundId = ROUND): DuoMessage => ({
  type: 'judged',
  roundId,
  from,
  to,
  judged,
});

const judgedOf = (text: string): RhythmJudgement[] =>
  [...text].map((mark) => (mark === 'h' ? 'hit' : 'miss'));

const T0 = 1000;
const inviting = () =>
  stepDuo(createDuo(HOST), { type: 'invite', roundId: ROUND, offer }, T0).state;
const invited = () => receive(createDuo(GUEST), invite, T0).state;
const joining = () => stepDuo(invited(), { type: 'accept', roundId: ROUND }, T0).state;
const hostPlaying = () => receive(inviting(), accept, T0).state;
const guestPlaying = () => receive(joining(), start, T0).state;

/** Đúng object cũ và không gửi gì: tin hoặc thao tác bị bỏ qua hoàn toàn. */
function expectIgnored(state: DuoState, event: DuoEvent, nowMs = T0): void {
  const step = stepDuo(state, event, nowMs);
  expect(step.state).toBe(state);
  expect(step.send).toEqual([]);
}
const expectMessageIgnored = (state: DuoState, message: DuoMessage) =>
  expectIgnored(state, { type: 'receive', message });

function theirsOf(state: DuoState): readonly RhythmJudgement[] {
  if (state.phase.kind !== 'playing') throw new Error(`Not playing: ${state.phase.kind}`);
  return state.phase.theirs;
}

describe('duo constants', () => {
  it('expires invites after 30 s and unanswered joins after 5 s', () => {
    expect(mod.DUO_INVITE_TTL_MS).toBe(30_000);
    expect(mod.DUO_START_TIMEOUT_MS).toBe(5000);
  });
});

describe('sharing the notes', () => {
  const notes = [10, 20, 30, 40, 50].map((atMs, lane) => ({ atMs, lane }));

  it('gives even notes to the host and odd notes to the guest', () => {
    expect(need('duoNotes')(notes, 0)).toEqual([notes[0], notes[2], notes[4]]);
    expect(need('duoNotes')(notes, 1)).toEqual([notes[1], notes[3]]);
  });

  it.each([
    [0, ['hit', 'miss', 'hit', null, null]],
    [1, ['miss', 'hit', null, 'hit', null]],
  ] as const)('merges what is known so far for role %i', (role, merged) => {
    const mine = judgedOf('hh');
    const theirs = judgedOf('m');
    expect(need('mergeDuo')({ total: 5, role, mine, theirs })).toEqual(merged);
  });

  it('is all unknown before anything is judged', () => {
    expect(need('mergeDuo')({ total: 3, role: 0, mine: [], theirs: [] })).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('counts unknown notes as misses', () => {
    expect(need('duoJudged')(['hit', null, 'miss', 'hit', null])).toEqual(judgedOf('hmmhm'));
    expect(need('duoJudged')([])).toEqual([]);
  });

  it('merges two full halves back into the original, from either side', () => {
    const judgements = fc.array(fc.constantFrom<RhythmJudgement>('hit', 'miss'), { maxLength: 24 });
    fc.assert(
      fc.property(judgements, (all) => {
        const even = all.filter((_, i) => i % 2 === 0);
        const odd = all.filter((_, i) => i % 2 === 1);
        const total = all.length;
        const host = need('mergeDuo')({ total, role: 0, mine: even, theirs: odd });
        const guest = need('mergeDuo')({ total, role: 1, mine: odd, theirs: even });
        expect(host).toEqual(all);
        expect(guest).toEqual(all);
        expect(need('duoJudged')(host)).toEqual(all);
      }),
    );
  });

  it.each([false, true])('leaves each half playable as its own rhythm: easy=%s', (easy) => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffff_ffff }), (seed) => {
        for (const role of [0, 1] as const) {
          const cake = need('duoNotes')(need('poundCakeNotes')(easy), role);
          const rally = need('duoNotes')(need('shuttlecockNotes')(seed, easy), role);
          const createRhythm = need('createRhythm');
          expect(
            createRhythm({ notes: cake, ...need('poundCakeTiming')(easy) }).notes,
          ).toHaveLength(10);
          expect(
            createRhythm({ notes: rally, ...need('shuttlecockTiming')(easy) }).notes,
          ).toHaveLength(10);
        }
      }),
    );
  });
});

describe('DuoMessageSchema', () => {
  const ok = (input: unknown) => need('DuoMessageSchema').safeParse(input).success;
  const valid: readonly DuoMessage[] = [
    invite,
    accept,
    start,
    judgedMsg(HOST, GUEST, 'hm'),
    leaveTo(HOST, GUEST),
    leaveTo(HOST, null),
  ];

  it.each(valid)('accepts $type unchanged', (message) => {
    expect(need('DuoMessageSchema').parse(message)).toEqual(message);
  });

  it.each(valid)('rejects unknown keys and bad ids in $type', (message) => {
    expect(ok(message)).toBe(true);
    expect(ok({ ...message, extra: 1 })).toBe(false);
    expect(ok({ ...message, roundId: 'round-1' })).toBe(false);
    expect(ok({ ...message, from: 'not-a-uuid' })).toBe(false);
    expect(ok({ ...message, roundId: undefined })).toBe(false);
  });

  it.each([accept, start, judgedMsg(HOST, GUEST, 'h'), leaveTo(HOST, GUEST)])(
    'needs a real recipient in $type',
    (message) => {
      expect(ok({ ...message, to: 'not-a-uuid' })).toBe(false);
      expect(ok({ ...message, to: undefined })).toBe(false);
      // Chỉ "leave" mới được báo cả phòng.
      expect(ok({ ...message, to: null })).toBe(message.type === 'leave');
    },
  );

  it.each([
    ['', true],
    ['h', true],
    ['hmhmhmhmhm', true],
    ['hmhmhmhmhmh', false],
    ['hx', false],
    ['H', false],
  ])('judged %j is valid: %s', (judged, expected) => {
    expect(ok(judgedMsg(HOST, GUEST, judged))).toBe(expected);
  });

  it.each([
    [{ seed: 0 }, true],
    [{ seed: 0xffff_ffff }, true],
    [{ seed: 0x1_0000_0000 }, false],
    [{ seed: -1 }, false],
    [{ seed: 1.5 }, false],
    [{ gameId: 'shuttlecock' }, true],
    [{ gameId: 'khen' }, false],
    [{ placeId: 'p' }, true],
    [{ placeId: 'p'.repeat(100) }, true],
    [{ placeId: 'p'.repeat(101) }, false],
    [{ placeId: '' }, false],
    [{ easy: 'yes' }, false],
    [{ extra: 1 }, false],
  ])('offer with %j is valid: %s', (change, expected) => {
    expect(ok({ ...invite, offer: { ...offer, ...change } })).toBe(expected);
  });

  it.each([null, 'invite', {}, { ...accept, type: 'hello' }])('rejects %j', (input) => {
    expect(ok(input)).toBe(false);
  });
});

describe('stepDuo: inviting', () => {
  it('starts idle with no invites', () => {
    expect(createDuo(HOST)).toEqual({ me: HOST, phase: { kind: 'idle' }, invites: [] });
  });

  it('announces an invite from idle', () => {
    const step = stepDuo(createDuo(HOST), { type: 'invite', roundId: ROUND, offer }, T0);
    expect(step.state.phase).toEqual({ kind: 'inviting', roundId: ROUND, offer, sentAtMs: T0 });
    expect(step.send).toEqual([invite]);
  });

  it('does not invite while busy', () => {
    const event: DuoEvent = { type: 'invite', roundId: OTHER_ROUND, offer: otherOffer };
    for (const busy of [inviting(), joining(), hostPlaying()]) expectIgnored(busy, event);
  });
});

describe('stepDuo: received invites', () => {
  it('stores an invite without answering it', () => {
    const step = receive(createDuo(GUEST), invite, T0);
    expect(step.state).toEqual({
      me: GUEST,
      phase: { kind: 'idle' },
      invites: [{ roundId: ROUND, from: HOST, offer, receivedAtMs: T0 }],
    });
    expect(step.send).toEqual([]);
  });

  it('keeps only the newest invite of each host', () => {
    const newer: DuoMessage = { ...invite, roundId: OTHER_ROUND, offer: otherOffer };
    let state = receive(invited(), { ...invite, from: STRANGER }, T0 + 1).state;
    state = receive(state, newer, T0 + 2).state;
    expect(state.invites).toHaveLength(2);
    expect(state.invites.filter(({ from }) => from === HOST)).toEqual([
      { roundId: OTHER_ROUND, from: HOST, offer: otherOffer, receivedAtMs: T0 + 2 },
    ]);
    expect(state.invites.filter(({ from }) => from === STRANGER)).toEqual([
      { roundId: ROUND, from: STRANGER, offer, receivedAtMs: T0 + 1 },
    ]);
  });

  it('still stores invites while busy', () => {
    const fromStranger: DuoMessage = { ...invite, roundId: OTHER_ROUND, from: STRANGER };
    for (const busy of [inviting(), joining(), hostPlaying(), guestPlaying()]) {
      const step = receive(busy, fromStranger, T0);
      expect(step.state.phase).toEqual(busy.phase);
      expect(step.state.invites).toEqual([
        { roundId: OTHER_ROUND, from: STRANGER, offer, receivedAtMs: T0 },
      ]);
      expect(step.send).toEqual([]);
    }
  });
});

describe('stepDuo: accepting', () => {
  it('joins the host and uses the invite up', () => {
    const step = stepDuo(invited(), { type: 'accept', roundId: ROUND }, T0 + 50);
    expect(step.state).toEqual({
      me: GUEST,
      phase: { kind: 'joining', roundId: ROUND, hostId: HOST, offer, sentAtMs: T0 + 50 },
      invites: [],
    });
    expect(step.send).toEqual([accept]);
  });

  it('keeps the invites of other hosts', () => {
    const two = receive(invited(), { ...invite, roundId: OTHER_ROUND, from: STRANGER }, T0).state;
    const { state } = stepDuo(two, { type: 'accept', roundId: ROUND }, T0);
    expect(state.invites.map(({ from }) => from)).toEqual([STRANGER]);
  });

  it('works until just before the invite expires', () => {
    const event: DuoEvent = { type: 'accept', roundId: ROUND };
    expect(stepDuo(invited(), event, T0 + 29_999).state.phase.kind).toBe('joining');
    const late = stepDuo(invited(), event, T0 + 30_000);
    expect(late.state.phase).toEqual({ kind: 'idle' });
    expect(late.send).toEqual([]);
  });

  it('ignores an unknown round, and any accept while busy', () => {
    expectIgnored(invited(), { type: 'accept', roundId: OTHER_ROUND });
    const fromStranger: DuoMessage = { ...invite, roundId: OTHER_ROUND, from: STRANGER };
    for (const state of [inviting(), joining(), hostPlaying()]) {
      const busy = receive(state, fromStranger, T0).state;
      expectIgnored(busy, { type: 'accept', roundId: OTHER_ROUND });
    }
  });
});

describe('stepDuo: starting', () => {
  it('starts as the host with the first guest who accepts', () => {
    const step = receive(inviting(), accept, T0 + 80);
    expect(step.state.phase).toEqual({
      kind: 'playing',
      roundId: ROUND,
      partnerId: GUEST,
      role: 0,
      offer,
      theirs: [],
      mine: [],
      absentSinceMs: null,
      partnerLeft: false,
    });
    expect(step.send).toEqual([start]);
  });

  it('sends a second guest away without touching the round', () => {
    const playing = hostPlaying();
    const step = receive(playing, { ...accept, from: STRANGER }, T0);
    expect(step.state).toBe(playing);
    expect(step.send).toEqual([leaveTo(HOST, STRANGER)]);
  });

  it('repeats the start when the same guest accepts again', () => {
    const playing = receive(hostPlaying(), judgedMsg(GUEST, HOST, 'h'), T0).state;
    const step = receive(playing, accept, T0);
    expect(step.state).toBe(playing);
    expect(step.send).toEqual([start]);
  });

  it('ignores an accept for another round, another person, or no invite at all', () => {
    expectMessageIgnored(inviting(), { ...accept, roundId: OTHER_ROUND });
    expectMessageIgnored(inviting(), { ...accept, to: STRANGER });
    expectMessageIgnored(createDuo(HOST), accept);
    expectMessageIgnored(hostPlaying(), { ...accept, from: STRANGER, roundId: OTHER_ROUND });
    expectMessageIgnored(hostPlaying(), { ...accept, from: STRANGER, to: GUEST });
  });

  it('starts as the guest when the host confirms', () => {
    const step = receive(joining(), start, T0 + 90);
    expect(step.state.phase).toEqual({
      kind: 'playing',
      roundId: ROUND,
      partnerId: HOST,
      role: 1,
      offer,
      theirs: [],
      mine: [],
      absentSinceMs: null,
      partnerLeft: false,
    });
    expect(step.send).toEqual([]);
  });

  it('ignores a repeated start without losing the partner results', () => {
    const playing = receive(guestPlaying(), judgedMsg(HOST, GUEST, 'hm'), T0).state;
    expectMessageIgnored(playing, start);
    expect(theirsOf(playing)).toEqual(['hit', 'miss']);
  });

  it('ignores a start from a stranger, for another round or person, or before accepting', () => {
    expectMessageIgnored(joining(), { ...start, from: STRANGER });
    expectMessageIgnored(joining(), { ...start, roundId: OTHER_ROUND });
    expectMessageIgnored(joining(), { ...start, to: STRANGER });
    expectMessageIgnored(invited(), start);
  });
});

describe('stepDuo: sharing results', () => {
  it.each([
    ['host', hostPlaying, HOST, GUEST],
    ['guest', guestPlaying, GUEST, HOST],
  ] as const)('sends everything the %s has judged so far', (_, playing, from, to) => {
    const state = playing();
    const step = stepDuo(state, { type: 'judged', judged: judgedOf('hmh') }, T0);
    expect(step.send).toEqual([judgedMsg(from, to, 'hmh')]);
    expect(step.state).toEqual({ ...state, phase: { ...state.phase, mine: judgedOf('hmh') } });
  });

  it('sends nothing when not playing or when the partner has left', () => {
    const event: DuoEvent = { type: 'judged', judged: judgedOf('h') };
    const alone = receive(hostPlaying(), leaveTo(GUEST, HOST), T0).state;
    for (const state of [createDuo(HOST), inviting(), joining(), alone]) {
      expectIgnored(state, event);
    }
  });

  it('takes longer results that continue the known ones', () => {
    let state = receive(hostPlaying(), judgedMsg(GUEST, HOST, 'h'), T0).state;
    expect(theirsOf(state)).toEqual(['hit']);
    // Tin "hm" bị mất: tin tích luỹ kế tiếp vẫn bù đủ.
    const step = receive(state, judgedMsg(GUEST, HOST, 'hmh'), T0);
    state = step.state;
    expect(theirsOf(state)).toEqual(['hit', 'miss', 'hit']);
    expect(step.send).toEqual([]);
  });

  it.each([
    ['repeated', 'hm'],
    ['late', 'h'],
    ['empty', ''],
    ['same length but different', 'hh'],
    ['longer but rewriting the past', 'mmh'],
  ])('ignores a %s result', (_, judged) => {
    const state = receive(hostPlaying(), judgedMsg(GUEST, HOST, 'hm'), T0).state;
    expectMessageIgnored(state, judgedMsg(GUEST, HOST, judged));
  });

  it('ignores results from a stranger, for another round or person, or before playing', () => {
    const state = hostPlaying();
    expectMessageIgnored(state, judgedMsg(STRANGER, HOST, 'h'));
    expectMessageIgnored(state, judgedMsg(GUEST, HOST, 'h', OTHER_ROUND));
    expectMessageIgnored(state, judgedMsg(GUEST, STRANGER, 'h'));
    expectMessageIgnored(joining(), judgedMsg(HOST, GUEST, 'h'));
    expectMessageIgnored(inviting(), judgedMsg(GUEST, HOST, 'h'));
  });
});

describe('stepDuo: leaving', () => {
  it.each([
    ['inviting', inviting, leaveTo(HOST, null)],
    ['joining', joining, leaveTo(GUEST, HOST)],
    ['playing as host', hostPlaying, leaveTo(HOST, GUEST)],
    ['playing as guest', guestPlaying, leaveTo(GUEST, HOST)],
  ] as const)('goes idle and tells the right people when %s', (_, make, message) => {
    const step = stepDuo(make(), { type: 'leave' }, T0);
    expect(step.state.phase).toEqual({ kind: 'idle' });
    expect(step.send).toEqual([message]);
  });

  it('tells nobody when idle or when the partner already left', () => {
    expectIgnored(invited(), { type: 'leave' });
    const alone = receive(hostPlaying(), leaveTo(GUEST, HOST), T0).state;
    const step = stepDuo(alone, { type: 'leave' }, T0);
    expect(step.state.phase).toEqual({ kind: 'idle' });
    expect(step.send).toEqual([]);
  });

  it.each([GUEST, null])('stops joining when the host leaves (to %s)', (to) => {
    const step = receive(joining(), leaveTo(HOST, to), T0);
    expect(step.state.phase).toEqual({ kind: 'idle' });
    expect(step.send).toEqual([]);
  });

  it.each([HOST, null])('keeps playing alone when the partner leaves (to %s)', (to) => {
    const before = receive(hostPlaying(), judgedMsg(GUEST, HOST, 'hm'), T0).state;
    const step = receive(before, leaveTo(GUEST, to), T0);
    expect(step.state.phase).toEqual({ ...before.phase, partnerLeft: true });
    expect(step.send).toEqual([]);
    expectMessageIgnored(step.state, leaveTo(GUEST, to));
  });

  it.each([GUEST, null])('withdraws the matching invite (to %s)', (to) => {
    expect(receive(invited(), leaveTo(HOST, to), T0).state.invites).toEqual([]);
  });

  it('keeps invites when the round, the sender or the recipient differs', () => {
    expectMessageIgnored(invited(), leaveTo(HOST, null, OTHER_ROUND));
    expectMessageIgnored(invited(), leaveTo(STRANGER, null));
    expectMessageIgnored(invited(), leaveTo(HOST, STRANGER));
  });

  it('ignores a leave from a stranger, for someone else, or from an older round', () => {
    for (const state of [inviting(), joining(), hostPlaying(), guestPlaying()]) {
      expectMessageIgnored(state, leaveTo(STRANGER, state.me));
      expectMessageIgnored(state, leaveTo(STRANGER, null));
    }
    expectMessageIgnored(joining(), leaveTo(HOST, STRANGER));
    expectMessageIgnored(hostPlaying(), leaveTo(GUEST, STRANGER));
    expectMessageIgnored(joining(), leaveTo(HOST, null, OTHER_ROUND));
    expectMessageIgnored(hostPlaying(), leaveTo(GUEST, HOST, OTHER_ROUND));
  });
});

describe('stepDuo: room members', () => {
  const members = (...ids: string[]): DuoEvent => ({ type: 'members', ids });

  it('drops the invites of people who are gone', () => {
    const two = receive(invited(), { ...invite, roundId: OTHER_ROUND, from: STRANGER }, T0).state;
    const step = stepDuo(two, members(GUEST, STRANGER), T0);
    expect(step.state.invites.map(({ from }) => from)).toEqual([STRANGER]);
    expect(step.send).toEqual([]);
  });

  it('stops joining a host who is gone', () => {
    const step = stepDuo(joining(), members(GUEST, STRANGER), T0);
    expect(step.state.phase).toEqual({ kind: 'idle' });
    expect(step.send).toEqual([]);
  });

  it('waits for a partner who dropped out of the room', () => {
    const playing = guestPlaying();
    const step = stepDuo(playing, members(GUEST), T0);
    expect(step.state.phase).toEqual({ ...playing.phase, absentSinceMs: T0 });
    expect(step.send).toEqual([]);
    expectIgnored(step.state, members(GUEST));
  });

  it('changes nothing while everyone involved is still here', () => {
    for (const state of [invited(), inviting(), joining(), hostPlaying(), guestPlaying()]) {
      expectIgnored(state, members(HOST, GUEST));
    }
  });
});

describe('stepDuo: time', () => {
  const tick: DuoEvent = { type: 'tick' };

  it('removes an invite exactly when it expires', () => {
    expectIgnored(invited(), tick, T0 + 29_999);
    const step = stepDuo(invited(), tick, T0 + 30_000);
    expect(step.state.invites).toEqual([]);
    expect(step.send).toEqual([]);
  });

  it('removes only the invites that expired', () => {
    const later: DuoMessage = { ...invite, roundId: OTHER_ROUND, from: STRANGER };
    const two = receive(invited(), later, T0 + 10_000).state;
    const { state } = stepDuo(two, tick, T0 + 30_000);
    expect(state.invites.map(({ from }) => from)).toEqual([STRANGER]);
  });

  // Hợp đồng ghi "quá" hạn cho hai pha này, nên đúng biên không bị ràng buộc ở đây.
  it('withdraws an unanswered invite after 30 s', () => {
    expectIgnored(inviting(), tick, T0 + 29_999);
    const step = stepDuo(inviting(), tick, T0 + 30_001);
    expect(step.state.phase).toEqual({ kind: 'idle' });
    expect(step.send).toEqual([leaveTo(HOST, null)]);
  });

  it('gives up joining after 5 s without a start', () => {
    const waiting = joining();
    const early = stepDuo(waiting, tick, T0 + 4999);
    expect(early.state).toBe(waiting);
    expect(early.send).toEqual([accept]);
    const step = stepDuo(joining(), tick, T0 + 5001);
    expect(step.state.phase).toEqual({ kind: 'idle' });
    expect(step.send).toEqual([leaveTo(GUEST, HOST)]);
  });

  it('never times out an idle player or a running round', () => {
    for (const state of [createDuo(HOST), hostPlaying(), guestPlaying()]) {
      expectIgnored(state, tick, T0 + 600_000);
    }
  });
});

describe('stepDuo: own echoes', () => {
  it('ignores every message sent by oneself', () => {
    const self = (me: string): readonly DuoMessage[] => [
      { ...invite, from: me },
      { ...accept, from: me, to: me },
      { ...start, from: me, to: me },
      judgedMsg(me, me, 'h'),
      leaveTo(me, me),
      leaveTo(me, null),
    ];
    const states = [
      createDuo(HOST),
      inviting(),
      invited(),
      joining(),
      hostPlaying(),
      guestPlaying(),
    ];
    for (const state of states) {
      for (const message of self(state.me)) expectMessageIgnored(state, message);
    }
  });
});

describe('two machines playing one round', () => {
  // Trễ mạng nhỏ hơn thời gian còn lại sau nốt cuối, nên cả hai bên phải nhận đủ kết quả.
  const LATENCY_MS = 120;
  const MISSED = new Set([3, 8, 13]);

  function playTogether(gameOffer: DuoOffer, limitMs: number) {
    const { easy, seed, gameId } = gameOffer;
    const cake = gameId === 'pound-cake';
    const notes = cake ? need('poundCakeNotes')(easy) : need('shuttlecockNotes')(seed, easy);
    const timing = cake ? need('poundCakeTiming')(easy) : need('shuttlecockTiming')(easy);
    const states = new Map([HOST, GUEST].map((id) => [id, createDuo(id)]));
    const wire: { atMs: number; message: DuoMessage }[] = [];
    const act = (id: string, event: DuoEvent, nowMs: number) => {
      const step = stepDuo(states.get(id)!, event, nowMs);
      states.set(id, step.state);
      for (const message of step.send) {
        // Đi qua JSON và schema như tin thật.
        const wired = need('DuoMessageSchema').parse(JSON.parse(JSON.stringify(message)));
        wire.push({ atMs: nowMs + LATENCY_MS, message: wired });
      }
    };
    // Kênh phòng phát cho mọi người, kể cả người không phải đích; mỗi tin tới hai lần.
    const deliver = (nowMs: number) => {
      while (wire.length > 0 && wire[0]!.atMs <= nowMs) {
        const { message } = wire.shift()!;
        for (const id of [HOST, GUEST, HOST, GUEST]) act(id, { type: 'receive', message }, nowMs);
      }
    };

    act(HOST, { type: 'invite', roundId: ROUND, offer: gameOffer }, 0);
    deliver(LATENCY_MS);
    act(GUEST, { type: 'accept', roundId: ROUND }, 1000);
    deliver(1000 + LATENCY_MS);
    deliver(1000 + 2 * LATENCY_MS);

    const beginMs = 2000;
    const players = ([HOST, GUEST] as const).map((id) => {
      const { phase } = states.get(id)!;
      if (phase.kind !== 'playing') throw new Error(`${id} is ${phase.kind}`);
      expect(phase.offer).toEqual(gameOffer);
      const own = need('duoNotes')(notes, phase.role);
      const rhythm = need('createRhythm')({ notes: own, ...timing });
      return { id, role: phase.role, own, rhythm };
    });
    expect(players.map(({ role }) => role)).toEqual([0, 1]);

    // Mọi mốc nốt đều chia hết cho 5 nên bước 5 ms chạm đúng từng nốt.
    for (let elapsed = 0; elapsed < limitMs; elapsed += 5) {
      deliver(beginMs + elapsed);
      for (const player of players) {
        let next = need('advanceRhythm')(player.rhythm, elapsed);
        const index = player.own.findIndex(({ atMs }) => atMs === elapsed);
        if (index >= 0 && !MISSED.has(index * 2 + player.role)) {
          next = need('pressRhythm')(next, player.own[index]!.lane, elapsed);
        }
        if (next !== player.rhythm) {
          player.rhythm = next;
          act(player.id, { type: 'judged', judged: next.judged }, beginMs + elapsed);
        }
      }
    }
    return players.map(({ id, role, rhythm }) =>
      need('mergeDuo')({
        total: notes.length,
        role,
        mine: rhythm.judged,
        theirs: theirsOf(states.get(id)!),
      }),
    );
  }

  const planned = Array.from({ length: 20 }, (_, i): RhythmJudgement =>
    MISSED.has(i) ? 'miss' : 'hit',
  );

  it('ends a cake round with the same 17 hits on both sides', () => {
    const [host, guest] = playTogether(offer, 25_000);
    expect(host).toEqual(planned);
    expect(guest).toEqual(planned);
    expect(need('poundCakeScore')(need('duoJudged')(host!))).toBe(17);
  });

  it('ends an easy shuttlecock round with the same best rally of 6 on both sides', () => {
    const [host, guest] = playTogether(otherOffer, 42_000);
    expect(host).toEqual(planned);
    expect(guest).toEqual(planned);
    expect(need('shuttlecockScore')(need('duoJudged')(guest!))).toBe(6);
  });

  it('reaches the full result whatever order and however often results arrive', () => {
    const full = 'hmhhmhmmhh';
    const prefixes = Array.from({ length: 11 }, (_, i) => full.slice(0, i));
    const arrivals = fc
      .array(fc.constantFrom(...prefixes), { maxLength: 20 })
      .chain((extra) =>
        fc.shuffledSubarray([...prefixes, ...extra], { minLength: 11 + extra.length }),
      );
    fc.assert(
      fc.property(arrivals, (messages) => {
        let state = hostPlaying();
        for (const judged of messages) {
          const known = theirsOf(state).length;
          state = receive(state, judgedMsg(GUEST, HOST, judged), T0).state;
          expect(theirsOf(state)).toHaveLength(Math.max(known, judged.length));
        }
        expect(theirsOf(state)).toEqual(judgedOf(full));
      }),
    );
  });
});
