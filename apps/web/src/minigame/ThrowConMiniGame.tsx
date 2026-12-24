import { useRef, useState, type KeyboardEvent } from 'react';
import {
  createThrowCon,
  moveThrowCon,
  pressThrowCon,
  THROW_CON_CONFIG,
  throwConPower,
  throwConScore,
  throwConThrows,
  throwConTolerance,
  type ThrowConState,
} from '@phuot/shared';
import { t } from '../i18n';
import { MiniGameDialog } from './MiniGameDialog';
import { seedFor } from './seed';
import { useEventMiniGame, type StopGame } from './useEventMiniGame';

interface Props {
  game: StopGame;
  onClose(message?: string): void;
}

const MAX_POWER = 100;
// Một bậc góc = 9 đơn vị ngang trong khung vẽ 240 rộng.
const STEP = 9;
const CENTER_X = 120;

/** Cùng điều kiện với luật trúng trong shared: nhãn không thể lệch khỏi kết quả ném. */
function angleZone(angle: number, tolerance: number) {
  return angle < -tolerance ? 'left' : angle > tolerance ? 'right' : 'center';
}
function powerZone(power: number, target: number, tolerance: number) {
  return power < target - tolerance ? 'weak' : power > target + tolerance ? 'strong' : 'medium';
}

function ConPole({ board }: { board: ThrowConState }) {
  const tolerance = throwConTolerance(board.easy).angle;
  const tipX = CENTER_X + board.angle * STEP;
  return (
    <svg viewBox="0 0 240 130" className="throwcon-pole" aria-hidden="true" focusable="false">
      <rect
        data-testid="throw-con-angle-zone"
        x={CENTER_X - tolerance * STEP}
        y="6"
        width={tolerance * STEP * 2}
        height="118"
        rx="8"
        fill="#bfe0b0"
        stroke="#7d946b"
        strokeDasharray="4 3"
      />
      <path d="M120 124V40" stroke="#8a6a4b" strokeWidth="5" strokeLinecap="round" />
      <circle cx={CENTER_X} cy="30" r="16" fill="none" stroke="#c97f6b" strokeWidth="5" />
      <line
        x1={CENTER_X}
        y1="124"
        x2={tipX}
        y2="14"
        stroke="#a75a24"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx={tipX} cy="14" r="6" fill="#e3a857" />
    </svg>
  );
}

export function ThrowConMiniGame({ game, onClose }: Props) {
  const settled = useRef(false);
  const [hits, setHits] = useState<readonly boolean[]>([]);
  const { view, easy, setEasy, start, skip, update } = useEventMiniGame({
    game,
    config: THROW_CON_CONFIG,
    settled,
    createBoard: (easy) =>
      createThrowCon({
        easy,
        throws: throwConThrows(
          seedFor(
            `${game.session.seed}:${game.menu.id}:${Math.floor(game.session.state.clockMin)}`,
          ),
        ),
      }),
    scoreBoard: throwConScore,
    isComplete: (board) => board.phase === 'done',
    placeId: () => game.session.throwConMiniGamePlaceId,
    settle: (outcome) => game.session.settleThrowConMiniGame(outcome),
    // Bỏ qua thì quay lại menu trong im lặng, không có gì để báo.
    closeMessage: (status) =>
      status === 'success'
        ? ''
        : t(
            status === 'storageUnavailable'
              ? 'minigame.throwCon.saveFailed'
              : 'minigame.throwCon.failed',
          ),
    onClose,
  });

  function move(direction: 1 | -1) {
    update((board, elapsedMs) => moveThrowCon(board, direction, elapsedMs));
  }

  function act() {
    update((board, elapsedMs) => {
      const next = pressThrowCon(board, elapsedMs);
      if (next.throwIndex > board.throwIndex)
        setHits((previous) => [...previous, next.score > board.score]);
      return next;
    });
  }

  function onBoardKeyDown(event: KeyboardEvent<HTMLElement>) {
    const direction =
      event.code === 'ArrowLeft' || event.code === 'KeyA'
        ? -1
        : event.code === 'ArrowRight' || event.code === 'KeyD'
          ? 1
          : 0;
    if (direction !== 0) {
      event.preventDefault();
      move(direction);
      return;
    }
    if (event.code === 'Space' || event.code === 'Enter' || event.code === 'NumpadEnter') {
      event.preventDefault();
      if (!event.repeat) act();
    }
  }

  const frameProps = { title: t('minigame.throwCon.title'), icon: '🎯' };
  const instructions = t('minigame.throwCon.instructions');

  if (view.phase === 'result')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={t(view.rewarded ? 'minigame.throwCon.source' : 'minigame.throwCon.noReward')}
        phase="result"
        grade={view.grade}
        reward={view.rewarded ? t('minigame.throwCon.reward') : undefined}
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
  const tolerance = throwConTolerance(board.easy);
  const target = board.throws[Math.min(board.throwIndex, board.throws.length - 1)]!.targetPower;
  const zoneLow = Math.max(0, target - tolerance.power);
  const zoneHigh = Math.min(MAX_POWER, target + tolerance.power);
  const power = throwConPower(board, elapsedMs);
  const angle = angleZone(board.angle, tolerance.angle);
  const powerLabel = power === null ? undefined : powerZone(power, target, tolerance.power);
  const previous = hits.at(-1);
  const aiming = board.phase === 'aim';

  return (
    <MiniGameDialog
      {...frameProps}
      instructions={instructions}
      phase="playing"
      limitMs={view.limitMs}
      remainingMs={view.limitMs - view.elapsedMs}
      onSkip={skip}
      onBoardKeyDown={onBoardKeyDown}
      board={
        <>
          <p className="m-0 flex flex-wrap items-center justify-center gap-3 font-black">
            <span>
              {t('minigame.throwCon.round')
                .replace('{current}', String(Math.min(board.throwIndex + 1, board.throws.length)))
                .replace('{total}', String(board.throws.length))}
            </span>
            {board.throws.map((_, index) => {
              const hit = hits[index];
              return (
                <span key={index}>
                  <span aria-hidden="true">
                    {hit === undefined ? (index === board.throwIndex ? '◉' : '○') : hit ? '✓' : '✗'}
                  </span>
                  {hit !== undefined && (
                    <span className="sr-only">
                      {t(hit ? 'minigame.throwCon.hit' : 'minigame.throwCon.miss')}
                    </span>
                  )}
                </span>
              );
            })}
          </p>
          {/* Chỉ đổi theo lượt và phím góc, không theo khung hình, nên đọc được mà không ồn. */}
          <div
            role="status"
            data-testid="throw-con-status"
            data-phase={board.phase}
            className="grid w-full gap-1 text-center"
          >
            <strong>{t(aiming ? 'minigame.throwCon.aim' : 'minigame.throwCon.power')}</strong>
            <span className="min-h-6">
              {previous !== undefined && aiming
                ? t(previous ? 'minigame.throwCon.hit' : 'minigame.throwCon.miss')
                : ''}
            </span>
            <span data-testid="throw-con-angle" data-zone={angle}>
              {t(`minigame.throwCon.angle.${angle}`)}
            </span>
          </div>
          <ConPole board={board} />
          <div className="throwcon-meter" aria-hidden="true">
            <div
              className="throwcon-zone"
              data-testid="throw-con-power-zone"
              style={{ left: `${zoneLow}%`, width: `${zoneHigh - zoneLow}%` }}
            />
            {power !== null && <div className="throwcon-marker" style={{ left: `${power}%` }} />}
          </div>
          <p
            aria-hidden="true"
            className="m-0 min-h-6 font-black"
            data-testid="throw-con-power"
            data-zone={powerLabel ?? 'none'}
          >
            {powerLabel ? t(`minigame.throwCon.power.${powerLabel}`) : ''}
          </p>
          <div className="grid w-full grid-cols-3 gap-2">
            {(
              [
                ['left', -1],
                ['right', 1],
              ] as const
            ).map(([side, direction]) => (
              <button
                key={side}
                type="button"
                className="poi-button throwcon-button"
                aria-disabled={!aiming}
                style={{ opacity: aiming ? 1 : 0.6 }}
                // Giữ tiêu điểm ở bảng chơi để phím mũi tên còn dùng được sau khi chạm.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => move(direction)}
              >
                {t(`minigame.throwCon.${side}`)}
              </button>
            ))}
            <button
              type="button"
              className="poi-button throwcon-button minigame-primary"
              onMouseDown={(event) => event.preventDefault()}
              onClick={act}
            >
              {t(aiming ? 'minigame.throwCon.lock' : 'minigame.throwCon.throw')}
            </button>
          </div>
        </>
      }
    />
  );
}
