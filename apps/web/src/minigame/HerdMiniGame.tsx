import { useState, type KeyboardEvent, type RefObject } from 'react';
import {
  advanceHerd,
  createHerd,
  HERD_CONFIG,
  herdDone,
  herdHornReady,
  herdReachM,
  herdScore,
  honkHerd,
  steerHerd,
  type HerdState,
} from '@phuot/shared';
import { t } from '../i18n';
import { useCharacterStore } from '../state/character-store';
import { useKeepsakeStore } from '../state/keepsake-store';
import { HerdScene } from './herd-scene';
import { MiniGameDialog } from './MiniGameDialog';
import { MiniScene } from './MiniScene';
import { seedFor } from './seed';
import { useEventMiniGame, type EventGame } from './useEventMiniGame';
import { useHeldSteer } from './useHeldSteer';
import './mini-scene.css';

interface Props {
  game: EventGame;
  /** Set before settling: the event disappears then, but the result screen must stay. */
  settled: RefObject<boolean>;
  onClose(message?: string): void;
}

/** Con đang gặm cỏ gần xe nhất: chữ gợi ý phải đủ để chơi mà không cần nhìn cảnh 3D. */
function herdGuide(board: HerdState) {
  const reachM = herdReachM(board.easy);
  const inReach = board.goats.filter((goat) => Math.abs(goat.x - board.bikeX) <= reachM);
  const waiting = inReach.filter((goat) => goat.mode === 'graze').length;
  const running = inReach.some((goat) => goat.mode === 'run');
  if (waiting > 0) return { side: 'ahead', waiting, running } as const;
  const nearest = board.goats
    .filter((goat) => goat.mode === 'graze')
    .sort((a, b) => Math.abs(a.x - board.bikeX) - Math.abs(b.x - board.bikeX))[0];
  if (!nearest) return { side: 'none', waiting, running } as const;
  return { side: nearest.x < board.bikeX ? 'left' : 'right', waiting, running } as const;
}

export function HerdMiniGame({ game, settled, onClose }: Props) {
  const [keepsake, setKeepsake] = useState(false);
  const { view, easy, setEasy, start, skip, update } = useEventMiniGame({
    game,
    config: HERD_CONFIG,
    settled,
    createBoard: (easy) => {
      const { session } = game;
      const seed = seedFor(
        `${session.seed}:${session.herdMiniGamePlaceId}:${Math.floor(session.state.clockMin)}`,
      );
      return createHerd({ easy, seed });
    },
    advanceBoard: advanceHerd,
    scoreBoard: herdScore,
    isComplete: herdDone,
    placeId: () => game.session.herdMiniGamePlaceId,
    settle: (outcome) => {
      const result = game.session.settleHerdMiniGame(outcome);
      setKeepsake(result.keepsake);
      return result;
    },
    closeMessage: (status) =>
      status === 'success'
        ? `${t('event.dan-de-qua-duong.cho')} · ${t('poi.success')}`
        : t('minigame.herd.failed'),
    onClose,
  });
  const playing = view.phase === 'playing';
  const steer = useHeldSteer(playing, (direction) =>
    update((board, elapsedMs) => steerHerd(board, direction, elapsedMs)),
  );
  // Đọc một lần khi mở trò: dựng lại cảnh giữa ván sẽ làm hình giật.
  const [create] = useState(() => () => {
    const { look } = useCharacterStore.getState();
    return new HerdScene(
      HERD_CONFIG.maxScore,
      look,
      useKeepsakeStore.getState().worn,
      game.session.bikeId,
    );
  });

  function honk() {
    update((board, elapsedMs) => {
      const next = honkHerd(board, elapsedMs);
      if (next.lastHornMs !== board.lastHornMs) game.session.onSound?.('horn');
      return next;
    });
  }

  function onBoardKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (steer.onKeyDown(event)) return;
    if (event.code !== 'Space' && event.code !== 'KeyH') return;
    event.preventDefault();
    if (!event.repeat) honk();
  }

  const frameProps = { title: t('minigame.herd.title'), icon: '🐐' };
  const good = String(HERD_CONFIG.goodScore);
  const instructions = t('minigame.herd.instructions').replace('{good}', good);

  if (view.phase === 'result')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={
          view.rewarded
            ? t(keepsake ? 'minigame.herd.gift' : 'minigame.herd.thanks')
            : view.grade === 'good'
              ? t('minigame.herd.claimed')
              : t('minigame.herd.noReward').replace('{good}', good)
        }
        phase="result"
        grade={view.grade}
        reward={
          view.rewarded
            ? keepsake
              ? `${t('minigame.herd.keepsake')}, ${t('minigame.herd.reward')}`
              : t('minigame.herd.reward')
            : undefined
        }
        onContinue={() => onClose()}
      />
    );
  if (view.phase === 'intro')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={instructions}
        phase="intro"
        easy={easy}
        onEasyChange={setEasy}
        onStart={start}
        onSkip={skip}
      />
    );

  const { board, elapsedMs } = view;
  const guide = herdGuide(board);
  const startled = board.goats.some((goat) => goat.mode === 'startled');
  const message = startled
    ? t('minigame.herd.startled')
    : guide.side === 'ahead'
      ? guide.running && !board.easy
        ? t('minigame.herd.wait')
        : t('minigame.herd.ahead').replace('{count}', String(guide.waiting))
      : t(`minigame.herd.${guide.side}`);

  return (
    <MiniGameDialog
      {...frameProps}
      instructions={instructions}
      phase="playing"
      limitMs={view.limitMs}
      remainingMs={view.limitMs - elapsedMs}
      onSkip={skip}
      onBoardKeyDown={onBoardKeyDown}
      board={
        <>
          <p role="status" className="m-0 font-black" data-testid="herd-score">
            {t('minigame.herd.score')
              .replace('{count}', String(herdScore(board)))
              .replace('{total}', String(board.goats.length))}
          </p>
          <MiniScene create={create} frame={{ board, elapsedMs }} />
          <p
            className="mini-scene-hint"
            data-testid="herd-guide"
            data-side={guide.side}
            data-running={guide.running}
            data-startled={startled}
          >
            {message}
          </p>
          <div className="mini-scene-controls">
            <button type="button" className="poi-button" {...steer.button(-1, board.steer)}>
              <span aria-hidden="true">◀ </span>
              {t('minigame.herd.steerLeft')}
            </button>
            <button
              type="button"
              className="poi-button minigame-primary"
              aria-disabled={!herdHornReady(board)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={honk}
            >
              <span aria-hidden="true">📯 </span>
              {t('minigame.herd.honk')}
            </button>
            <button type="button" className="poi-button" {...steer.button(1, board.steer)}>
              {t('minigame.herd.steerRight')}
              <span aria-hidden="true"> ▶</span>
            </button>
          </div>
        </>
      }
    />
  );
}
