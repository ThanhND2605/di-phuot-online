import {
  bestStreak,
  SHUTTLECOCK_CONFIG,
  shuttlecockNotes,
  shuttlecockScore,
  shuttlecockTiming,
  type RhythmJudgement,
  type RhythmNote,
} from '@phuot/shared';
import { t } from '../i18n';
import {
  activePartner,
  confirmedJudged,
  partnerQuit,
  upcomingIndex,
  verdictsOf,
} from './duo-round';
import { MiniGameDialog } from './MiniGameDialog';
import {
  PRESS_SHOWN_MS,
  RhythmBoard,
  useReducedMotion,
  type RhythmLane,
  type RhythmPress,
} from './RhythmBoard';
import { useRhythmGame, type RhythmStopGame } from './useRhythmGame';

interface Props {
  game: RhythmStopGame;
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
  /** Quả sắp tới của bất kỳ ai. */
  next: RhythmNote | undefined;
  /** Quả tới là của mình; quả của bạn chơi thì không sáng ô để khỏi bấm nhầm. */
  yours: boolean;
  /** Quả mình vừa đỡ được, để cầu bật ngược lại theo cú vung. */
  returned: RhythmNote | undefined;
  elapsedMs: number;
  press: RhythmPress | undefined;
  reduced: boolean;
}

/** Cầu bay tới từ tay bạn chơi, trúng thì bật ngược lại; mọi vị trí tính từ đồng hồ ván. */
function ShuttleScene({ next, yours, returned, elapsedMs, press, reduced }: SceneProps) {
  const swinging = press !== undefined && elapsedMs - press.atMs < PRESS_SHOWN_MS;
  const paddleX = LANE_X[press?.lane ?? 1] ?? LANE_X[1];
  const returning =
    returned && press && elapsedMs - press.atMs < RETURN_MS
      ? (elapsedMs - press.atMs) / RETURN_MS
      : undefined;
  const target = returning === undefined ? next : returned;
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
          fill={yours && next?.lane === index && coming >= 0 ? '#ffe08a' : '#c5d3b3'}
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
  const reduced = useReducedMotion();
  const lanes = shuttleLanes();
  const rhythm = useRhythmGame({
    game,
    gameId: 'shuttlecock',
    config: SHUTTLECOCK_CONFIG,
    lanes,
    notes: shuttlecockNotes,
    timing: shuttlecockTiming,
    score: shuttlecockScore,
    placeId: () => game.session.shuttlecockMiniGamePlaceId,
    settle: (outcome) => game.session.settleShuttlecockMiniGame(outcome),
    failed: t('minigame.shuttlecock.failed'),
    onClose,
  });
  const { view, press } = rhythm;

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
        companion={rhythm.companion}
        reward={
          view.rewarded
            ? t('minigame.shuttlecock.reward').replace('{title}', t('minigame.shuttlecock.ace'))
            : undefined
        }
        onContinue={() => onClose()}
      />
    );
  if (rhythm.waiting)
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={instructions}
        phase="waiting"
        {...rhythm.waiting}
      />
    );
  if (view.phase === 'intro')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={instructions}
        phase="intro"
        {...rhythm.intro}
        onInvite={rhythm.onInvite}
      />
    );

  const { board, elapsedMs } = view;
  const { mine, partner } = board;
  const friend = activePartner(board);
  const next = upcomingIndex(board, elapsedMs);
  const confirmed = confirmedJudged(board);

  return (
    <MiniGameDialog
      {...frameProps}
      instructions={
        friend ? t('minigame.duo.hint').replaceAll('{name}', () => friend.name) : instructions
      }
      phase="playing"
      notice={
        partner && partnerQuit(board)
          ? t('minigame.duo.left').replace('{name}', () => partner.name)
          : undefined
      }
      limitMs={view.limitMs}
      remainingMs={view.limitMs - elapsedMs}
      onSkip={rhythm.skip}
      onBoardKeyDown={rhythm.onBoardKeyDown}
      board={
        <RhythmBoard
          notes={board.notes}
          verdicts={verdictsOf(board)}
          windowMs={mine.windowMs}
          elapsedMs={elapsedMs}
          lanes={lanes}
          press={press}
          onPress={rhythm.play}
          partner={friend && { name: friend.name, owns: (index) => index % 2 !== friend.role }}
          scene={
            <ShuttleScene
              next={board.notes[next]}
              yours={!friend || next % 2 === friend.role}
              returned={
                mine.judged.at(-1) === 'hit' ? mine.notes[mine.judged.length - 1] : undefined
              }
              elapsedMs={elapsedMs}
              press={press}
              reduced={reduced}
            />
          }
          score={t('minigame.shuttlecock.streak')
            .replace('{current}', String(currentStreak(confirmed)))
            .replace('{best}', String(bestStreak(confirmed)))}
        />
      }
    />
  );
}
