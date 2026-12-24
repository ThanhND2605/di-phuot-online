import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import {
  DuoMessageSchema,
  POUND_CAKE_CONFIG,
  poundCakeNotes,
  poundCakeScore,
  poundCakeTiming,
  type DuoMessage,
  type DuoOffer,
  type RhythmJudgement,
} from '@phuot/shared';
import {
  advanceRoundBoard,
  duoRound,
  finalJudged,
  partnerQuit,
  pressRoundBoard,
  roundComplete,
  type RhythmRound,
} from '../minigame/duo-round';
import type { SignalRoomState } from './chat-store';
import type { SignalKind } from './room-transport';
import { createDuoClient } from './duo-client';
import { createDuoStore } from './duo-store';

const me = '11111111-1111-4111-8111-111111111111';
const peer = '22222222-2222-4222-8222-222222222222';
const offer: DuoOffer = { gameId: 'pound-cake', placeId: 'meo-vac', easy: true, seed: 7 };

function fixture(status: SignalRoomState['status']) {
  let serial = 0;
  const listeners = new Set<(kind: SignalKind, data: unknown) => void>();
  const sendSignal = vi.fn<SignalRoomState['sendSignal']>().mockResolvedValue(true);
  const onSignal = vi.fn<SignalRoomState['onSignal']>((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  });
  const room = createStore<SignalRoomState>(() => ({
    status,
    userId: me,
    room: { code: 'ABC234', hostId: me, seed: 1, difficultyId: 'real', status: 'riding' },
    members: [me, peer].map((userId) => ({
      userId,
      nickname: userId === me ? 'Minh' : 'Lan',
      joinedAt: 0,
      isHost: userId === me,
    })),
    sendSignal,
    onSignal,
  }));
  const client = createDuoClient(room, {
    now: () => 1000,
    randomUUID: () => `33333333-3333-4333-8333-${String(++serial).padStart(12, '0')}`,
  });
  const receive = (message: DuoMessage) => {
    for (const listener of [...listeners]) listener('duo', message);
  };
  const sent = () => sendSignal.mock.calls.map(([, message]) => (message as DuoMessage).type);
  return { client, room, onSignal, receive, sent };
}

describe('createDuoClient', () => {
  it('không có phòng thì đứng yên và không mời được', () => {
    const client = createDuoClient(undefined, { now: () => 0, randomUUID: () => me });
    expect(client.getState()).toBeNull();
    expect(client.members()).toEqual([]);
    expect(client.members()).toBe(client.members());
    expect(client.invite(offer)).toBeUndefined();
    expect(client.accept(me)).toBe(false);
  });

  it('chỉ nghe phòng từ lúc chuyến đi bắt đầu và báo cho người nghe', () => {
    const f = fixture('lobby');
    const listener = vi.fn();
    f.client.subscribe(listener);
    expect(f.onSignal).not.toHaveBeenCalled();
    f.room.setState({ status: 'started' });
    expect(f.onSignal).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledOnce();
    expect(f.client.getState()?.me).toBe(me);
  });

  it('mời trả về mã ván, mời lần nữa khi đang bận thì không', () => {
    const f = fixture('started');
    const id = f.client.invite(offer);
    expect(f.client.getState()?.phase).toMatchObject({ kind: 'inviting', roundId: id, offer });
    expect(f.client.invite(offer)).toBeUndefined();
    expect(f.sent()).toEqual(['invite']);
  });

  it('dọn dẹp tới trễ của ván cũ không phá ván mới', () => {
    const f = fixture('started');
    const first = f.client.invite(offer);
    if (!first) throw new Error('không mở được ván đầu');
    f.client.leaveRound(first);
    const second = f.client.invite(offer);
    f.client.leaveRound(first);
    expect(f.client.getState()?.phase).toMatchObject({ kind: 'inviting', roundId: second });
    expect(f.sent()).toEqual(['invite', 'leave', 'invite']);
  });

  it('nhận lời mời còn hiệu lực, từ chối lời mời đã huỷ', () => {
    const f = fixture('started');
    const roundId = '44444444-4444-4444-8444-444444444444';
    f.receive({ type: 'invite', roundId, from: peer, offer });
    f.receive({ type: 'leave', roundId, from: peer, to: null });
    expect(f.client.accept(roundId)).toBe(false);
    f.receive({ type: 'invite', roundId, from: peer, offer });
    expect(f.client.accept(roundId)).toBe(true);
    expect(f.client.getState()?.phase).toMatchObject({ kind: 'joining', hostId: peer });
  });

  it('báo khi danh sách thành viên đổi, im lặng khi phòng đổi thứ khác', () => {
    const f = fixture('started');
    const listener = vi.fn();
    f.client.subscribe(listener);
    f.room.setState({ sendSignal: async () => false });
    expect(listener).not.toHaveBeenCalled();
    f.room.setState({ members: [] });
    expect(listener).toHaveBeenCalledOnce();
    expect(f.client.members()).toEqual([]);
  });
});

describe('lời mời tới sớm', () => {
  const roundId = '44444444-4444-4444-8444-444444444444';

  it('giữ lời mời tới ngay khi vào chuyến dù chưa ai mở menu hay đăng ký nghe', () => {
    const f = fixture('lobby');
    f.room.setState({ status: 'started' });
    f.receive({ type: 'invite', roundId, from: peer, offer });
    expect(f.client.getState()?.invites).toMatchObject([{ roundId, from: peer, offer }]);
    expect(f.client.accept(roundId)).toBe(true);
  });

  it('bấm mời khi bạn đã mời cùng trò thì vào ván của bạn và trả về mã ván đó', () => {
    const f = fixture('started');
    f.receive({ type: 'invite', roundId, from: peer, offer });
    expect(f.client.invite({ ...offer, seed: 99 })).toBe(roundId);
    expect(f.client.getState()?.phase).toMatchObject({ kind: 'joining', hostId: peer, offer });
    expect(f.sent()).toEqual(['accept']);
  });
});

const LATENCY_MS = 120;
const STEP_MS = 10;
const duoOffer: DuoOffer = { gameId: 'pound-cake', placeId: 'meo-vac', easy: false, seed: 7 };
const notes = poundCakeNotes(false);
const MISSED = new Set([3, 8, 13]);
const planned = notes.map((_, i): RhythmJudgement => (MISSED.has(i) ? 'miss' : 'hit'));

/** Hai máy trên một phòng giả: tin đi qua JSON, trễ như mạng thật, và drop chọn tin bị rơi. */
function twoMachines(drop: (message: DuoMessage) => boolean = () => false) {
  const ids = [me, peer];
  const ears = new Set<(kind: SignalKind, data: unknown) => void>();
  const everyone = ids.map((userId, i) => ({
    userId,
    nickname: `Rider ${i}`,
    joinedAt: i,
    isHost: i === 0,
  }));
  const dropped: DuoMessage[] = [];
  const sent: DuoMessage[] = [];
  let serial = 0;
  const machines = ids.map((id) => {
    const room = createStore<SignalRoomState>(() => ({
      status: 'started',
      userId: id,
      room: { code: 'ABC234', hostId: me, seed: 1, difficultyId: 'real', status: 'riding' },
      members: everyone,
      sendSignal: async (kind, data) => {
        const wired: unknown = JSON.parse(JSON.stringify(data));
        const message = DuoMessageSchema.parse(wired);
        sent.push(message);
        if (drop(message)) dropped.push(message);
        else setTimeout(() => ears.forEach((hear) => hear(kind, wired)), LATENCY_MS);
        return true;
      },
      onSignal: (listener) => {
        ears.add(listener);
        return () => {
          ears.delete(listener);
        };
      },
    }));
    const deps = {
      now: () => Date.now(),
      randomUUID: () => `55555555-5555-4555-8555-${String(++serial).padStart(12, '0')}`,
    };
    /** Presence chỉ còn thấy những người này. */
    const sees = (...present: string[]) =>
      room.setState({ members: everyone.filter(({ userId }) => present.includes(userId)) });
    return { id, room, deps, sees, client: createDuoClient(room, deps) };
  });
  const [host, guest] = machines;
  if (!host || !guest) throw new Error('thiếu máy');
  return { host, guest, dropped, sent };
}
type Pair = ReturnType<typeof twoMachines>;

function shakeHands({ host, guest }: Pair) {
  host.client.invite(duoOffer);
  vi.advanceTimersByTime(LATENCY_MS);
  const roundId = guest.client.getState()?.invites[0]?.roundId;
  if (!roundId) throw new Error('khách không nhận được lời mời');
  guest.client.accept(roundId);
}

/** Chơi như màn chơi thật: mỗi máy tự bắt đầu khi vào ván, tự chấm rồi rời khi xong hoặc hết giờ. */
function playBoth({ host, guest }: Pair, onStep: (elapsedMs: number) => void = () => {}) {
  const players = [host, guest].map(({ client }) => ({
    client,
    startedAt: 0,
    roundId: '',
    board: undefined as RhythmRound | undefined,
    done: false,
  }));
  for (let clock = 0; clock < 40_000; clock += STEP_MS) {
    for (const player of players) {
      if (player.done) continue;
      const phase = player.client.getState()?.phase;
      if (!player.board) {
        if (phase?.kind !== 'playing') continue;
        player.board = duoRound(notes, poundCakeTiming(false), phase, 'Bạn');
        player.startedAt = Date.now();
        player.roundId = phase.roundId;
      }
      const elapsed = Date.now() - player.startedAt;
      let board = advanceRoundBoard(player.board, elapsed, phase);
      const next = board.mine.notes[board.mine.judged.length];
      const index = notes.findIndex(({ atMs }) => atMs === next?.atMs);
      if (next && elapsed >= next.atMs && !MISSED.has(index)) {
        board = pressRoundBoard(board, next.lane, elapsed);
      }
      player.board = board;
      player.client.judged(board.mine.judged);
      if (roundComplete(board) || elapsed >= POUND_CAKE_CONFIG.durationMs) {
        player.done = true;
        player.client.leaveRound(player.roundId);
      }
    }
    onStep(clock);
    vi.advanceTimersByTime(STEP_MS);
  }
  return players.map(({ board, done, roundId }) => {
    if (!board || !done) throw new Error('có máy chưa chơi xong ván');
    const judged = finalJudged(board);
    return { roundId, judged, score: poundCakeScore(judged), quit: partnerQuit(board) };
  });
}

/** Không chỉ cùng điểm: cùng từng nốt, và không máy nào tưởng bạn bỏ dở rồi đánh thay. */
function expectSameRound(results: ReturnType<typeof playBoth>) {
  const [first, second] = results;
  expect(second).toEqual(first);
  expect(first).toMatchObject({ judged: planned, score: 17, quit: false });
}
/** Chỉ rơi lần gửi đầu tiên khớp điều kiện, như một gói tin lẻ bị mất. */
function firstOnly(matches: (message: DuoMessage) => boolean) {
  let used = false;
  return (message: DuoMessage) => {
    if (used || !matches(message)) return false;
    used = true;
    return true;
  };
}

describe('hai máy qua mạng chập chờn', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('mạng tốt thì cùng điểm', () => {
    const pair = twoMachines();
    shakeHands(pair);
    expectSameRound(playBoth(pair));
  });

  it.each([
    ['cả hai không thấy nhau', ['host', 'guest'], 8000],
    ['chỉ người mời mất dấu bạn', ['host'], 8000],
    ['chỉ khách mất dấu bạn', ['guest'], 8000],
    ['đúng lúc các nốt cuối', ['host', 'guest'], 19_000],
  ] as const)('presence chớp 4 giây giữa ván: %s', (_, blinking, fromMs) => {
    const pair = twoMachines();
    shakeHands(pair);
    const results = playBoth(pair, (elapsed) => {
      for (const name of blinking) {
        const machine = pair[name];
        if (elapsed === fromMs) machine.sees(machine.id);
        if (elapsed === fromMs + 4000) machine.sees(me, peer);
      }
    });
    expectSameRound(results);
  });

  it.each([
    ['người mời', me],
    ['khách', peer],
  ])('rơi đúng tin kết quả cuối của %s', (_, from) => {
    const pair = twoMachines(
      firstOnly(
        (message) =>
          message.type === 'judged' && message.from === from && message.judged.length === 10,
      ),
    );
    shakeHands(pair);
    const results = playBoth(pair);
    expect(pair.dropped).toHaveLength(1);
    expectSameRound(results);
  });

  it.each(['accept', 'start'] as const)('rơi tin %s đầu tiên', (type) => {
    const pair = twoMachines(firstOnly((message) => message.type === type));
    shakeHands(pair);
    const results = playBoth(pair);
    expect(pair.dropped.map((message) => message.type)).toEqual([type]);
    expectSameRound(results);
  });

  it('hai người mời nhau cùng lúc thì vào chung một ván', () => {
    const pair = twoMachines();
    const kept = pair.host.client.invite(duoOffer);
    pair.guest.client.invite({ ...duoOffer, seed: 8 });
    const results = playBoth(pair);
    expect(results.map(({ roundId }) => roundId)).toEqual([kept, kept]);
    expectSameRound(results);
  });

  it('đóng store giữa ván vẫn gửi kết quả trước lời chào', () => {
    const { host, sent } = twoMachines();
    const store = createDuoStore(host.room, host.deps);
    store.invite(duoOffer);
    const { phase } = store.getState().duo ?? {};
    if (phase?.kind !== 'inviting') throw new Error('không mở được ván');
    const { roundId } = phase;
    // Khách giả qua chính kênh phòng để store vào ván như thường.
    void host.room.getState().sendSignal('duo', { type: 'accept', roundId, from: peer, to: me });
    vi.advanceTimersByTime(LATENCY_MS);
    store.judged(['hit', 'miss']);
    sent.length = 0;
    store.dispose();
    expect(sent).toEqual([
      { type: 'judged', roundId, from: me, to: peer, judged: 'hm' },
      { type: 'leave', roundId, from: me, to: peer },
    ]);
  });
});
