import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  advanceRound,
  createRound,
  finishRound,
  skipRound,
  startRound,
  type EventDef,
  type MiniGameConfig,
  type MiniGameGrade,
  type RoundOutcome,
  type RoundState,
} from '@phuot/shared';
import type { SimSession } from '../ride/sim-session';
import { useGameStore } from '../state/game-store';

export interface EventGame {
  session: SimSession;
  event: EventDef;
}

type SettleStatus = ReturnType<SimSession['settleCornMiniGame']>['status'];

interface Options<Board> {
  /** Must keep its identity for the whole round: the HUD overlay follows it. */
  game: EventGame;
  config: MiniGameConfig;
  /** Set before settling: the event disappears then, but the result screen must stay. */
  settled: RefObject<boolean>;
  createBoard(easy: boolean): Board;
  scoreBoard(board: Board): number;
  /** Ends the round at once instead of waiting for the deadline. */
  isComplete?(board: Board): boolean;
  /** Where the reward is claimed; undefined means the round cannot start. */
  placeId(): string | undefined;
  settle(outcome: RoundOutcome): { status: SettleStatus; rewarded: boolean };
  /** Toast for a round that closes without a result screen. */
  closeMessage(status: SettleStatus): string;
  onClose(message?: string): void;
}

interface Play<Board> {
  phase: 'playing';
  board: Board;
  elapsedMs: number;
  limitMs: number;
}

interface Result {
  phase: 'result';
  grade: MiniGameGrade;
  rewarded: boolean;
}

export function useEventMiniGame<Board>({
  game,
  config,
  settled,
  createBoard,
  scoreBoard,
  isComplete,
  placeId,
  settle,
  closeMessage,
  onClose,
}: Options<Board>) {
  const [easy, setEasy] = useState(false);
  const [view, setView] = useState<{ phase: 'intro' } | Play<Board> | Result>({ phase: 'intro' });
  const round = useRef<RoundState>(undefined);
  const board = useRef<Board>(undefined);
  const startedAt = useRef(0);
  const playing = view.phase === 'playing';

  useEffect(() => {
    if (useGameStore.getState()?.session !== game.session) return;
    game.session.setHudOverlay('minigame', true);
    return () => {
      // Closing publishes the session, so a replaced one must not write itself back to the store.
      if (useGameStore.getState()?.session === game.session)
        game.session.setHudOverlay('minigame', false);
    };
  }, [game]);

  // Monotonic time since the start; the RAF timestamp can predate it.
  const elapsed = () => Math.max(0, performance.now() - startedAt.current);

  function finish(outcome: RoundOutcome) {
    if (settled.current) return;
    // A replaced session must not buy, reward or publish itself over the current ride.
    if (useGameStore.getState()?.session !== game.session || game.session.event !== game.event) {
      onClose();
      return;
    }
    settled.current = true;
    const { status, rewarded } = settle(outcome);
    if (status !== 'success' || outcome.type === 'skipped') onClose(closeMessage(status));
    else setView({ phase: 'result', grade: outcome.grade, rewarded });
  }

  function show(elapsedMs: number) {
    setView((previous) =>
      previous.phase === 'playing'
        ? { ...previous, elapsedMs, board: board.current as Board }
        : previous,
    );
  }

  // The loop outlives renders, so it must reach the latest closure without restarting.
  const frame = useRef<() => void>(() => {});
  useEffect(() => {
    frame.current = () => {
      if (!round.current) return;
      const elapsedMs = elapsed();
      const step = advanceRound(round.current, {
        elapsedMs,
        score: scoreBoard(board.current as Board),
      });
      round.current = step.state;
      if (step.emitted) finish(step.emitted);
      else show(elapsedMs);
    };
  });
  useEffect(() => {
    if (!playing) return;
    let id = requestAnimationFrame(function loop() {
      id = requestAnimationFrame(loop);
      frame.current();
    });
    return () => cancelAnimationFrame(id);
  }, [playing]);

  function start() {
    if (round.current) return;
    const place = placeId();
    if (place === undefined) {
      onClose(closeMessage('unavailable'));
      return;
    }
    const ready = createRound(config, { easy });
    const at = { placeId: place, clockMin: game.session.state.clockMin };
    round.current = startRound(ready, at).state;
    const first = createBoard(easy);
    board.current = first;
    startedAt.current = performance.now();
    setView({ phase: 'playing', board: first, elapsedMs: 0, limitMs: ready.limitMs });
  }

  function skip() {
    const step = skipRound(round.current ?? createRound(config, { easy }));
    round.current = step.state;
    if (step.emitted) finish(step.emitted);
  }

  /** Applies one player action to the board; ignored outside a running round. */
  function update(change: (board: Board, elapsedMs: number) => Board) {
    if (!playing) return;
    const elapsedMs = elapsed();
    board.current = change(board.current as Board, elapsedMs);
    // A late action is left to the frame loop, so the deadline always wins.
    if (round.current && elapsedMs < round.current.limitMs && isComplete?.(board.current)) {
      const step = finishRound(round.current, scoreBoard(board.current));
      round.current = step.state;
      if (step.emitted) finish(step.emitted);
      return;
    }
    show(elapsedMs);
  }

  return { view, easy, setEasy, start, skip, update };
}
