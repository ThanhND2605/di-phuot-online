import { useRef, useState, type KeyboardEvent } from 'react';
import {
  advanceRhythm,
  countHits,
  createRhythm,
  POUND_CAKE_CONFIG,
  poundCakeNotes,
  poundCakeScore,
  poundCakeTiming,
  pressRhythm,
  rhythmDone,
  type RhythmJudgement,
} from '@phuot/shared';
import { t } from '../i18n';
import { MiniGameDialog } from './MiniGameDialog';
import {
  PRESS_SHOWN_MS,
  pressedLane,
  RhythmBoard,
  type RhythmLane,
  type RhythmPress,
} from './RhythmBoard';
import { useEventMiniGame, type StopGame } from './useEventMiniGame';

interface Props {
  game: StopGame & { round: number };
  onClose(message?: string): void;
}

const cakeLanes = (): readonly RhythmLane[] => [
  {
    label: t('minigame.poundCake.pound'),
    keyHint: 'Space',
    color: '#8a5a2c',
    codes: ['Space', 'Enter', 'NumpadEnter'],
    mark: (
      <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
        <path d="M10 1h4v11h-4Z" />
        <rect x="5" y="11" width="14" height="12" rx="4" />
      </svg>
    ),
  },
];

interface SceneProps {
  down: boolean;
  /** 0 đến 1: bột dẻo và phẳng dần theo số nhịp trúng. */
  progress: number;
  verdict?: RhythmJudgement;
}

function MortarScene({ down, progress, verdict }: SceneProps) {
  const spread = 26 + progress * 14;
  const height = 19 - progress * 5 - (down ? 4 : 0);
  return (
    <svg viewBox="0 0 160 170" className="rhythm-scene" aria-hidden="true" focusable="false">
      <ellipse cx="80" cy="160" rx="62" ry="7" fill="#d9ccb8" />
      <path
        d="M22 100h116q-2 46-34 54v6H56v-6q-32-8-34-54Z"
        fill="#a8703c"
        stroke="#6b4522"
        strokeWidth="3"
      />
      <ellipse cx="80" cy="100" rx="58" ry="15" fill="#6b4522" />
      <ellipse cx="80" cy="100" rx="51" ry="11" fill="#8a5a2c" />
      <ellipse
        cx="80"
        cy="98"
        rx={spread}
        ry={height * 0.62}
        fill="#fffaf0"
        stroke="#e3d3b8"
        strokeWidth="2"
      />
      <g transform={`translate(0 ${down ? 34 : 0})`}>
        <rect
          x="74"
          y="-40"
          width="12"
          height="78"
          rx="5"
          fill="#c99a5f"
          stroke="#6b4522"
          strokeWidth="2.5"
        />
        <rect
          x="64"
          y="28"
          width="32"
          height="32"
          rx="9"
          fill="#b98247"
          stroke="#6b4522"
          strokeWidth="2.5"
        />
      </g>
      {/* Mặt cười đặt ở thân cối để chày không che mất phản hồi. */}
      <g fill="#fff2db">
        <circle cx="66" cy="126" r="3.4" />
        <circle cx="94" cy="126" r="3.4" />
      </g>
      <path
        d={verdict === 'miss' ? 'M73 139q7-6 14 0' : 'M73 134q7 7 14 0'}
        fill="none"
        stroke="#fff2db"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {down && verdict === 'hit' && (
        <path
          d="M30 84 18 74M130 84l12-10M42 74l-6-14M118 74l6-14"
          stroke="#e3a857"
          strokeWidth="4"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

export function PoundCakeMiniGame({ game, onClose }: Props) {
  const settled = useRef(false);
  const [press, setPress] = useState<RhythmPress>();
  const [cake, setCake] = useState<'packed' | 'eaten' | null>(null);
  const { view, easy, setEasy, start, skip, update } = useEventMiniGame({
    game,
    config: POUND_CAKE_CONFIG,
    settled,
    createBoard: (easy) => createRhythm({ notes: poundCakeNotes(easy), ...poundCakeTiming(easy) }),
    advanceBoard: advanceRhythm,
    scoreBoard: (board) => poundCakeScore(board.judged),
    isComplete: rhythmDone,
    placeId: () => game.session.poundCakeMiniGamePlaceId,
    settle: (outcome) => {
      const result = game.session.settlePoundCakeMiniGame(outcome);
      setCake(result.cake);
      return result;
    },
    // Bỏ qua thì quay lại menu trong im lặng, không có gì để báo.
    closeMessage: (status) => (status === 'success' ? '' : t('minigame.poundCake.failed')),
    onClose,
  });
  const lanes = cakeLanes();

  function play(lane: number) {
    update((board, elapsedMs) => {
      setPress({ lane, atMs: elapsedMs });
      return pressRhythm(board, lane, elapsedMs);
    });
  }

  function onBoardKeyDown(event: KeyboardEvent<HTMLElement>) {
    const lane = pressedLane(event, lanes);
    if (lane !== undefined) play(lane);
  }

  const frameProps = { title: t('minigame.poundCake.title'), icon: '🍡' };
  const instructions = t('minigame.poundCake.instructions').replace(
    '{good}',
    String(POUND_CAKE_CONFIG.goodScore),
  );

  if (view.phase === 'result')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={
          view.rewarded
            ? t('minigame.poundCake.source')
            : view.grade === 'good'
              ? t('minigame.rhythm.claimed')
              : t('minigame.poundCake.noReward').replace(
                  '{good}',
                  String(POUND_CAKE_CONFIG.goodScore),
                )
        }
        phase="result"
        grade={view.grade}
        reward={
          view.rewarded
            ? t(cake === 'packed' ? 'minigame.poundCake.packed' : 'minigame.poundCake.eaten')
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
  const hits = countHits(board.judged);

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
        <RhythmBoard
          notes={board.notes}
          verdicts={board.judged}
          windowMs={board.windowMs}
          elapsedMs={elapsedMs}
          lanes={lanes}
          press={press}
          onPress={play}
          scene={
            <MortarScene
              down={press !== undefined && elapsedMs - press.atMs < PRESS_SHOWN_MS}
              progress={hits / board.notes.length}
              verdict={board.judged.at(-1)}
            />
          }
          score={t('minigame.rhythm.score')
            .replace('{hits}', String(hits))
            .replace('{total}', String(board.notes.length))}
        />
      }
    />
  );
}
