import { useRef, useState, type KeyboardEvent } from 'react';
import {
  advanceRhythm,
  bestStreak,
  createRhythm,
  pressRhythm,
  rhythmDone,
  SHUTTLECOCK_CONFIG,
  shuttlecockNotes,
  shuttlecockScore,
  shuttlecockTiming,
  type RhythmJudgement,
  type RhythmNote,
} from '@phuot/shared';
import { t } from '../i18n';
import { MiniGameDialog } from './MiniGameDialog';
import {
  PRESS_SHOWN_MS,
  pressedLane,
  RhythmBoard,
  useReducedMotion,
  type RhythmLane,
  type RhythmPress,
} from './RhythmBoard';
import { roundSeed } from './seed';
import { useEventMiniGame, type StopGame } from './useEventMiniGame';

interface Props {
  game: StopGame & { round: number };
  onClose(message?: string): void;
}

const arrows = [
  'M14 3 5 12l9 9v-6h6V9h-6Z',
  'M3 10l9 11 9-11h-6V3H9v7Z',
  'M10 3l9 9-9 9v-6H4V9h6Z',
];
const colors = ['#b5473c', '#2f7a6b', '#3f5fa3'];
const keyHints = ['A ←', 'S ↓', 'D →'];
const codes = [
  ['KeyA', 'ArrowLeft', 'Digit1', 'Numpad1'],
  ['KeyS', 'ArrowDown', 'Digit2', 'Numpad2'],
  ['KeyD', 'ArrowRight', 'Digit3', 'Numpad3'],
];
const sides = ['left', 'middle', 'right'] as const;

const shuttleLanes = (): readonly RhythmLane[] =>
  sides.map((side, index) => ({
    label: t(`minigame.shuttlecock.${side}`),
    keyHint: keyHints[index]!,
    color: colors[index]!,
    codes: codes[index]!,
    mark: (
      <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
        <path d={arrows[index]} />
      </svg>
    ),
  }));

const LANE_X = [44, 120, 196] as const;
const FLIGHT_MS = 1000;
const RETURN_MS = 320;

function Shuttle({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g
      transform={`translate(${x} ${y}) scale(${scale})`}
      stroke="#6b4522"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <path d="M-3 2-12-18q6-1 8 4L-1-23q3 0 3 9l7-6q2 5-5 21Z" fill="#fffaf0" />
      <path d="M-1 0-1-15M-3 0l-6-13M2 0l5-13" stroke="#d96d65" fill="none" />
      <circle cy="5" r="6" fill="#e3a857" />
    </g>
  );
}

interface SceneProps {
  notes: readonly RhythmNote[];
  judged: readonly RhythmJudgement[];
  elapsedMs: number;
  press: RhythmPress | undefined;
  reduced: boolean;
}

/** Cầu bay tới từ tay bạn chơi, trúng thì bật ngược lại; mọi vị trí tính từ đồng hồ ván. */
function ShuttleScene({ notes, judged, elapsedMs, press, reduced }: SceneProps) {
  const swinging = press !== undefined && elapsedMs - press.atMs < PRESS_SHOWN_MS;
  const paddleX = LANE_X[press?.lane ?? 1] ?? LANE_X[1];
  const next = notes[judged.length];
  const last = notes[judged.length - 1];
  const returning =
    judged.at(-1) === 'hit' && last && press && elapsedMs - press.atMs < RETURN_MS
      ? (elapsedMs - press.atMs) / RETURN_MS
      : undefined;
  const target = returning === undefined ? next : last;
  const coming = next ? 1 - (next.atMs - elapsedMs) / FLIGHT_MS : -1;
  const raw = returning === undefined ? Math.min(1, coming) : 1 - returning;
  // Giảm chuyển động: chỉ hiện cầu ở đích sắp tới, không cho bay.
  const flight = reduced && raw >= 0 ? 1 : raw;
  const x = target ? 120 + ((LANE_X[target.lane] ?? 120) - 120) * flight : 120;
  const y = 40 + 34 * flight - Math.sin(Math.PI * Math.max(0, flight)) * 14;
  return (
    <svg viewBox="0 0 240 110" className="rhythm-scene" aria-hidden="true" focusable="false">
      <path d="M0 110V70l38-34 32 26 34-44 44 48 36-30 56 40v34Z" fill="#dbe5cb" />
      <g fill="#f2a9b8">
        <circle cx="18" cy="18" r="6" />
        <circle cx="34" cy="10" r="5" />
        <circle cx="222" cy="16" r="6" />
        <circle cx="206" cy="9" r="5" />
      </g>
      <g stroke="#6b4522" strokeWidth="2">
        <path d="M106 52q0-16 14-16t14 16Z" fill="#34477f" />
        <circle cx="120" cy="24" r="14" fill="#ffe0c2" />
        <path d="M105 22q2-15 15-15t15 15q-15-7-30 0Z" fill="#51443c" />
      </g>
      <g fill="#51443c">
        <circle cx="115" cy="26" r="1.8" />
        <circle cx="125" cy="26" r="1.8" />
      </g>
      {LANE_X.map((laneX, index) => (
        <ellipse
          key={laneX}
          cx={laneX}
          cy="100"
          rx="26"
          ry="6"
          fill={next?.lane === index && coming >= 0 ? '#ffe08a' : '#c5d3b3'}
          stroke={colors[index]}
          strokeWidth="2"
        />
      ))}
      <g
        transform={`translate(${paddleX} ${swinging ? 82 : 90}) rotate(${swinging ? -14 : 0})`}
        stroke="#6b4522"
        strokeWidth="2.5"
      >
        <rect x="-4" y="8" width="8" height="20" rx="3" fill="#a8703c" />
        <rect x="-15" y="-12" width="30" height="23" rx="9" fill="#d9a766" />
        <path d="M-8-4H8M-8 3H8" stroke="#b98247" strokeWidth="2" />
      </g>
      {target && flight >= 0 && <Shuttle x={x} y={y} scale={0.55 + 0.45 * flight} />}
    </svg>
  );
}

function currentStreak(judged: readonly RhythmJudgement[]) {
  return judged.length - 1 - judged.lastIndexOf('miss');
}

export function ShuttlecockMiniGame({ game, onClose }: Props) {
  const settled = useRef(false);
  const [press, setPress] = useState<RhythmPress>();
  const reduced = useReducedMotion();
  const { view, easy, setEasy, start, skip, update } = useEventMiniGame({
    game,
    config: SHUTTLECOCK_CONFIG,
    settled,
    createBoard: (easy) =>
      createRhythm({ notes: shuttlecockNotes(roundSeed(game), easy), ...shuttlecockTiming(easy) }),
    advanceBoard: advanceRhythm,
    scoreBoard: (board) => shuttlecockScore(board.judged),
    isComplete: rhythmDone,
    placeId: () => game.session.shuttlecockMiniGamePlaceId,
    settle: (outcome) => game.session.settleShuttlecockMiniGame(outcome),
    // Bỏ qua thì quay lại menu trong im lặng, không có gì để báo.
    closeMessage: (status) => (status === 'success' ? '' : t('minigame.shuttlecock.failed')),
    onClose,
  });
  const lanes = shuttleLanes();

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

  const frameProps = { title: t('minigame.shuttlecock.title'), icon: '🏸' };
  const instructions = t('minigame.shuttlecock.instructions').replace(
    '{good}',
    String(SHUTTLECOCK_CONFIG.goodScore),
  );

  if (view.phase === 'result')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={
          view.rewarded
            ? t('minigame.shuttlecock.source')
            : view.grade === 'good'
              ? t('minigame.rhythm.claimed')
              : t('minigame.shuttlecock.noReward').replace(
                  '{good}',
                  String(SHUTTLECOCK_CONFIG.goodScore),
                )
        }
        phase="result"
        grade={view.grade}
        reward={
          view.rewarded
            ? t('minigame.shuttlecock.reward').replace('{title}', t('minigame.shuttlecock.ace'))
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
            <ShuttleScene
              notes={board.notes}
              judged={board.judged}
              elapsedMs={elapsedMs}
              press={press}
              reduced={reduced}
            />
          }
          score={t('minigame.shuttlecock.streak')
            .replace('{current}', String(currentStreak(board.judged)))
            .replace('{best}', String(bestStreak(board.judged)))}
        />
      }
    />
  );
}
