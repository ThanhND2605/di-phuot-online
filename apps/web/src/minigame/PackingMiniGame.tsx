import { useRef, type KeyboardEvent } from 'react';
import {
  createPacking,
  dropPacking,
  movePacking,
  PACKING_BONUS_VND,
  PACKING_COLUMNS,
  PACKING_CONFIG,
  PACKING_ROWS,
  packingOffset,
  packingPiece,
  packingScore,
  packingTolerance,
  questPackingCargo,
  rotatePacking,
  type PackingState,
} from '@phuot/shared';
import { t, type MessageKey } from '../i18n';
import { money } from '../hud/StopMenu';
import { questAcceptReasons } from '../hud/quest-reasons';
import { MiniGameDialog } from './MiniGameDialog';
import { useEventMiniGame, type StopGame } from './useEventMiniGame';

interface Props {
  game: StopGame;
  questId: string;
  onClose(message?: string): void;
}

// Hàng phụ phía trên giá để vẽ món đang cầm; cao hơn một ô để món hẹp vẫn đủ tên và số kg.
const HOLD_ROWS = 1.5;
const GRID_ROWS = PACKING_ROWS + HOLD_ROWS;
const MIDDLE = PACKING_COLUMNS / 2;

type Zone = 'none' | 'balanced' | 'slight' | 'heavy';

function balanceOf(board: PackingState) {
  const signed = packingOffset(board);
  if (signed === null) return { zone: 'none' as Zone, side: 'none' as const, signed: 0 };
  const off = Math.abs(signed);
  const tolerance = packingTolerance(board.easy);
  const zone: Zone =
    off <= tolerance.good ? 'balanced' : off <= tolerance.pass ? 'slight' : 'heavy';
  return { zone, side: signed < 0 ? ('left' as const) : ('right' as const), signed };
}

function cellStyle(column: number, row: number, width: number, height: number) {
  return {
    left: `${(column / PACKING_COLUMNS) * 100}%`,
    width: `${(width / PACKING_COLUMNS) * 100}%`,
    bottom: `${(row / GRID_ROWS) * 100}%`,
    height: `${(height / GRID_ROWS) * 100}%`,
  };
}

function PieceLabel({
  id,
  size,
  weightKg,
}: {
  id: string;
  size: 'small' | 'bulky';
  weightKg: number;
}) {
  return (
    <>
      <span className="packing-name">
        <span aria-hidden="true">{size === 'bulky' ? '📦' : '🎒'}</span>{' '}
        {t(`cargo.${id}` as MessageKey)}
      </span>
      <small>
        {weightKg} {t('questUi.kg')}
      </small>
      <span className="sr-only">{t(`minigame.packing.size.${size}`)}</span>
    </>
  );
}

// Bóng rơi lấy từ chính luật thả, nên chỗ hiện ra không thể khác chỗ món thật sự nằm.
function previewDrop(board: PackingState) {
  const landed = packingPiece(board) ? dropPacking(board, 0) : undefined;
  const lands = landed !== undefined && landed.placed.length > board.placed.length;
  return { lands, ghost: lands ? landed.placed.at(-1) : undefined };
}

function PackingBoard({ board }: { board: PackingState }) {
  const held = packingPiece(board);
  const heldCargo = board.cargo[board.index];
  const { lands, ghost } = previewDrop(board);
  const sizeOf = (id: string) => board.cargo.find((cargo) => cargo.id === id)?.size ?? 'small';
  return (
    <div className="packing-rack" role="img" aria-label={t('minigame.packing.view')}>
      {Array.from({ length: PACKING_COLUMNS * PACKING_ROWS }, (_, index) => (
        <span
          key={index}
          className="packing-cell"
          style={cellStyle(index % PACKING_COLUMNS, Math.floor(index / PACKING_COLUMNS), 1, 1)}
        />
      ))}
      {board.placed.map((piece) => (
        <div
          key={piece.id}
          className="packing-piece"
          data-testid="packing-placed"
          data-size={sizeOf(piece.id)}
          style={cellStyle(piece.column, piece.row, piece.width, piece.height)}
        >
          <PieceLabel id={piece.id} size={sizeOf(piece.id)} weightKg={piece.weightKg} />
        </div>
      ))}
      {ghost && (
        <div
          className="packing-ghost"
          data-testid="packing-ghost"
          data-column={ghost.column}
          data-row={ghost.row}
          style={cellStyle(ghost.column, ghost.row, ghost.width, ghost.height)}
        >
          <span className="sr-only">{t('minigame.packing.landing')}</span>
        </div>
      )}
      {held && heldCargo && (
        <div
          className="packing-piece packing-held"
          data-testid="packing-held"
          data-size={heldCargo.size}
          data-column={held.column}
          data-lands={lands}
          style={cellStyle(held.column, PACKING_ROWS, held.width, HOLD_ROWS)}
        >
          <PieceLabel id={heldCargo.id} size={heldCargo.size} weightKg={heldCargo.weightKg} />
        </div>
      )}
    </div>
  );
}

function BalanceBar({ board }: { board: PackingState }) {
  const tolerance = packingTolerance(board.easy);
  const { zone, side, signed } = balanceOf(board);
  const percent = (columns: number) => `${(columns / PACKING_COLUMNS) * 100}%`;
  const label =
    zone === 'none'
      ? t('minigame.packing.balance.none')
      : zone === 'balanced'
        ? t('minigame.packing.balance.balanced')
        : t(`minigame.packing.balance.${zone}.${side === 'left' ? 'left' : 'right'}`);
  return (
    <div
      className="packing-balance"
      data-testid="packing-balance"
      data-zone={zone}
      data-side={zone === 'none' || zone === 'balanced' ? 'none' : side}
    >
      <div
        className="packing-beam"
        aria-hidden="true"
        style={{ transform: `rotate(${Math.max(-12, Math.min(12, signed * 10))}deg)` }}
      >
        <span
          className="packing-band packing-band-pass"
          style={{ left: percent(MIDDLE - tolerance.pass), width: percent(tolerance.pass * 2) }}
        />
        <span
          className="packing-band packing-band-good"
          style={{ left: percent(MIDDLE - tolerance.good), width: percent(tolerance.good * 2) }}
        />
        <span className="packing-centerline" />
        {zone !== 'none' && (
          <span
            className="packing-marker"
            style={{ left: percent(Math.max(0, Math.min(PACKING_COLUMNS, MIDDLE + signed))) }}
          />
        )}
      </div>
      <strong role="status" className="packing-balance-label">
        {label}
      </strong>
    </div>
  );
}

export function PackingMiniGame({ game, questId, onClose }: Props) {
  const settled = useRef(false);
  const quest = game.session.content.quests.find((entry) => entry.id === questId);
  const { view, easy, setEasy, start, skip, update } = useEventMiniGame({
    game,
    config: PACKING_CONFIG,
    settled,
    createBoard: (easy) => createPacking({ easy, cargo: quest ? questPackingCargo(quest) : [] }),
    scoreBoard: packingScore,
    isComplete: (board) => board.phase === 'done',
    placeId: () =>
      quest && game.session.canPlayPackingMiniGame(questId) ? quest.giver.id : undefined,
    settle: (outcome) => game.session.settlePackingMiniGame(questId, outcome),
    // Bỏ qua vẫn là nhận việc, nên báo đã nhận; chỉ lý do từ chối mới khác.
    closeMessage: (status) =>
      t(
        status === 'success'
          ? 'questUi.accepted'
          : status in questAcceptReasons
            ? questAcceptReasons[status as keyof typeof questAcceptReasons]
            : 'questUi.unavailable',
      ),
    onClose,
  });

  const move = (direction: 1 | -1) =>
    update((board, elapsedMs) => movePacking(board, direction, elapsedMs));
  const rotate = () => update((board, elapsedMs) => rotatePacking(board, elapsedMs));
  const place = () => update((board, elapsedMs) => dropPacking(board, elapsedMs));

  function onBoardKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      event.preventDefault();
      move(-1);
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      event.preventDefault();
      move(1);
    } else if (event.code === 'ArrowUp' || event.code === 'KeyW') {
      event.preventDefault();
      if (!event.repeat) rotate();
    } else if (event.code === 'Space' || event.code === 'Enter' || event.code === 'NumpadEnter') {
      event.preventDefault();
      if (!event.repeat) place();
    }
  }

  const frameProps = { title: t('minigame.packing.title'), icon: '🧳' };

  if (view.phase === 'result')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={t(
          view.rewarded ? 'minigame.packing.acceptedBonus' : 'minigame.packing.acceptedPlain',
        )}
        phase="result"
        grade={view.grade}
        reward={
          view.rewarded
            ? t('minigame.packing.reward').replace('{amount}', money(PACKING_BONUS_VND))
            : undefined
        }
        onContinue={() => onClose()}
      />
    );
  if (view.phase === 'intro')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={t('minigame.packing.instructions')}
        phase="intro"
        easy={easy}
        onEasyChange={setEasy}
        onStart={start}
        onSkip={skip}
      />
    );

  const { board } = view;
  const { lands } = previewDrop(board);
  const left = board.cargo
    .slice(0, board.index)
    .filter((cargo) => !board.placed.some((piece) => piece.id === cargo.id));
  return (
    <MiniGameDialog
      {...frameProps}
      instructions={t('minigame.packing.instructions')}
      phase="playing"
      limitMs={view.limitMs}
      remainingMs={view.limitMs - view.elapsedMs}
      onSkip={skip}
      onBoardKeyDown={onBoardKeyDown}
      board={
        <>
          <p className="m-0 font-black" data-testid="packing-round">
            {t('minigame.packing.round')
              .replace('{current}', String(Math.min(board.index + 1, board.cargo.length)))
              .replace('{total}', String(board.cargo.length))}
          </p>
          <PackingBoard board={board} />
          <BalanceBar board={board} />
          <p className="m-0 min-h-6 text-center font-bold" data-testid="packing-note">
            {!lands && (
              <span className="block" data-testid="packing-warning">
                {t('minigame.packing.tooHigh')}
              </span>
            )}
            {left.length > 0 && (
              <span className="block" data-testid="packing-dropped">
                {t('minigame.packing.dropped').replace(
                  '{names}',
                  left.map((cargo) => t(`cargo.${cargo.id}` as MessageKey)).join(', '),
                )}
              </span>
            )}
          </p>
          <div className="grid w-full grid-cols-4 gap-2">
            {(
              [
                ['left', () => move(-1)],
                ['right', () => move(1)],
                ['rotate', rotate],
                ['place', place],
              ] as const
            ).map(([name, action]) => (
              <button
                key={name}
                type="button"
                className={`poi-button throwcon-button${name === 'place' ? ' minigame-primary' : ''}`}
                // Giữ tiêu điểm ở bảng chơi để phím còn dùng được sau khi chạm.
                onMouseDown={(event) => event.preventDefault()}
                onClick={action}
              >
                {t(`minigame.packing.${name}`)}
              </button>
            ))}
          </div>
        </>
      }
    />
  );
}
