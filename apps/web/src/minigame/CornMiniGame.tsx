import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import {
  CORN_CONFIG,
  advanceRound,
  cornCue,
  cornScore,
  cornWindows,
  createCorn,
  createRound,
  skipRound,
  startRound,
  turnCorn,
  type EventDef,
  type MiniGameGrade,
  type RoundOutcome,
  type RoundState,
} from '@phuot/shared';
import { t } from '../i18n';
import type { SimSession } from '../ride/sim-session';
import { useGameStore } from '../state/game-store';
import { MiniGameDialog } from './MiniGameDialog';

export interface CornGame {
  session: SimSession;
  event: EventDef;
  price: string;
}

interface Props {
  game: CornGame;
  /** Set before settling: the event disappears then, but the result screen must stay. */
  settled: RefObject<boolean>;
  onClose(message?: string): void;
}

export function CornMiniGame({ game, settled, onClose }: Props) {
  const [easy, setEasy] = useState(false);
  const [play, setPlay] = useState<{
    limitMs: number;
    elapsedMs: number;
    corn: ReturnType<typeof createCorn>;
  }>();
  const [result, setResult] = useState<{ grade: MiniGameGrade; rewarded: boolean }>();
  const round = useRef<RoundState>(undefined);
  const corn = useRef(createCorn({ easy: false }));
  const startedAt = useRef(0);
  const playing = Boolean(play) && !result;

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

  function settle(outcome: RoundOutcome) {
    if (settled.current) return;
    // A replaced session must not buy, reward or publish itself over the current ride.
    if (useGameStore.getState()?.session !== game.session || game.session.event !== game.event) {
      onClose();
      return;
    }
    settled.current = true;
    const { status, rewarded } = game.session.settleCornMiniGame(outcome);
    if (status !== 'success') {
      onClose(t(status === 'insufficientFunds' ? 'poi.insufficientFunds' : 'minigame.corn.failed'));
    } else if (outcome.type === 'skipped') {
      onClose(`${t('event.corn-seller.buy')} · ${t('poi.success')}`);
    } else {
      setResult({ grade: outcome.grade, rewarded });
    }
  }

  // The loop outlives renders, so it must reach the latest closure without restarting.
  const frame = useRef<() => void>(() => {});
  useEffect(() => {
    frame.current = () => {
      if (!round.current) return;
      const elapsedMs = elapsed();
      const step = advanceRound(round.current, { elapsedMs, score: cornScore(corn.current) });
      round.current = step.state;
      if (step.emitted) settle(step.emitted);
      else setPlay((previous) => previous && { ...previous, elapsedMs, corn: corn.current });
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
    const placeId = game.session.cornMiniGamePlaceId;
    if (placeId === undefined) {
      onClose(t('minigame.corn.failed'));
      return;
    }
    const ready = createRound(CORN_CONFIG, { easy });
    round.current = startRound(ready, { placeId, clockMin: game.session.state.clockMin }).state;
    corn.current = createCorn({ easy });
    startedAt.current = performance.now();
    setPlay({ limitMs: ready.limitMs, elapsedMs: 0, corn: corn.current });
  }

  function skip() {
    const step = skipRound(round.current ?? createRound(CORN_CONFIG, { easy }));
    round.current = step.state;
    if (step.emitted) settle(step.emitted);
  }

  function turn() {
    if (!playing) return;
    const elapsedMs = elapsed();
    corn.current = turnCorn(corn.current, elapsedMs);
    setPlay((previous) => previous && { ...previous, elapsedMs, corn: corn.current });
  }

  function onBoardKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.code !== 'Space') return;
    event.preventDefault();
    if (!event.repeat) turn();
  }

  const frameProps = {
    title: t('minigame.corn.title'),
    instructions: t('minigame.corn.instructions').replace('{price}', game.price),
    icon: '🌽',
  };

  if (result)
    return (
      <MiniGameDialog
        {...frameProps}
        phase="result"
        grade={result.grade}
        reward={result.rewarded ? t('minigame.corn.reward') : undefined}
        onContinue={() => onClose()}
      />
    );
  if (!play)
    return (
      <MiniGameDialog
        {...frameProps}
        phase="intro"
        easy={easy}
        onEasyChange={setEasy}
        onStart={start}
        onSkip={skip}
      />
    );

  const cue = cornCue(play.corn, Math.min(play.elapsedMs, play.limitMs));
  const turned = play.corn.turns[cue.index];
  const [icon, message] =
    cue.phase === 'open'
      ? (['🔥', 'minigame.corn.now'] as const)
      : cue.phase === 'upcoming'
        ? (['⏳', 'minigame.corn.wait'] as const)
        : turned === 'hit'
          ? (['✓', 'minigame.corn.hit'] as const)
          : (['✗', 'minigame.corn.miss'] as const);
  const percent = (ms: number) => `${Math.min(100, (ms / play.limitMs) * 100)}%`;

  return (
    <MiniGameDialog
      {...frameProps}
      phase="playing"
      limitMs={play.limitMs}
      remainingMs={play.limitMs - play.elapsedMs}
      onSkip={skip}
      onBoardKeyDown={onBoardKeyDown}
      board={
        <>
          <p
            role="status"
            data-testid="corn-cue"
            data-phase={cue.phase}
            className={`m-0 w-full rounded-2xl p-2 text-center text-2xl font-black ${
              cue.phase === 'open' ? 'border-4 border-solid' : 'border-4 border-dashed opacity-80'
            }`}
          >
            <span aria-hidden="true">{icon} </span>
            {t(message)}
          </p>
          <div
            aria-hidden="true"
            className="relative h-11 w-full overflow-hidden rounded-xl bg-white"
          >
            {cornWindows(play.corn.easy).map((window, index) => (
              <span
                key={window.startMs}
                className="absolute inset-y-0 grid place-items-center border-x-2 border-solid bg-amber-200 font-black"
                style={{
                  left: percent(window.startMs),
                  width: percent(window.endMs - window.startMs),
                }}
              >
                {{ pending: '🔥', hit: '✓', miss: '✗' }[play.corn.turns[index]!]}
              </span>
            ))}
            <span
              className="absolute inset-y-0 w-1 -translate-x-1/2 bg-stone-800"
              style={{ left: percent(play.elapsedMs) }}
            />
          </div>
          <button
            type="button"
            className="poi-button minigame-primary w-full"
            // Keeps focus on the board, so Space stays a key press rather than a late click.
            onMouseDown={(event) => event.preventDefault()}
            onClick={turn}
          >
            {t('minigame.corn.turn')}
          </button>
        </>
      }
    />
  );
}
