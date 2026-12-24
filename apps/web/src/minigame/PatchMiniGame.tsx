import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import {
  createPatch,
  dipTube,
  gluePatch,
  PATCH_CONFIG,
  patchPressure,
  patchPumpWindow,
  patchScore,
  pickLeak,
  startPump,
  stopPump,
  type LeakZone,
  type PatchState,
} from '@phuot/shared';
import { t } from '../i18n';
import { MiniGameDialog } from './MiniGameDialog';
import { useEventMiniGame, type EventGame } from './useEventMiniGame';

interface Props {
  game: EventGame;
  /** Set before settling: the event disappears then, but the result screen must stay. */
  settled: RefObject<boolean>;
  onClose(message?: string): void;
}

const zones: readonly LeakZone[] = [1, 2, 3];

// Tính từ nơi và phút trong chuyến: tải lại không đổi được đáp án, lượt ở nơi khác thì đổi.
function leakZoneFor(seed: string): LeakZone {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return zones[hash % zones.length]!;
}

function mainAction(board: PatchState, elapsedMs: number): PatchState {
  switch (board.phase) {
    case 'dip':
      return dipTube(board, elapsedMs);
    case 'glue':
      return gluePatch(board, elapsedMs);
    case 'pump-ready':
      return startPump(board, elapsedMs);
    case 'pumping':
      return stopPump(board, elapsedMs);
    default:
      return board;
  }
}

const steps = {
  dip: { icon: '🛞', action: 'minigame.patch.dip', hint: 'minigame.patch.dipHint' },
  find: { icon: '🔍', action: 'minigame.patch.pickZone', hint: 'minigame.patch.findHint' },
  glue: { icon: '🩹', action: 'minigame.patch.glue', hint: 'minigame.patch.glueHint' },
  'pump-ready': {
    icon: '💨',
    action: 'minigame.patch.pumpStart',
    hint: 'minigame.patch.pumpHint',
  },
  pumping: { icon: '💨', action: 'minigame.patch.pumpStop', hint: 'minigame.patch.pumpingHint' },
  done: { icon: '✓', action: 'minigame.patch.pumpStop', hint: 'minigame.patch.pumpingHint' },
} as const;

export function PatchMiniGame({ game, settled, onClose }: Props) {
  const { view, easy, setEasy, start, skip, update } = useEventMiniGame({
    game,
    config: PATCH_CONFIG,
    settled,
    createBoard: (easy) =>
      createPatch({
        easy,
        leakZone: leakZoneFor(
          `${game.session.patchMiniGamePlaceId}:${Math.floor(game.session.state.clockMin)}`,
        ),
      }),
    scoreBoard: patchScore,
    // Không có thao tác nào sau khi ngừng bơm, chờ hết giờ chỉ làm mất nhịp.
    isComplete: (board) => board.phase === 'done',
    placeId: () => game.session.patchMiniGamePlaceId,
    settle: (outcome) => game.session.settlePatchMiniGame(outcome),
    closeMessage: (status) =>
      t(status === 'success' ? 'minigame.patch.skipped' : 'minigame.patch.failed'),
    onClose,
  });

  function act() {
    update(mainAction);
  }

  function pick(zone: LeakZone) {
    update((board, elapsedMs) => pickLeak(board, zone, elapsedMs));
  }

  function onBoardKeyDown(event: KeyboardEvent<HTMLElement>) {
    const zone = zones.find((n) => event.code === `Digit${n}` || event.code === `Numpad${n}`);
    if (event.code !== 'Space' && zone === undefined) return;
    event.preventDefault();
    if (event.repeat) return;
    if (zone === undefined) act();
    else pick(zone);
  }

  const frameProps = { title: t('minigame.patch.title'), icon: '🛞' };
  const instructions = t('minigame.patch.instructions');

  if (view.phase === 'result')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={t('minigame.patch.done')}
        phase="result"
        grade={view.grade}
        reward={view.rewarded ? t('minigame.patch.reward') : undefined}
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

  const { board } = view;
  const step = steps[board.phase];
  const finding = board.phase === 'find';
  let status: ReactNode = t(step.hint);
  if (finding && board.missed) status = t('minigame.patch.missed');

  const { startMs, endMs } = patchPumpWindow(board.easy);
  const percent = (ms: number) => `${Math.min(100, (ms / (endMs * 1.4)) * 100)}%`;
  const pressure = patchPressure(board, view.elapsedMs);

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
          <p
            role="status"
            data-testid="patch-step"
            data-phase={board.phase}
            className="m-0 min-h-14 w-full text-center text-lg font-black"
          >
            <span aria-hidden="true">{step.icon} </span>
            {status}
          </p>
          {/* Chậu nước: bọt chỉ hiện sau khi nhúng săm, nhận ra bằng hình và chữ. */}
          <div className="grid w-full grid-cols-3 gap-2 rounded-3xl border-4 border-solid border-sky-300 bg-sky-100 p-2">
            {zones.map((zone) => {
              const bubbling = board.phase !== 'dip' && zone === board.leakZone;
              const patched = bubbling && board.phase !== 'find' && board.phase !== 'glue';
              return (
                <button
                  key={zone}
                  type="button"
                  className="poi-button flex min-h-20! min-w-0 flex-col items-center justify-center px-1! text-sm!"
                  aria-disabled={!finding}
                  // Keeps focus on the board, so Space stays a key press rather than a late click.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(zone)}
                >
                  <strong>
                    {zone} · {t(`minigame.patch.zone.${zone}`)}
                  </strong>
                  <span aria-hidden="true" className="text-2xl">
                    {patched ? '🩹' : bubbling ? '🫧' : '⭕'}
                  </span>
                  {board.phase !== 'dip' && (
                    <span>
                      {t(
                        patched
                          ? 'minigame.patch.patched'
                          : bubbling
                            ? 'minigame.patch.bubbles'
                            : 'minigame.patch.noBubbles',
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {/* Giữ chỗ từ đầu để nút bơm không nhảy khỏi ngón tay khi thanh áp suất hiện ra. */}
          <div
            className={`grid w-full justify-items-center gap-3 ${
              board.phase === 'pumping' ? '' : 'invisible'
            }`}
          >
            <p
              role="status"
              data-testid="patch-pressure"
              data-pressure={pressure}
              className="m-0 text-2xl font-black"
            >
              {t(`minigame.patch.pressure.${pressure}`)}
            </p>
            <div
              aria-hidden="true"
              className="relative h-9 w-full overflow-hidden rounded-xl bg-white"
            >
              <span
                className="absolute inset-y-0 grid place-items-center border-x-2 border-solid bg-amber-200 font-black"
                style={{ left: percent(startMs), width: percent(endMs - startMs) }}
              >
                ✓
              </span>
              <span
                className="absolute inset-y-0 w-1 -translate-x-1/2 bg-stone-800"
                style={{ left: percent(view.elapsedMs - (board.pumpStartedMs ?? view.elapsedMs)) }}
              />
            </div>
          </div>
          <button
            type="button"
            className="poi-button minigame-primary w-full"
            aria-disabled={finding}
            style={{ opacity: finding ? 0.6 : 1 }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={act}
          >
            {t(step.action)}
          </button>
        </>
      }
    />
  );
}
