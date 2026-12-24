import { describe, expect, it } from 'vitest';
import {
  poundCakeNotes,
  poundCakeScore,
  poundCakeTiming,
  shuttlecockNotes,
  shuttlecockScore,
  shuttlecockTiming,
  type DuoOffer,
  type DuoPhase,
  type DuoRole,
  type RhythmJudgement,
} from '@phuot/shared';
import {
  advanceRoundBoard,
  duoRound,
  finalJudged,
  pressRoundBoard,
  roundComplete,
  type RhythmRound,
} from './duo-round';

const roundId = '33333333-3333-4333-8333-333333333333';
const STEP_MS = 5;
const END_MS = 45_000;
type Playing = Extract<DuoPhase, { kind: 'playing' }>;

const games = [
  {
    gameId: 'pound-cake',
    notes: poundCakeNotes(false),
    timing: poundCakeTiming(false),
    score: poundCakeScore,
  },
  {
    gameId: 'shuttlecock',
    notes: shuttlecockNotes(11, true),
    timing: shuttlecockTiming(true),
    score: shuttlecockScore,
  },
] as const;
type Game = (typeof games)[number];
const cases = games.flatMap((game) =>
  ([0, 1] as const).map((role) => ({
    gameId: game.gameId,
    side: role === 0 ? 'người mời' : 'khách',
    game,
    role,
  })),
);

function phaseOf(
  { gameId }: Game,
  role: DuoRole,
  theirs: readonly RhythmJudgement[],
  partnerLeft: boolean,
  absentSinceMs: number | null = null,
): Playing {
  const offer: DuoOffer = { gameId, placeId: 'meo-vac', easy: false, seed: 11 };
  // Rải từ hằng để không vướng kiểm tra thuộc tính thừa khi kiểu chưa có hai trường này.
  const recovery = { mine: [], absentSinceMs };
  return {
    ...recovery,
    kind: 'playing',
    roundId,
    partnerId: 'ban',
    role,
    offer,
    theirs,
    partnerLeft,
  };
}
const start = (game: Game, role: DuoRole) =>
  duoRound(game.notes, game.timing, phaseOf(game, role, [], false), 'Lan');

interface Script {
  phaseAt(elapsedMs: number): DuoPhase | undefined;
  /** Chỉ số nốt gốc sẽ bấm đúng lúc; mặc định bấm mọi nốt, kể cả nốt của bạn. */
  press?(index: number): boolean;
  untilMs?: number;
}
/** Chơi từng bước như vòng khung hình: cập nhật bảng trước, rồi mới bấm. */
function play({ notes }: Game, round: RhythmRound, script: Script, fromMs = 0): RhythmRound {
  const { phaseAt, press = () => true, untilMs = END_MS } = script;
  let board = round;
  for (let elapsed = fromMs; elapsed <= untilMs; elapsed += STEP_MS) {
    board = advanceRoundBoard(board, elapsed, phaseAt(elapsed));
    const index = notes.findIndex(({ atMs }) => atMs === elapsed);
    if (index >= 0 && press(index)) board = pressRoundBoard(board, notes[index]!.lane, elapsed);
  }
  return board;
}
/** Kết quả của bạn cố ý có cả trượt để lộ chỗ chép nhầm. */
const theirMark = (k: number): RhythmJudgement => (k % 3 === 1 ? 'miss' : 'hit');
const theirMarks = (count: number) => Array.from({ length: count }, (_, k) => theirMark(k));
const isMine = (index: number, role: DuoRole) => index % 2 === role;

describe.each(cases)('$gameId, $side: bạn rời giữa ván', ({ game, role }) => {
  const { notes, timing, score } = game;
  const reachMs = timing.windowMs + timing.spoilMs;

  it('bạn rời ngay từ đầu thì ván giống hệt chơi một mình', () => {
    const board = play(game, start(game, role), { phaseAt: () => phaseOf(game, role, [], true) });
    expect(board.mine.notes).toEqual(notes);
    expect(finalJudged(board)).toEqual(notes.map(() => 'hit'));
    expect(score(board.mine.judged)).toBe(notes.length);
    expect(roundComplete(board)).toBe(true);
  });

  it('rời lúc nào cũng vậy: giữ mọi kết quả đã có, chỉ mất nốt không còn kịp bấm', () => {
    for (let leftAtMs = 0; leftAtMs < notes.at(-1)!.atMs + 1000; leftAtMs += 385) {
      // Tin của bạn tới trễ 300 ms, nên có nốt bạn đã đánh mà mình không bao giờ biết.
      const known = notes.filter(
        ({ atMs }, i) => !isMine(i, role) && atMs + 300 <= leftAtMs,
      ).length;
      const phaseAt = (elapsed: number) => {
        const arrived = notes.filter(
          ({ atMs }, i) => !isMine(i, role) && atMs + 300 <= Math.min(elapsed, leftAtMs),
        ).length;
        return phaseOf(game, role, theirMarks(arrived), elapsed >= leftAtMs);
      };
      const expected = notes.map(({ atMs }, i): RhythmJudgement => {
        // Mình cố ý bỏ nốt 6 và 7, nên trong đó có một nốt nhận thay.
        const pressed = i !== 6 && i !== 7;
        if (isMine(i, role)) return pressed ? 'hit' : 'miss';
        const k = Math.floor(i / 2);
        if (k < known) return theirMark(k);
        return pressed && atMs - reachMs > leftAtMs ? 'hit' : 'miss';
      });
      const board = play(game, start(game, role), { phaseAt, press: (i) => i !== 6 && i !== 7 });
      expect(finalJudged(board), `rời lúc ${leftAtMs} ms`).toEqual(expected);
      expect(score(board.mine.judged), `rời lúc ${leftAtMs} ms`).toBe(score(expected));
      expect(roundComplete(board)).toBe(true);
    }
  });

  it('nốt của bạn vừa chạm vùng bấm sớm lúc rời thì trượt, còn cách một chút thì nhận được', () => {
    const index = 4 + (1 - role);
    const edgeMs = notes[index]!.atMs - reachMs;
    for (const [leftAtMs, verdict] of [
      [edgeMs, 'miss'],
      [edgeMs - STEP_MS, 'hit'],
    ] as const) {
      const board = play(game, start(game, role), {
        phaseAt: (elapsed) => phaseOf(game, role, theirMarks(2), elapsed >= leftAtMs),
      });
      expect(finalJudged(board)[index]).toBe(verdict);
    }
  });

  it('kết quả bạn đã chấm trước mình không mất và không bắt bấm lại', () => {
    // Hai máy bắt đầu lệch nhau nên bạn có thể đi trước cả ván.
    const theirs = theirMarks(10);
    const expected = notes.map((_, i) => (isMine(i, role) ? 'hit' : theirMark(Math.floor(i / 2))));
    const presses = [(i: number) => isMine(i, role), () => true];
    for (const press of presses) {
      const phaseAt = () => phaseOf(game, role, theirs, true);
      const board = play(game, start(game, role), { phaseAt, press });
      expect(finalJudged(board)).toEqual(expected);
      expect(score(board.mine.judged)).toBe(score(expected));
      expect(roundComplete(board)).toBe(true);
    }
  });

  it('biết trước vài nốt thì chỉ phải đánh thay các nốt còn lại', () => {
    const phaseAt = () => phaseOf(game, role, theirMarks(3), true);
    const board = play(game, start(game, role), { phaseAt });
    expect(finalJudged(board)).toEqual(
      notes.map((_, i) => (!isMine(i, role) && i < 6 ? theirMark(Math.floor(i / 2)) : 'hit')),
    );
  });

  it('không bấm gì nữa thì các nốt còn lại trượt và ván vẫn xong', () => {
    const board = play(game, start(game, role), {
      phaseAt: (elapsed) => phaseOf(game, role, [], elapsed >= 3000),
      press: () => false,
    });
    expect(finalJudged(board)).toEqual(notes.map(() => 'miss'));
    expect(board.mine.judged).toHaveLength(notes.length);
    expect(roundComplete(board)).toBe(true);
  });

  it('mất ván hoặc mất phòng cũng nhận thay như khi bạn rời', () => {
    for (const lost of [undefined, { kind: 'idle' } as const]) {
      const board = play(game, start(game, role), {
        phaseAt: (elapsed) => (elapsed < 1000 ? phaseOf(game, role, [], false) : lost),
      });
      expect(finalJudged(board)).toEqual(notes.map(() => 'hit'));
    }
  });

  it('bạn chỉ vắng tạm thì chưa nhận thay', () => {
    const phaseAt = () => phaseOf(game, role, theirMarks(1), false, 500);
    const board = play(game, start(game, role), { phaseAt, untilMs: 6000 });
    expect(board.mine.notes).toHaveLength(10);
    expect(board.partner).toMatchObject({ left: false, name: 'Lan' });
  });
});

describe('lúc nhận thay', () => {
  const [cake] = games;
  const { notes, timing } = cake;

  it('dựng lại tiền tố rồi chờ đúng nốt kế tiếp, vẫn giữ tên bạn', () => {
    const together = play(cake, start(cake, 0), {
      phaseAt: () => phaseOf(cake, 0, [], false),
      untilMs: notes[2]!.atMs,
    });
    expect(together.mine.judged).toEqual(['hit', 'hit']);
    const left = phaseOf(cake, 0, [], true);
    const atMs = notes[2]!.atMs + STEP_MS;
    const board = advanceRoundBoard(together, atMs, left);
    // Nốt 1 đã qua mà không ai biết kết quả; nốt 3 còn ở phía trước.
    expect(board.mine.notes).toEqual(notes);
    expect(board.mine.judged).toEqual(['hit', 'miss', 'hit']);
    expect(board.partner).toMatchObject({ name: 'Lan', left: true });
    expect(advanceRoundBoard(board, atMs, left)).toBe(board);
  });

  it('nốt mình đang chờ vẫn bấm được, không bị tính trượt oan', () => {
    const late = notes[0]!.atMs + timing.windowMs;
    const board = advanceRoundBoard(start(cake, 0), late, phaseOf(cake, 0, [], true));
    expect(board.mine.judged).toEqual([]);
    expect(pressRoundBoard(board, 0, late).mine.judged[0]).toBe('hit');
  });

  it('ván chưa xong khi mình hết nốt mà nốt cuối của bạn còn ở phía trước', () => {
    const phaseAt = () => phaseOf(cake, 0, theirMarks(9), true);
    const board = play(cake, start(cake, 0), { phaseAt, untilMs: notes[18]!.atMs });
    expect(roundComplete(board)).toBe(false);
    const done = pressRoundBoard(board, 0, notes[19]!.atMs);
    expect(roundComplete(done)).toBe(true);
    expect(finalJudged(done)[19]).toBe('hit');
  });
});
