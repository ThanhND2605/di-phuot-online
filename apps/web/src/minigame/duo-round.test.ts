import { describe, expect, it } from 'vitest';
import {
  poundCakeNotes,
  poundCakeTiming,
  type DuoOffer,
  type DuoPhase,
  type DuoRole,
  type DuoState,
  type RhythmJudgement,
} from '@phuot/shared';
import {
  advanceRoundBoard,
  confirmedJudged,
  duoRound,
  duoStage,
  finalJudged,
  invitesHere,
  partnerQuit,
  pressRoundBoard,
  roundComplete,
  soloRound,
  upcomingIndex,
  verdictsOf,
  type RhythmRound,
} from './duo-round';

const roundId = '33333333-3333-4333-8333-333333333333';
const offer: DuoOffer = { gameId: 'pound-cake', placeId: 'meo-vac', easy: false, seed: 1 };
const notes = poundCakeNotes(false);
const timing = poundCakeTiming(false);
type Playing = Extract<DuoPhase, { kind: 'playing' }>;
// Rải từ hằng để không vướng kiểm tra thuộc tính thừa khi kiểu chưa có hai trường này.
const recovery = { mine: [], absentSinceMs: null };
const playing = (
  role: DuoRole,
  theirs: readonly RhythmJudgement[] = [],
  partnerLeft = false,
): Playing => ({
  ...recovery,
  kind: 'playing',
  roundId,
  partnerId: 'ban',
  role,
  offer,
  theirs,
  partnerLeft,
});
const hits = (count: number) => Array.from({ length: count }, (): RhythmJudgement => 'hit');

/** Bấm trúng mọi nốt của mình, trừ các chỉ số gốc trong skip. */
function playMine(round: RhythmRound, phase: Playing | undefined, skip: readonly number[] = []) {
  let board = round;
  notes.forEach(({ atMs, lane }, index) => {
    if (phase && index % 2 !== phase.role) return;
    board = advanceRoundBoard(board, atMs, phase);
    if (!skip.includes(index)) board = pressRoundBoard(board, lane, atMs);
  });
  return advanceRoundBoard(board, notes.at(-1)!.atMs + timing.windowMs + 1, phase);
}

describe('duoStage', () => {
  it('phân biệt chờ, chơi và đã đóng theo đúng mã ván', () => {
    expect(duoStage(roundId, { kind: 'inviting', roundId, offer, sentAtMs: 0 })).toBe('waiting');
    expect(duoStage(roundId, playing(0))).toBe('playing');
    expect(duoStage('khac', playing(0))).toBe('closed');
    expect(duoStage(roundId, { kind: 'idle' })).toBe('closed');
    expect(duoStage(roundId, undefined)).toBe('closed');
  });
});

describe('ván một mình', () => {
  it('giữ đủ nốt, chấm bằng đúng kết quả của mình', () => {
    const start = soloRound(notes, timing);
    expect(start.mine.notes).toEqual(notes);
    const done = playMine(start, undefined, [3]);
    expect(finalJudged(done).filter((verdict) => verdict === 'hit')).toHaveLength(19);
    expect(finalJudged(done)[3]).toBe('miss');
    expect(roundComplete(done)).toBe(true);
    expect(partnerQuit(done)).toBe(false);
  });
});

describe.each([0, 1] as const)('ván đôi, vai %i', (role) => {
  it('xong khi biết đủ kết quả của cả hai', () => {
    const start = duoRound(notes, timing, playing(role), 'Lan');
    expect(start.mine.notes).toHaveLength(10);
    const waiting = playMine(start, playing(role, hits(9)));
    expect(roundComplete(waiting)).toBe(false);
    expect(verdictsOf(waiting).filter((verdict) => verdict === null)).toHaveLength(1);
    const done = advanceRoundBoard(waiting, 24_000, playing(role, hits(10)));
    expect(roundComplete(done)).toBe(true);
    expect(finalJudged(done)).toEqual(hits(20));
  });

  it('bạn rời giữa chừng thì xong ngay khi mình đánh hết, nốt thiếu tính trượt', () => {
    const start = duoRound(notes, timing, playing(role), 'Lan');
    const board = playMine(start, playing(role, hits(4), true));
    expect(partnerQuit(board)).toBe(true);
    expect(roundComplete(board)).toBe(true);
    expect(finalJudged(board).filter((verdict) => verdict === 'hit')).toHaveLength(14);
  });
});

describe('theo dõi bạn chơi', () => {
  it('ván về rảnh hoặc mất phòng thì coi như bạn rời, giữ kết quả đã nhận', () => {
    const start = duoRound(notes, timing, playing(0, hits(2)), 'Lan');
    for (const phase of [undefined, { kind: 'idle' } as const]) {
      const board = advanceRoundBoard(start, 0, phase);
      expect(board.partner).toMatchObject({ theirs: hits(2), left: true, name: 'Lan' });
      expect(advanceRoundBoard(board, 0, phase)).toBe(board);
    }
  });

  it('bạn rời sau khi đã xong phần mình thì không báo bỏ dở', () => {
    expect(partnerQuit(duoRound(notes, timing, playing(0, hits(10), true), 'Lan'))).toBe(false);
  });

  it('không đổi gì thì giữ nguyên bảng', () => {
    const phase = playing(0);
    const start = duoRound(notes, timing, phase, 'Lan');
    expect(advanceRoundBoard(start, 10, phase)).toBe(start);
  });
});

describe('confirmedJudged', () => {
  const both = (theirs: readonly RhythmJudgement[], left: boolean) => {
    const phase = playing(0, theirs, left);
    let board = duoRound(notes, timing, phase, 'Lan');
    for (const index of [0, 2, 4]) {
      const { lane, atMs } = notes[index]!;
      board = pressRoundBoard(advanceRoundBoard(board, atMs, phase), lane, atMs);
    }
    return confirmedJudged(board);
  };
  it('dừng ở nốt chưa biết của bạn thay vì coi là trượt', () => {
    expect(both(hits(1), false)).toEqual(hits(3));
  });
  it('bạn đã rời thì nốt nhận thay mà bỏ qua là trượt, nốt chưa tới lượt thì chưa tính', () => {
    expect(both(hits(1), true)).toEqual(['hit', 'hit', 'hit', 'miss', 'hit']);
  });
});

describe('upcomingIndex', () => {
  it('bỏ qua nốt của bạn đã trôi qua mà chưa có tin', () => {
    let board = duoRound(notes, timing, playing(0), 'Lan');
    board = pressRoundBoard(board, 0, notes[0]!.atMs);
    expect(upcomingIndex(board, notes[1]!.atMs)).toBe(1);
    expect(upcomingIndex(board, notes[1]!.atMs + timing.windowMs + 1)).toBe(2);
  });
});

describe('invitesHere', () => {
  const invite = { roundId, from: 'ban', offer, receivedAtMs: 0 };
  const duo: DuoState = { me: 'toi', phase: { kind: 'idle' }, invites: [invite] };
  const places = { 'pound-cake': 'meo-vac', shuttlecock: undefined };
  it('chỉ hiện ở đúng nơi và khi đang rảnh', () => {
    expect(invitesHere(duo, places)).toEqual([invite]);
    expect(invitesHere(duo, { ...places, 'pound-cake': 'du-gia' })).toEqual([]);
    expect(invitesHere(duo, { ...places, 'pound-cake': undefined })).toEqual([]);
    expect(invitesHere({ ...duo, phase: playing(0) }, places)).toEqual([]);
    expect(invitesHere(null, places)).toEqual([]);
  });
});
