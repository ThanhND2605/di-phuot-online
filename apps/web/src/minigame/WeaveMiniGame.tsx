import { useRef, useState, type KeyboardEvent } from 'react';
import {
  advanceWeave,
  createWeave,
  pressWeave,
  visibleWeavePattern,
  WEAVE_CONFIG,
  weavePatterns,
  weaveScore,
  type WeaveSymbol,
} from '@phuot/shared';
import { t } from '../i18n';
import { MiniGameDialog } from './MiniGameDialog';
import { useEventMiniGame, type StopGame } from './useEventMiniGame';

interface Props {
  game: StopGame;
  onClose(message?: string): void;
}

const symbols: readonly WeaveSymbol[] = [1, 2, 3];
const shapes = { 1: '◆', 2: '▲', 3: '●' } as const;

// Tính từ chuyến, nơi và phút trong game: bỏ qua rồi mở lại ngay không đổi được đề.
function seedFor(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

function WeaveMark({ symbol }: { symbol: WeaveSymbol }) {
  return (
    <>
      <span aria-hidden="true" className="text-3xl leading-none">
        {shapes[symbol]}
      </span>
      <strong>{symbol}</strong>
      <span className="sr-only">{t(`minigame.weave.pattern.${symbol}`)}</span>
    </>
  );
}

export function WeaveMiniGame({ game, onClose }: Props) {
  const settled = useRef(false);
  const [matches, setMatches] = useState<readonly boolean[]>([]);
  const { view, easy, setEasy, start, skip, update } = useEventMiniGame({
    game,
    config: WEAVE_CONFIG,
    settled,
    createBoard: (easy) =>
      createWeave({
        easy,
        patterns: weavePatterns(
          seedFor(
            `${game.session.seed}:${game.menu.id}:${Math.floor(game.session.state.clockMin)}`,
          ),
        ),
      }),
    advanceBoard: advanceWeave,
    scoreBoard: weaveScore,
    isComplete: (board) => board.phase === 'done',
    placeId: () => game.session.weaveMiniGamePlaceId,
    settle: (outcome) => game.session.settleWeaveMiniGame(outcome),
    // Bỏ qua thì quay lại menu trong im lặng, không có gì để báo.
    closeMessage: (status) =>
      status === 'success'
        ? ''
        : t(
            status === 'storageUnavailable' ? 'minigame.weave.saveFailed' : 'minigame.weave.failed',
          ),
    onClose,
  });

  function press(symbol: WeaveSymbol) {
    update((board, elapsedMs) => {
      const next = pressWeave(board, symbol, elapsedMs);
      const roundEnded = next.round > board.round || (next !== board && next.phase === 'done');
      if (roundEnded) setMatches((previous) => [...previous, next.score > board.score]);
      return next;
    });
  }

  function onBoardKeyDown(event: KeyboardEvent<HTMLElement>) {
    const symbol = symbols.find((n) => event.code === `Digit${n}` || event.code === `Numpad${n}`);
    if (symbol === undefined) return;
    event.preventDefault();
    if (!event.repeat) press(symbol);
  }

  const frameProps = { title: t('minigame.weave.title'), icon: '🧵' };
  const instructions = t('minigame.weave.instructions');

  if (view.phase === 'result')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={t(view.rewarded ? 'minigame.weave.source' : 'minigame.weave.noReward')}
        phase="result"
        grade={view.grade}
        reward={view.rewarded ? t('minigame.weave.reward') : undefined}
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
  const pattern = visibleWeavePattern(board);
  const previous = matches.at(-1);
  const length = board.patterns[board.round]!.length;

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
              {t('minigame.weave.round')
                .replace('{current}', String(board.round + 1))
                .replace('{total}', String(board.patterns.length))}
            </span>
            {board.patterns.map((_, index) => {
              const match = matches[index];
              return (
                <span key={index}>
                  <span aria-hidden="true">
                    {match === undefined ? (index === board.round ? '◉' : '○') : match ? '✓' : '✗'}
                  </span>
                  {match !== undefined && (
                    <span className="sr-only">
                      {t(match ? 'minigame.weave.correct' : 'minigame.weave.wrong')}
                    </span>
                  )}
                </span>
              );
            })}
          </p>
          <div
            role="status"
            data-testid="weave-step"
            data-phase={board.phase}
            className="grid w-full gap-2 text-center"
          >
            {/* Giữ chỗ cả khi trống để nút bấm không nhảy giữa hai pha. */}
            <span className="min-h-6">
              {previous !== undefined &&
                pattern &&
                t(previous ? 'minigame.weave.correct' : 'minigame.weave.wrong')}
            </span>
            <strong className="min-h-14 text-lg">
              {t(pattern ? 'minigame.weave.preview' : 'minigame.weave.input')}
            </strong>
            <ol className="m-0 flex w-full list-none justify-center gap-2 p-0">
              {Array.from({ length }, (_, index) => {
                const symbol = pattern ? pattern[index] : board.entered[index];
                return (
                  <li
                    key={index}
                    data-symbol={symbol}
                    className="flex h-20 max-w-12 min-w-0 flex-1 flex-col items-center justify-center rounded-xl bg-white"
                  >
                    {symbol ? <WeaveMark symbol={symbol} /> : <span aria-hidden="true">·</span>}
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="grid w-full grid-cols-3 gap-2">
            {symbols.map((symbol) => (
              <button
                key={symbol}
                type="button"
                className="poi-button flex min-h-20! min-w-0 flex-col items-center justify-center px-1!"
                aria-disabled={board.phase !== 'input'}
                style={{ opacity: board.phase === 'input' ? 1 : 0.6 }}
                // Keeps focus on the board, so digit keys keep working after a tap.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => press(symbol)}
              >
                <WeaveMark symbol={symbol} />
              </button>
            ))}
          </div>
        </>
      }
    />
  );
}
