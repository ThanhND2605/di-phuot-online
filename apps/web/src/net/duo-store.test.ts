import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import {
  advanceRhythm,
  createDuo,
  createRhythm,
  DUO_INVITE_TTL_MS,
  DUO_START_TIMEOUT_MS,
  DuoMessageSchema,
  duoJudged,
  duoNotes,
  mergeDuo,
  POUND_CAKE_CONFIG,
  poundCakeNotes,
  poundCakeScore,
  poundCakeTiming,
  pressRhythm,
  type DuoMessage,
  type DuoOffer,
  type DuoPhase,
  type DuoState,
  type RhythmJudgement,
} from '@phuot/shared';
import type { SignalRoomState, SignalRoomStore } from './chat-store';
import type { SignalKind } from './room-transport';

interface DuoStoreState {
  duo: DuoState | null;
}
interface DuoStore {
  getState(): DuoStoreState;
  subscribe(fn: (state: DuoStoreState) => void): () => void;
  invite(offer: DuoOffer): void;
  accept(roundId: string): void;
  leave(): void;
  judged(judged: readonly RhythmJudgement[]): void;
  dispose(): void;
}
type Factory = (room: SignalRoomStore, deps: { now(): number; randomUUID(): string }) => DuoStore;
function hasFactory(mod: unknown): mod is { createDuoStore: Factory } {
  return (
    typeof mod === 'object' &&
    mod !== null &&
    'createDuoStore' in mod &&
    typeof mod.createDuoStore === 'function'
  );
}
async function factory(): Promise<Factory> {
  // Đường dẫn không phải literal để bộ test vẫn qua typecheck khi module chưa có.
  const path = './duo-store';
  const mod: unknown = await import(path);
  if (!hasFactory(mod)) throw new Error('Expected createDuoStore function');
  return mod.createDuoStore;
}

const ME = '00000000-0000-4000-8000-000000000001';
const PEER = '00000000-0000-4000-8000-000000000002';
const OTHER = '00000000-0000-4000-8000-000000000003';
const STRANGER = '00000000-0000-4000-8000-000000000004';
const uuid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const ROUND = uuid(900);
const OTHER_ROUND = uuid(901);
const MY_ROUND = uuid(1);
// Đồng hồ được tiêm lệch hẳn Date.now để lộ chỗ đọc nhầm đồng hồ hệ thống.
const CLOCK_OFFSET = 1_000_000;
const now = () => Date.now() - CLOCK_OFFSET;
const offer: DuoOffer = { gameId: 'pound-cake', placeId: 'meo-vac', easy: false, seed: 7 };
const otherOffer: DuoOffer = {
  gameId: 'shuttlecock',
  placeId: 'cot-co-lung-cu',
  easy: true,
  seed: 0xffff_ffff,
};

const invite = (from = PEER, roundId = ROUND): DuoMessage => ({
  type: 'invite',
  roundId,
  from,
  offer,
});
const direct = (
  type: 'accept' | 'start' | 'leave',
  roundId: string,
  from: string,
  to: string,
): DuoMessage => ({ type, roundId, from, to });
const result = (roundId: string, from: string, to: string, judged: string): DuoMessage => ({
  type: 'judged',
  roundId,
  from,
  to,
  judged,
});
const marks = (text: string): RhythmJudgement[] =>
  [...text].map((mark) => (mark === 'h' ? 'hit' : 'miss'));
const members = (...ids: string[]): SignalRoomState['members'] =>
  ids.map((userId, i) => ({ userId, nickname: `Rider ${i}`, joinedAt: i, isHost: i === 0 }));
const roomOf = (code: string): NonNullable<SignalRoomState['room']> => ({
  code,
  hostId: ME,
  difficultyId: 'real',
  seed: 777,
  status: 'riding',
});

const cleanups: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(CLOCK_OFFSET + 5000);
});
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
});

async function setup(initial: Partial<SignalRoomState> = {}) {
  const create = await factory();
  let serial = 1;
  const listeners = new Set<(kind: SignalKind, data: unknown) => void>();
  const offSignal = vi.fn();
  const offRoom = vi.fn();
  const sendSignal = vi.fn<SignalRoomState['sendSignal']>().mockResolvedValue(true);
  const room = createStore<SignalRoomState>(() => ({
    status: 'started',
    userId: ME,
    room: roomOf('ABC234'),
    members: members(ME, PEER, OTHER),
    // vi.fn tự bắt promise nó trả về; nối thêm một nhịp để lỗi không ai bắt vẫn lộ ra.
    sendSignal: (kind, data) => sendSignal(kind, data).then((sent) => sent),
    onSignal: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        offSignal();
      };
    },
    ...initial,
  }));
  const store = create(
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
    { now, randomUUID: () => uuid(serial++) },
  );
  cleanups.push(() => store.dispose());
  const changed = vi.fn<(state: DuoStoreState) => void>();
  store.subscribe(changed);
  const receive = (data: unknown, kind = 'duo') => {
    for (const listener of [...listeners]) listener(kind as SignalKind, data);
  };
  return { store, room, changed, receive, sendSignal, offSignal, offRoom };
}
type Harness = Awaited<ReturnType<typeof setup>>;

function duoOf(store: DuoStore): DuoState {
  const { duo } = store.getState();
  if (duo === null) throw new Error('Expected a duo state');
  return duo;
}
const kindOf = (store: DuoStore) => duoOf(store).phase.kind;
function playingOf(store: DuoStore): Extract<DuoPhase, { kind: 'playing' }> {
  const { phase } = duoOf(store);
  if (phase.kind !== 'playing') throw new Error(`Expected playing, got ${phase.kind}`);
  return phase;
}
function hostPlaying({ store, receive, sendSignal, changed }: Harness, roundId = MY_ROUND) {
  store.invite(offer);
  receive(direct('accept', roundId, PEER, ME));
  expect(playingOf(store)).toMatchObject({ roundId, partnerId: PEER, role: 0 });
  sendSignal.mockClear();
  changed.mockClear();
}
function guestJoining({ store, receive, sendSignal, changed }: Harness) {
  receive(invite());
  store.accept(ROUND);
  expect(kindOf(store)).toBe('joining');
  sendSignal.mockClear();
  changed.mockClear();
}
function guestPlaying(harness: Harness) {
  guestJoining(harness);
  harness.receive(direct('start', ROUND, PEER, ME));
  expect(playingOf(harness.store)).toMatchObject({ partnerId: PEER, role: 1 });
  harness.changed.mockClear();
}
function expectIgnored({ store, changed, sendSignal }: Harness, act: () => void) {
  const before = store.getState().duo;
  changed.mockClear();
  sendSignal.mockClear();
  expect(act).not.toThrow();
  expect(store.getState().duo).toBe(before);
  expect(changed).not.toHaveBeenCalled();
  expect(sendSignal).not.toHaveBeenCalled();
}
const busyPhases = [
  ['inviting', (h: Harness) => h.store.invite(offer)],
  ['joining', guestJoining],
  ['playing as host', (h: Harness) => hostPlaying(h)],
  ['playing as guest', guestPlaying],
] as const;

describe('duo store: availability', () => {
  it('starts idle in a started room without a timer, a message or a notification', async () => {
    const { store, changed, sendSignal } = await setup();
    expect(store.getState()).toEqual({ duo: createDuo(ME) });
    expect(vi.getTimerCount()).toBe(0);
    expect(sendSignal).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it.each([
    ['idle', { status: 'idle' }],
    ['busy', { status: 'busy' }],
    ['lobby', { status: 'lobby' }],
    ['no user', { userId: undefined }],
  ] as const)('has no duo and does nothing while %s', async (_, initial) => {
    const harness = await setup(initial);
    const { store, room, receive } = harness;
    expect(store.getState().duo).toBeNull();
    expectIgnored(harness, () => {
      store.invite(offer);
      store.accept(ROUND);
      store.judged(['hit']);
      store.leave();
      receive(invite());
    });
    expect(vi.getTimerCount()).toBe(0);
    room.setState({ status: 'started', userId: ME });
    expect(store.getState().duo).toEqual(createDuo(ME));
    expect(harness.changed).toHaveBeenCalledExactlyOnceWith({ duo: createDuo(ME) });
  });
});

describe('duo store: outgoing', () => {
  it('invites with a fresh round id and the injected clock', async () => {
    const { store, sendSignal, changed } = await setup();
    store.invite(offer);
    expect(duoOf(store).phase).toEqual({
      kind: 'inviting',
      roundId: MY_ROUND,
      offer,
      sentAtMs: 5000,
    });
    expect(sendSignal).toHaveBeenCalledExactlyOnceWith('duo', invite(ME, MY_ROUND));
    expect(changed).toHaveBeenCalledExactlyOnceWith(store.getState());
    store.leave();
    sendSignal.mockClear();
    store.invite(otherOffer);
    expect(sendSignal).toHaveBeenCalledOnce();
    const [, data] = sendSignal.mock.lastCall ?? [];
    const next = DuoMessageSchema.parse(data);
    expect(next).toMatchObject({ type: 'invite', offer: otherOffer });
    expect(next.roundId).not.toBe(MY_ROUND);
  });

  it.each(busyPhases)('does not invite while %s', async (_, enter) => {
    const harness = await setup();
    enter(harness);
    expectIgnored(harness, () => harness.store.invite(otherOffer));
  });

  it('accepts a received invite and starts only when the host confirms', async () => {
    const harness = await setup();
    const { store, receive, sendSignal } = harness;
    receive(invite());
    expect(duoOf(store).invites).toEqual([
      { roundId: ROUND, from: PEER, offer, receivedAtMs: 5000 },
    ]);
    expectIgnored(harness, () => store.accept(OTHER_ROUND));
    store.accept(ROUND);
    expect(sendSignal).toHaveBeenCalledExactlyOnceWith('duo', direct('accept', ROUND, ME, PEER));
    expect(duoOf(store)).toMatchObject({
      phase: { kind: 'joining', roundId: ROUND, hostId: PEER },
      invites: [],
    });
    receive(direct('start', ROUND, PEER, ME));
    expect(playingOf(store)).toMatchObject({ role: 1, partnerId: PEER, offer });
  });

  it.each([
    ['inviting', busyPhases[0][1], { type: 'leave', roundId: MY_ROUND, from: ME, to: null }],
    ['joining', guestJoining, direct('leave', ROUND, ME, PEER)],
    ['playing', guestPlaying, direct('leave', ROUND, ME, PEER)],
  ] as const)(
    'leaves while %s, tells the right people and stops the timer',
    async (_, enter, message) => {
      const harness = await setup();
      const { store, sendSignal } = harness;
      enter(harness);
      sendSignal.mockClear();
      store.leave();
      expect(sendSignal).toHaveBeenCalledExactlyOnceWith('duo', message);
      expect(duoOf(store)).toEqual(createDuo(ME));
      expect(vi.getTimerCount()).toBe(0);
      expectIgnored(harness, () => store.leave());
    },
  );

  it('sends every reply of a step to the room, once each', async () => {
    const harness = await setup();
    const { receive, sendSignal } = harness;
    hostPlaying(harness);
    receive(direct('accept', MY_ROUND, OTHER, ME));
    receive(direct('accept', MY_ROUND, PEER, ME));
    expect(sendSignal.mock.calls).toEqual([
      ['duo', direct('leave', MY_ROUND, ME, OTHER)],
      ['duo', direct('start', MY_ROUND, ME, PEER)],
    ]);
    expect(harness.changed).not.toHaveBeenCalled();
  });

  // Promise bị bỏ quên sẽ thành unhandled rejection và làm cả lượt Vitest thất bại.
  it.each(['false', 'reject'] as const)(
    'keeps working when sending ends in %s',
    async (failure) => {
      const harness = await setup();
      const { store, receive, sendSignal } = harness;
      sendSignal.mockImplementation(() =>
        failure === 'false' ? Promise.resolve(false) : Promise.reject(new Error('network')),
      );
      expect(() => store.invite(offer)).not.toThrow();
      await vi.advanceTimersByTimeAsync(0);
      expect(kindOf(store)).toBe('inviting');
      expect(() => receive(direct('accept', MY_ROUND, PEER, ME))).not.toThrow();
      expect(() => store.judged(['hit'])).not.toThrow();
      await vi.advanceTimersByTimeAsync(0);
      expect(playingOf(store).partnerLeft).toBe(false);
      // Tin tích luỹ sau bù cho tin hỏng, nên không gửi lại cùng một chuỗi ở mỗi khung hình.
      store.judged(['hit']);
      store.judged(['hit', 'miss']);
      expect(sendSignal.mock.calls.slice(2)).toEqual([
        ['duo', result(MY_ROUND, ME, PEER, 'h')],
        ['duo', result(MY_ROUND, ME, PEER, 'hm')],
      ]);
      expect(() => store.leave()).not.toThrow();
      await vi.advanceTimersByTimeAsync(0);
      expect(kindOf(store)).toBe('idle');
    },
  );
});

describe('duo store: judged', () => {
  it('sends only when the results grow, however often it is called', async () => {
    const harness = await setup();
    const { store, sendSignal, changed } = harness;
    hostPlaying(harness);
    for (const text of ['', 'h', 'hmh', 'hm', 'mmm', 'hmhh']) {
      for (let frame = 0; frame < 60; frame++) store.judged(marks(text));
    }
    expect(sendSignal.mock.calls).toEqual(
      ['h', 'hmh', 'hmhh'].map((text) => ['duo', result(MY_ROUND, ME, PEER, text)]),
    );
    // Kết quả của mình nằm trong state để gửi lại được, nên mỗi lần dài thêm là một lần đổi.
    expect(changed).toHaveBeenCalledTimes(3);
    expect(playingOf(store)).toMatchObject({ mine: marks('hmhh') });
  });

  it('does not count results given before playing as sent', async () => {
    const harness = await setup();
    const { store, receive, sendSignal } = harness;
    expectIgnored(harness, () => store.judged(['hit']));
    guestJoining(harness);
    expectIgnored(harness, () => store.judged(['hit']));
    receive(direct('start', ROUND, PEER, ME));
    store.judged(['hit']);
    expect(sendSignal).toHaveBeenCalledExactlyOnceWith('duo', result(ROUND, ME, PEER, 'h'));
  });

  it('starts again from the first result in the next round', async () => {
    const harness = await setup();
    const { store, sendSignal } = harness;
    hostPlaying(harness);
    store.judged(marks('hhhhhhhhhh'));
    store.leave();
    hostPlaying(harness, uuid(2));
    store.judged(['miss']);
    expect(sendSignal).toHaveBeenCalledExactlyOnceWith('duo', result(uuid(2), ME, PEER, 'm'));
  });

  it('sends nothing more once the partner left', async () => {
    const harness = await setup();
    const { store, receive } = harness;
    hostPlaying(harness);
    receive(direct('leave', MY_ROUND, PEER, ME));
    expect(playingOf(store).partnerLeft).toBe(true);
    expectIgnored(harness, () => store.judged(['hit']));
    expectIgnored(harness, () => store.dispose());
  });
});

describe('duo store: incoming', () => {
  it.each(
    [
      null,
      undefined,
      'invite',
      3,
      [],
      {},
      { type: 'unknown', roundId: ROUND, from: PEER },
      { ...invite(), extra: true },
      { ...invite(), roundId: 'round' },
      { ...invite(), from: 'peer' },
      { ...invite(), offer: { ...offer, gameId: 'khen' } },
      { ...invite(), offer: { ...offer, seed: -1 } },
      { ...invite(), offer: { ...offer, placeId: '' } },
      { type: 'invite', roundId: ROUND, from: PEER },
    ].map((data) => ({ data })),
  )('silently ignores the broken message $data', async ({ data }) => {
    const harness = await setup();
    expectIgnored(harness, () => harness.receive(data));
    expect(vi.getTimerCount()).toBe(0);
    harness.receive(invite());
    expect(duoOf(harness.store).invites).toHaveLength(1);
  });

  it('ignores broken results while playing', async () => {
    const harness = await setup();
    const { store, receive } = harness;
    hostPlaying(harness);
    for (const judged of ['x', 'hhhhhhhhhhh', 1, null, ['h']]) {
      expectIgnored(harness, () =>
        receive({ type: 'judged', roundId: MY_ROUND, from: PEER, to: ME, judged }),
      );
    }
    receive(result(MY_ROUND, PEER, ME, 'hm'));
    expect(playingOf(store).theirs).toEqual(['hit', 'miss']);
    expect(harness.changed).toHaveBeenCalledExactlyOnceWith(store.getState());
    expectIgnored(harness, () => receive(result(MY_ROUND, PEER, ME, 'h')));
  });

  it.each(['chat', 'photo', 'pose', 'tandem', 'horn'])('ignores %s signals', async (kind) => {
    const harness = await setup();
    expectIgnored(harness, () => harness.receive(invite(), kind));
  });

  it('ignores people outside the current room', async () => {
    const harness = await setup();
    const { store, room, receive } = harness;
    expectIgnored(harness, () => receive(invite(STRANGER)));
    store.invite(offer);
    expectIgnored(harness, () => receive(direct('accept', MY_ROUND, STRANGER, ME)));
    room.setState({ members: members(ME, OTHER) });
    expectIgnored(harness, () => receive(direct('accept', MY_ROUND, PEER, ME)));
    expectIgnored(harness, () => receive(invite()));
    room.setState({ members: members(ME, OTHER, PEER, STRANGER) });
    receive(invite(STRANGER));
    expect(duoOf(store).invites.map(({ from }) => from)).toEqual([STRANGER]);
    receive(direct('accept', MY_ROUND, PEER, ME));
    expect(playingOf(store).partnerId).toBe(PEER);
  });

  it('ignores the echo of everything it sent', async () => {
    const harness = await setup();
    const { store, receive, sendSignal } = harness;
    const echo = () => {
      const sent = sendSignal.mock.calls.map(([, data]) => data);
      expect(sent.length).toBeGreaterThan(0);
      for (const data of sent) expectIgnored(harness, () => receive(data));
      sendSignal.mockClear();
    };
    store.invite(offer);
    echo();
    receive(direct('accept', MY_ROUND, PEER, ME));
    echo();
    store.judged(['hit']);
    echo();
    store.leave();
    echo();
    receive(invite());
    store.accept(ROUND);
    echo();
  });

  it('keeps invites that arrive while busy', async () => {
    const harness = await setup();
    hostPlaying(harness);
    harness.receive(invite(OTHER));
    expect(kindOf(harness.store)).toBe('playing');
    expect(duoOf(harness.store).invites.map(({ from }) => from)).toEqual([OTHER]);
  });
});

describe('duo store: room changes', () => {
  it('drops the invites of a member who is gone and stops the timer', async () => {
    const { store, room, receive, changed } = await setup();
    receive(invite());
    changed.mockClear();
    room.setState({ members: members(ME, OTHER) });
    expect(duoOf(store)).toEqual(createDuo(ME));
    expect(changed).toHaveBeenCalledExactlyOnceWith(store.getState());
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops joining a host who is gone and gives a vanished partner 5 s to return', async () => {
    const joining = await setup();
    guestJoining(joining);
    joining.room.setState({ members: members(ME, OTHER) });
    expect(kindOf(joining.store)).toBe('idle');
    const playing = await setup();
    guestPlaying(playing);
    playing.room.setState({ members: members(ME, OTHER) });
    vi.advanceTimersByTime(4999);
    expect(playingOf(playing.store).partnerLeft).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(playingOf(playing.store).partnerLeft).toBe(true);
  });

  it('stays silent when the room changes without affecting the round', async () => {
    const harness = await setup();
    hostPlaying(harness);
    expectIgnored(harness, () => {
      harness.room.setState({ members: members(ME, PEER) });
      harness.room.setState({ members: members(ME, PEER, STRANGER) });
      harness.room.setState({ room: roomOf('ABC234') });
    });
  });

  describe.each([
    ...busyPhases,
    ['holding an invite', (h: Harness) => h.receive(invite())],
  ] as const)('while %s', (_, enter) => {
    it.each([
      [
        'leaving the room',
        { status: 'idle', userId: undefined, room: undefined, members: members() },
        null,
      ],
      ['going back to the lobby', { status: 'lobby' }, null],
      ['losing the user', { userId: undefined }, null],
      ['changing room', { room: roomOf('XYZ234') }, ME],
      ['changing user', { userId: OTHER }, OTHER],
    ] as const)('%s starts over', async (_change, patch, me) => {
      const harness = await setup();
      const { store, room, changed, sendSignal } = harness;
      enter(harness);
      changed.mockClear();
      // Lúc này kênh cũ có thể đã đóng.
      sendSignal.mockRejectedValue(new Error('closed'));
      expect(() => room.setState(patch)).not.toThrow();
      await vi.advanceTimersByTimeAsync(0);
      const expected = { duo: me === null ? null : createDuo(me) };
      expect(store.getState()).toEqual(expected);
      expect(changed).toHaveBeenLastCalledWith(expected);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it('plays normally in the next room, ignoring the old round', async () => {
    const harness = await setup();
    const { store, room, receive, sendSignal } = harness;
    hostPlaying(harness);
    store.judged(marks('hhh'));
    room.setState({ room: roomOf('XYZ234') });
    expectIgnored(harness, () => {
      receive(result(MY_ROUND, PEER, ME, 'h'));
      store.judged(marks('hhhh'));
    });
    hostPlaying(harness, uuid(2));
    store.judged(['hit']);
    expect(sendSignal).toHaveBeenCalledExactlyOnceWith('duo', result(uuid(2), ME, PEER, 'h'));
  });

  it('forgets everything when the same room is left and joined again', async () => {
    const harness = await setup();
    hostPlaying(harness);
    harness.room.setState({ status: 'idle' });
    harness.room.setState({ status: 'started' });
    expect(duoOf(harness.store)).toEqual(createDuo(ME));
  });
});

describe('duo store: timer', () => {
  it('drops an expired invite within a second, then stops', async () => {
    const { store, receive, changed, sendSignal } = await setup();
    receive(invite());
    expect(vi.getTimerCount()).toBe(1);
    changed.mockClear();
    vi.advanceTimersByTime(DUO_INVITE_TTL_MS - 1);
    expect(duoOf(store).invites).toHaveLength(1);
    expect(changed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1001);
    expect(duoOf(store).invites).toEqual([]);
    expect(changed).toHaveBeenCalledOnce();
    expect(sendSignal).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['inviting', busyPhases[0][1], DUO_INVITE_TTL_MS, invite(ME, MY_ROUND).roundId, null, []],
    [
      'joining',
      guestJoining,
      DUO_START_TIMEOUT_MS,
      ROUND,
      PEER,
      // Mỗi giây xin vào lại một lần, phòng khi lời nhận hoặc tin bắt đầu bị rơi.
      Array.from({ length: 4 }, () => ['duo', direct('accept', ROUND, ME, PEER)]),
    ],
  ] as const)(
    'gives up %s in time, tells once, then stops',
    async (kind, enter, limit, roundId, to, retries) => {
      const harness = await setup();
      const { store, sendSignal } = harness;
      enter(harness);
      sendSignal.mockClear();
      vi.advanceTimersByTime(limit - 1);
      expect(kindOf(store)).toBe(kind);
      expect(sendSignal.mock.calls).toEqual(retries);
      sendSignal.mockClear();
      vi.advanceTimersByTime(1001);
      expect(kindOf(store)).toBe('idle');
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(60_000);
      expect(sendSignal).toHaveBeenCalledExactlyOnceWith('duo', {
        type: 'leave',
        roundId,
        from: ME,
        to,
      });
    },
  );

  it('never runs more than one timer and still expires invites while playing', async () => {
    const harness = await setup();
    const { store, receive } = harness;
    store.invite(offer);
    expect(vi.getTimerCount()).toBe(1);
    // Lệch nhịp để lời mời hết hạn giữa hai lần tick.
    vi.advanceTimersByTime(400);
    receive(invite(OTHER));
    expect(vi.getTimerCount()).toBe(1);
    receive(direct('accept', MY_ROUND, PEER, ME));
    store.judged(['hit']);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(DUO_INVITE_TTL_MS + 1000);
    expect(duoOf(store).invites).toEqual([]);
    expect(kindOf(store)).toBe('playing');
    store.leave();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('duo store: subscribing and disposing', () => {
  it('stops calling a listener that unsubscribed', async () => {
    const { store, receive, changed } = await setup();
    const gone = vi.fn();
    store.subscribe(gone)();
    receive(invite());
    expect(gone).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledOnce();
  });

  it.each([
    ['inviting', busyPhases[0][1], { type: 'leave', roundId: MY_ROUND, from: ME, to: null }],
    ['joining', guestJoining, direct('leave', ROUND, ME, PEER)],
    ['playing', guestPlaying, direct('leave', ROUND, ME, PEER)],
    ['idle', () => {}, null],
    ['holding an invite', (h: Harness) => h.receive(invite()), null],
  ] as const)(
    'disposes twice while %s: one goodbye at most, then silence',
    async (_, enter, message) => {
      const harness = await setup();
      const { store, room, receive, changed, sendSignal, offSignal, offRoom } = harness;
      enter(harness);
      changed.mockClear();
      sendSignal.mockClear();
      sendSignal.mockRejectedValue(new Error('closed'));
      expect(() => store.dispose()).not.toThrow();
      expect(() => store.dispose()).not.toThrow();
      expect(sendSignal.mock.calls).toEqual(message === null ? [] : [['duo', message]]);
      expect(offSignal).toHaveBeenCalledOnce();
      expect(offRoom).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
      sendSignal.mockClear();
      store.invite(offer);
      store.accept(ROUND);
      store.judged(['hit']);
      store.leave();
      receive(invite());
      room.setState({ userId: OTHER });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(changed).not.toHaveBeenCalled();
      expect(sendSignal).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});

interface Sent {
  atMs: number;
  message: DuoMessage;
}
/** Phòng giả phát mọi tin cho mọi máy, kể cả máy gửi, như Broadcast self:true. */
async function sharedRoom(latencyMs: number | null) {
  const create = await factory();
  const ids = [ME, PEER, OTHER];
  const ears = new Map<string, (kind: SignalKind, data: unknown) => void>();
  let serial = 1;
  const machines = ids.map((id) => {
    const sent: Sent[] = [];
    const room = createStore<SignalRoomState>(() => ({
      status: 'started',
      userId: id,
      room: roomOf('ABC234'),
      members: members(...ids),
      sendSignal: (kind, data) => {
        // Đi qua JSON như tin thật để không máy nào dùng chung object với máy khác.
        const wired: unknown = JSON.parse(JSON.stringify(data));
        sent.push({ atMs: Date.now(), message: DuoMessageSchema.parse(wired) });
        const deliver = () => {
          for (const hear of [...ears.values()]) hear(kind, wired);
        };
        if (latencyMs === null) deliver();
        else setTimeout(deliver, latencyMs);
        return Promise.resolve(true);
      },
      onSignal: (listener) => {
        ears.set(id, listener);
        return () => {
          ears.delete(id);
        };
      },
    }));
    const store = create(room, { now, randomUUID: () => uuid(serial++) });
    cleanups.push(() => store.dispose());
    return { id, room, store, sent };
  });
  const [host, guest, third] = machines;
  if (!host || !guest || !third) throw new Error('Missing machine');
  const vanish = (id: string) => {
    ears.delete(id);
    for (const machine of machines) {
      if (machine.id !== id) {
        machine.room.setState({ members: members(...ids.filter((other) => other !== id)) });
      }
    }
  };
  return { host, guest, third, vanish };
}
type Machine = Awaited<ReturnType<typeof sharedRoom>>['host'];

const LATENCY_MS = 120;
const FRAME_MS = 16;
const MISSED = new Set([3, 8, 13]);
const notes = poundCakeNotes(offer.easy);
const planned = notes.map((_, i): RhythmJudgement => (MISSED.has(i) ? 'miss' : 'hit'));

/** Mô phỏng màn chơi: mỗi khung hình đều báo kết quả, như component sẽ làm. */
function playRound(machines: readonly Machine[], onFrame: (elapsedMs: number) => void = () => {}) {
  const players = machines.map((machine) => {
    const { role } = playingOf(machine.store);
    const own = duoNotes(notes, role);
    const rhythm = createRhythm({ notes: own, ...poundCakeTiming(offer.easy) });
    return { machine, role, own, rhythm };
  });
  for (let elapsed = 0; elapsed < POUND_CAKE_CONFIG.durationMs; elapsed += FRAME_MS) {
    for (const player of players) {
      if (kindOf(player.machine.store) !== 'playing') continue;
      player.rhythm = advanceRhythm(player.rhythm, elapsed);
      const index = player.rhythm.judged.length;
      const note = player.own[index];
      if (note && elapsed >= note.atMs && !MISSED.has(index * 2 + player.role)) {
        player.rhythm = pressRhythm(player.rhythm, note.lane, elapsed);
      }
      player.machine.store.judged(player.rhythm.judged);
    }
    onFrame(elapsed);
    vi.advanceTimersByTime(FRAME_MS);
  }
  return players.map(
    ({ machine, role, rhythm }) =>
      () =>
        mergeDuo({
          total: notes.length,
          role,
          mine: rhythm.judged,
          theirs: playingOf(machine.store).theirs,
        }),
  );
}
function shakeHands(host: Machine, guest: Machine) {
  host.store.invite(offer);
  vi.advanceTimersByTime(LATENCY_MS);
  const [received] = duoOf(guest.store).invites;
  if (!received) throw new Error('Missing invite');
  guest.store.accept(received.roundId);
  vi.advanceTimersByTime(2 * LATENCY_MS);
  return received.roundId;
}
const typesOf = (sent: readonly Sent[]) => sent.map(({ message }) => message.type);
const otherTypesOf = (sent: readonly Sent[]) => typesOf(sent).filter((type) => type !== 'judged');
const resultsOf = (sent: readonly Sent[]) =>
  sent.flatMap(({ message }) => (message.type === 'judged' ? [message.judged] : []));
/** Đủ 10 kết quả thì được gửi lại nguyên chuỗi cuối; trước đó mỗi chuỗi chỉ đi một lần. */
function expectResultsOnce(sent: readonly Sent[]) {
  const results = resultsOf(sent);
  expect(results.slice(0, 10).map((text) => text.length)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(new Set(results.slice(9)).size).toBe(1);
}
function busiestSecond(sent: readonly Sent[]) {
  return Math.max(
    0,
    ...sent.map(
      ({ atMs }) => sent.filter((other) => other.atMs >= atMs && other.atMs < atMs + 1000).length,
    ),
  );
}

describe('stores sharing one room', () => {
  it('plays from invite to the end with equal results and few messages', async () => {
    const { host, guest, third } = await sharedRoom(LATENCY_MS);
    const roundId = shakeHands(host, guest);
    expect(playingOf(host.store)).toMatchObject({ roundId, role: 0, partnerId: PEER, offer });
    expect(playingOf(guest.store)).toMatchObject({ roundId, role: 1, partnerId: ME, offer });

    // Người thứ ba bấm nhận muộn: bị từ chối, vòng đang chơi không đổi.
    third.store.accept(roundId);
    expect(kindOf(third.store)).toBe('joining');
    vi.advanceTimersByTime(2 * LATENCY_MS);
    expect(kindOf(third.store)).toBe('idle');
    expect(playingOf(host.store).partnerId).toBe(PEER);

    const merged = playRound([host, guest]).map((read) => read());
    expect(merged).toEqual([planned, planned]);
    expect(merged.map((side) => poundCakeScore(duoJudged(side)))).toEqual([17, 17]);

    host.store.leave();
    vi.advanceTimersByTime(LATENCY_MS);
    expect(playingOf(guest.store).partnerLeft).toBe(true);
    guest.store.leave();
    vi.advanceTimersByTime(60_000);
    expect(vi.getTimerCount()).toBe(0);

    expect(otherTypesOf(host.sent)).toEqual(['invite', 'start', 'leave', 'leave']);
    // Kết quả đi ngay trước lời chào để bạn không mất nốt cuối.
    const [lastResults, goodbye] = host.sent.slice(-2);
    expect([lastResults, goodbye]).toMatchObject([
      { atMs: goodbye?.atMs, message: { type: 'judged' } },
      { message: { type: 'leave' } },
    ]);
    expect(otherTypesOf(guest.sent)).toEqual(['accept']);
    expect(typesOf(third.sent)).toEqual(['accept']);
    for (const { sent } of [host, guest]) {
      expectResultsOnce(sent);
      // Xong phần mình rồi vẫn gửi lại trong lúc chờ, phòng khi tin cuối bị rơi.
      expect(resultsOf(sent).length).toBeGreaterThan(10);
      expect(busiestSecond(sent)).toBeLessThanOrEqual(5);
    }
  });

  it.each(['leave', 'dispose', 'vanish'] as const)(
    'lets the host finish alone after the guest is gone (%s), then play again',
    async (how) => {
      const { host, guest, third, vanish } = await sharedRoom(LATENCY_MS);
      shakeHands(host, guest);
      let gone = false;
      const [readHost] = playRound([host, guest], (elapsed) => {
        if (gone || elapsed < 10_000) return;
        gone = true;
        if (how === 'vanish') vanish(PEER);
        guest.store[how === 'leave' ? 'leave' : 'dispose']();
      });
      if (!readHost) throw new Error('Missing host result');
      expect(playingOf(host.store).partnerLeft).toBe(true);
      const known = playingOf(host.store).theirs.length;
      expect(known).toBeGreaterThan(0);
      expect(known).toBeLessThan(10);
      // Nốt của khách sau lúc rời là chưa biết; phần của chủ vòng còn nguyên.
      expect(readHost()).toEqual(
        planned.map((mark, i) => (i % 2 === 1 && i >= 2 * known ? null : mark)),
      );
      const alone = resultsOf(host.sent).length;
      expect(alone).toBeGreaterThan(0);
      expect(alone).toBeLessThan(10);
      expect(busiestSecond(host.sent)).toBeLessThanOrEqual(5);

      const before = host.sent.length;
      host.store.leave();
      expect(host.sent).toHaveLength(before);
      shakeHands(host, third);
      const again = playRound([host, third]).map((read) => read());
      expect(again).toEqual([planned, planned]);
      expectResultsOnce(host.sent.slice(before));
    },
  );

  // Transport cục bộ phát tin ngay trong lúc gửi, nên trạng thái phải được ghi trước khi gửi.
  it('survives a room that delivers while sending', async () => {
    const { host, guest } = await sharedRoom(null);
    guest.store.subscribe(({ duo }) => {
      const [received] = duo?.invites ?? [];
      if (received && duo?.phase.kind === 'idle') guest.store.accept(received.roundId);
    });
    host.store.invite(offer);
    expect(playingOf(host.store)).toMatchObject({ role: 0, partnerId: PEER });
    expect(playingOf(guest.store)).toMatchObject({ role: 1, partnerId: ME });
    const merged = playRound([host, guest]).map((read) => read());
    expect(merged).toEqual([planned, planned]);
    expect(typesOf(host.sent)).toEqual([
      'invite',
      'start',
      ...resultsOf(host.sent).map(() => 'judged'),
    ]);
    expectResultsOnce(host.sent);
  });
});
