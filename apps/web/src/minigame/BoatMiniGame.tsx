import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import {
  advanceBoat,
  BOAT_CONFIG,
  boatDone,
  boatGates,
  boatScore,
  boatToleranceM,
  createBoat,
  steerBoat,
  type BoatGate,
  type BoatState,
} from '@phuot/shared';
import { money } from '../hud/StopMenu';
import { t } from '../i18n';
import { saveScenePhoto, type ScenePhotoResult } from '../photo/photo-service';
import { useCharacterStore } from '../state/character-store';
import { useKeepsakeStore } from '../state/keepsake-store';
import { BoatScene } from './boat-scene';
import { MiniGameDialog } from './MiniGameDialog';
import { MiniScene, type MiniSceneHandle } from './MiniScene';
import { roundSeed } from './seed';
import { useEventMiniGame, type StopGame } from './useEventMiniGame';
import { useHeldSteer } from './useHeldSteer';
import './mini-scene.css';

interface Props {
  game: StopGame & { round: number };
  onClose(message?: string): void;
}

/** Cùng dung sai với luật, trừ một chút lề để "thẳng khe" luôn là qua được. */
function boatGuide(board: BoatState) {
  const gate = board.gates[board.passes.length];
  if (!gate) return 'finish';
  const off = gate.gapX - board.x;
  if (Math.abs(off) <= boatToleranceM(board.easy) * 0.75) return 'center';
  return off < 0 ? 'left' : 'right';
}

type Photo = { state: 'saving' } | (ScenePhotoResult & { state: 'done' }) | { state: 'failed' };

const photoMessage = {
  saved: 'minigame.boat.photo.saved',
  temporary: 'minigame.boat.photo.temporary',
  full: 'minigame.boat.photo.full',
  failed: 'minigame.boat.photo.failed',
} as const;

function PhotoCard({ photo }: { photo: Photo }) {
  const image = useRef<HTMLImageElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const blob = photo.state === 'done' ? photo.blob : undefined;
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    if (image.current) image.current.src = url;
    if (link.current) link.current.href = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const album = photo.state === 'done' ? photo.album : 'failed';
  return (
    <figure
      className="boat-photo"
      data-testid="boat-photo"
      data-state={photo.state}
      data-album={album}
    >
      {blob && <img ref={image} alt={t('minigame.boat.photo.alt')} />}
      <figcaption role="status">
        {t(photo.state === 'saving' ? 'minigame.boat.photo.saving' : photoMessage[album])}
      </figcaption>
      {blob && (
        <a ref={link} className="poi-button" download="phuot-chibi-song-nho-que.png">
          {t('photo.download')}
        </a>
      )}
    </figure>
  );
}

export function BoatMiniGame({ game, onClose }: Props) {
  const settled = useRef(false);
  const scene = useRef<MiniSceneHandle>(null);
  const [photo, setPhoto] = useState<Photo>();
  const [noShot, setNoShot] = useState(false);
  const { view, easy, setEasy, start, skip, update } = useEventMiniGame({
    game,
    config: BOAT_CONFIG,
    settled,
    createBoard: (easy) => createBoat({ easy, gates: boatGates(roundSeed(game)) }),
    advanceBoard: advanceBoat,
    scoreBoard: boatScore,
    isComplete: boatDone,
    placeId: () => game.session.boatMiniGamePlaceId,
    settle: (outcome) => {
      // Chụp trước khi chốt: màn kết quả sẽ gỡ cảnh 3D, và không có ảnh thì chưa tính lượt thưởng hôm nay.
      const shot = outcome.type === 'result' && outcome.grade === 'good' ? takeShot() : undefined;
      const result = game.session.settleBoatMiniGame(outcome, shot !== undefined);
      if (result.rewarded && shot) keepPhoto(shot);
      return result;
    },
    closeMessage: (status) =>
      status === 'success'
        ? `${t('poi.boat')} · ${t('poi.success')}`
        : t(status === 'insufficientFunds' ? 'poi.insufficientFunds' : 'minigame.boat.failed'),
    onClose,
  });

  function takeShot(): HTMLCanvasElement | undefined {
    let shot: HTMLCanvasElement | undefined;
    try {
      shot = scene.current?.snapshot();
    } catch {
      // Lỗi vẽ cũng như mất WebGL: chuyến thuyền vẫn tính, chỉ là chưa có ảnh.
    }
    setNoShot(shot === undefined);
    return shot;
  }

  function keepPhoto(shot: HTMLCanvasElement) {
    setPhoto({ state: 'saving' });
    game.session.onSound?.('photo');
    saveScenePhoto(shot, {
      title: t('minigame.boat.photo.title'),
      poseId: 'cheo-thuyen',
      attribution: t('world.attribution'),
    }).then(
      (saved) => setPhoto({ state: 'done', ...saved }),
      () => setPhoto({ state: 'failed' }),
    );
  }

  const playing = view.phase === 'playing';
  const steer = useHeldSteer(playing, (direction) =>
    update((board, elapsedMs) => steerBoat(board, direction, elapsedMs)),
  );

  function onBoardKeyDown(event: KeyboardEvent<HTMLElement>) {
    steer.onKeyDown(event);
  }

  const frameProps = { title: t('minigame.boat.title'), icon: '🛶' };
  const good = String(BOAT_CONFIG.goodScore);
  const instructions = t('minigame.boat.instructions').replace('{good}', good);
  const fare = t('minigame.boat.fare').replace(
    '{price}',
    money(game.session.economy.nhoQueBoatVnd),
  );

  if (view.phase === 'result')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={
          view.rewarded
            ? t('minigame.boat.source')
            : view.grade === 'good'
              ? t(noShot ? 'minigame.boat.noShot' : 'minigame.boat.claimed')
              : t('minigame.boat.noReward').replace('{good}', good)
        }
        phase="result"
        grade={view.grade}
        reward={view.rewarded ? t('minigame.boat.reward') : undefined}
        extra={photo && <PhotoCard photo={photo} />}
        onContinue={() => onClose()}
      />
    );
  if (view.phase === 'intro')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={`${instructions} ${fare}`}
        phase="intro"
        easy={easy}
        onEasyChange={setEasy}
        onStart={start}
        onSkip={skip}
      />
    );

  const { board, elapsedMs } = view;
  const guide = boatGuide(board);
  const last = board.passes.at(-1);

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
          <p className="boat-pips" aria-hidden="true">
            {board.gates.map((gate, index) => (
              <span key={gate.distM} data-pass={board.passes[index] ?? 'wait'}>
                {{ clear: '✓', bump: '✗', wait: '·' }[board.passes[index] ?? 'wait']}
              </span>
            ))}
          </p>
          <BoatBoard board={board} elapsedMs={elapsedMs} gates={board.gates} handle={scene} />
          <p className="mini-scene-hint" data-testid="boat-guide" data-side={guide}>
            {t(`minigame.boat.${guide}`)}
          </p>
          {/* Chỉ đổi sau mỗi cụm đá, nên trình đọc màn hình không bị dồn chữ. */}
          <p role="status" className="sr-only" data-testid="boat-score">
            {last ? `${t(`minigame.boat.${last}`)} ` : ''}
            {t('minigame.boat.score')
              .replace('{count}', String(boatScore(board)))
              .replace('{total}', String(board.gates.length))}
          </p>
          <div className="mini-scene-controls mini-scene-controls-two">
            <button type="button" className="poi-button" {...steer.button(-1, board.steer)}>
              <span aria-hidden="true">◀ </span>
              {t('minigame.boat.steerLeft')}
            </button>
            <button type="button" className="poi-button" {...steer.button(1, board.steer)}>
              {t('minigame.boat.steerRight')}
              <span aria-hidden="true"> ▶</span>
            </button>
          </div>
        </>
      }
    />
  );
}

function BoatBoard({
  board,
  elapsedMs,
  gates,
  handle,
}: {
  board: BoatState;
  elapsedMs: number;
  gates: readonly BoatGate[];
  handle: RefObject<MiniSceneHandle | null>;
}) {
  // Đá theo đề của ván này; giữ một hàm dựng cho cả ván để cảnh không bị dựng lại.
  const [create] = useState(() => () => {
    const { look } = useCharacterStore.getState();
    return new BoatScene(gates, board.easy, look, useKeepsakeStore.getState().worn);
  });
  return <MiniScene create={create} frame={{ board, elapsedMs }} handle={handle} />;
}
