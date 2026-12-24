import type { KeyboardEvent, RefObject } from 'react';
import { CORN_CONFIG, cornCue, cornScore, cornWindows, createCorn, turnCorn } from '@phuot/shared';
import { t } from '../i18n';
import { MiniGameDialog } from './MiniGameDialog';
import { useEventMiniGame, type EventGame } from './useEventMiniGame';

export interface CornGame extends EventGame {
  price: string;
}

interface Props {
  game: CornGame;
  /** Set before settling: the event disappears then, but the result screen must stay. */
  settled: RefObject<boolean>;
  onClose(message?: string): void;
}

export function CornMiniGame({ game, settled, onClose }: Props) {
  const { view, easy, setEasy, start, skip, update } = useEventMiniGame({
    game,
    config: CORN_CONFIG,
    settled,
    createBoard: (easy) => createCorn({ easy }),
    scoreBoard: cornScore,
    placeId: () => game.session.cornMiniGamePlaceId,
    settle: (outcome) => game.session.settleCornMiniGame(outcome),
    closeMessage: (status) =>
      status === 'success'
        ? `${t('event.corn-seller.buy')} · ${t('poi.success')}`
        : t(status === 'insufficientFunds' ? 'poi.insufficientFunds' : 'minigame.corn.failed'),
    onClose,
  });

  function turn() {
    update(turnCorn);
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

  if (view.phase === 'result')
    return (
      <MiniGameDialog
        {...frameProps}
        phase="result"
        grade={view.grade}
        reward={view.rewarded ? t('minigame.corn.reward') : undefined}
        onContinue={() => onClose()}
      />
    );
  if (view.phase === 'intro')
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

  const cue = cornCue(view.board, Math.min(view.elapsedMs, view.limitMs));
  const turned = view.board.turns[cue.index];
  const [icon, message] =
    cue.phase === 'open'
      ? (['🔥', 'minigame.corn.now'] as const)
      : cue.phase === 'upcoming'
        ? (['⏳', 'minigame.corn.wait'] as const)
        : turned === 'hit'
          ? (['✓', 'minigame.corn.hit'] as const)
          : (['✗', 'minigame.corn.miss'] as const);
  const percent = (ms: number) => `${Math.min(100, (ms / view.limitMs) * 100)}%`;

  return (
    <MiniGameDialog
      {...frameProps}
      phase="playing"
      limitMs={view.limitMs}
      remainingMs={view.limitMs - view.elapsedMs}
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
            {cornWindows(view.board.easy).map((window, index) => (
              <span
                key={window.startMs}
                className="absolute inset-y-0 grid place-items-center border-x-2 border-solid bg-amber-200 font-black"
                style={{
                  left: percent(window.startMs),
                  width: percent(window.endMs - window.startMs),
                }}
              >
                {{ pending: '🔥', hit: '✓', miss: '✗' }[view.board.turns[index]!]}
              </span>
            ))}
            <span
              className="absolute inset-y-0 w-1 -translate-x-1/2 bg-stone-800"
              style={{ left: percent(view.elapsedMs) }}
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
