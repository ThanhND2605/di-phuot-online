import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  advanceRhythm,
  countHits,
  createRhythm,
  KHEN_CONFIG,
  khenNotes,
  khenScore,
  khenTiming,
  pressRhythm,
  rhythmDone,
  type RhythmJudgement,
} from '@phuot/shared';
import { setKhenSolo } from '../audio/world-audio';
import { t } from '../i18n';
import { MiniGameDialog } from './MiniGameDialog';
import {
  PRESS_SHOWN_MS,
  pressedLane,
  RhythmBoard,
  type RhythmLane,
  type RhythmPress,
} from './RhythmBoard';
import { roundSeed } from './seed';
import { useEventMiniGame, type StopGame } from './useEventMiniGame';

interface Props {
  game: StopGame & { round: number };
  onClose(message?: string): void;
}

const shapes = [
  <circle key="circle" cx="12" cy="12" r="9" />,
  <path key="triangle" d="M12 2 22 21H2Z" />,
  <rect key="square" x="3" y="3" width="18" height="18" rx="2" />,
  <path key="diamond" d="m12 1 11 11-11 11L1 12Z" />,
];
const colors = ['#b5473c', '#2f7a6b', '#3f5fa3', '#93601a'];
const keyHints = ['D ←', 'F ↓', 'J ↑', 'K →'];
const codes = [
  ['KeyD', 'ArrowLeft', 'Digit1', 'Numpad1'],
  ['KeyF', 'ArrowDown', 'Digit2', 'Numpad2'],
  ['KeyJ', 'ArrowUp', 'Digit3', 'Numpad3'],
  ['KeyK', 'ArrowRight', 'Digit4', 'Numpad4'],
];

// Khèn nền nghe nhỏ trong ván, trúng nốt thì rõ lên khoảng một nhịp rồi lắng xuống.
const SOLO_BED = 0.25;
const SOLO_HIT = 0.9;
const SOLO_BEAT_MS = 500;

const khenLanes = (): readonly RhythmLane[] =>
  shapes.map((shape, index) => ({
    label: t('minigame.khen.pipe').replace('{n}', String(index + 1)),
    keyHint: keyHints[index]!,
    color: colors[index]!,
    codes: codes[index]!,
    mark: (
      <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
        {shape}
      </svg>
    ),
  }));

function KhenScene({ blowing, verdict }: { blowing?: number; verdict?: RhythmJudgement }) {
  return (
    <svg viewBox="0 0 240 100" className="rhythm-scene" aria-hidden="true" focusable="false">
      <path d="M0 100 45 42l34 34 40-52 44 50 32-28 45 54Z" fill="#dbe5cb" />
      {colors.map((color, index) => {
        const x = 98 + index * 17;
        const lit = blowing === index;
        return (
          <g key={color}>
            <path
              d={`M${x} 88V${42 - index * 5}q0-14 14-18`}
              fill="none"
              stroke="#7a5a35"
              strokeWidth="11"
              strokeLinecap="round"
            />
            <path
              d={`M${x} 88V${42 - index * 5}q0-14 14-18`}
              fill="none"
              stroke={lit ? '#ffe08a' : '#d9b679'}
              strokeWidth="7"
              strokeLinecap="round"
            />
            <path d={`M${x - 4} 50h8`} stroke={color} strokeWidth="4" />
          </g>
        );
      })}
      <path d="M92 70 24 84" stroke="#7a5a35" strokeWidth="8" strokeLinecap="round" />
      <path
        d="M82 72q4-16 30-15h36q24 1 26 14t-26 14h-36q-26 1-30-13Z"
        fill="#a8703c"
        stroke="#6b4522"
        strokeWidth="3"
      />
      <path d="M110 58v26M150 58v26" stroke="#e8c98f" strokeWidth="4" />
      <g fill="#4a2f16">
        <circle cx="123" cy="70" r="2.6" />
        <circle cx="137" cy="70" r="2.6" />
      </g>
      <path
        d={verdict === 'miss' ? 'M126 79q4-4 8 0' : 'M126 76q4 5 8 0'}
        fill="none"
        stroke="#4a2f16"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {blowing !== undefined && verdict === 'hit' && (
        <g fill={colors[blowing]} fontSize="24" fontWeight="900">
          <text x={176 + blowing * 4} y="34">
            ♪
          </text>
          <text x={200 + blowing * 4} y="54">
            ♫
          </text>
        </g>
      )}
    </svg>
  );
}

export function KhenMiniGame({ game, onClose }: Props) {
  const settled = useRef(false);
  const [press, setPress] = useState<RhythmPress>();
  const [keepsake, setKeepsake] = useState(false);
  const { view, easy, setEasy, start, skip, update } = useEventMiniGame({
    game,
    config: KHEN_CONFIG,
    settled,
    createBoard: (easy) =>
      createRhythm({ notes: khenNotes(roundSeed(game), easy), ...khenTiming(easy) }),
    advanceBoard: advanceRhythm,
    scoreBoard: (board) => khenScore(board.judged),
    isComplete: rhythmDone,
    placeId: () => game.session.khenMiniGamePlaceId,
    settle: (outcome) => {
      const result = game.session.settleKhenMiniGame(outcome);
      setKeepsake(result.keepsake);
      return result;
    },
    // Bỏ qua thì quay lại menu trong im lặng, không có gì để báo.
    closeMessage: (status) => (status === 'success' ? '' : t('minigame.khen.failed')),
    onClose,
  });
  const lanes = khenLanes();
  const playing = view.phase === 'playing';
  const verdictCount = view.phase === 'playing' ? view.board.judged.length : 0;
  const lastVerdict = view.phase === 'playing' ? view.board.judged.at(-1) : undefined;

  // Ra khỏi ván hoặc unmount thì trả khèn về trạng thái nền.
  useEffect(() => {
    if (!playing) return;
    setKhenSolo(SOLO_BED);
    return () => setKhenSolo(null);
  }, [playing]);

  useEffect(() => {
    if (!playing || verdictCount === 0) return;
    if (lastVerdict !== 'hit') {
      setKhenSolo(0);
      return;
    }
    setKhenSolo(SOLO_HIT);
    const timer = setTimeout(() => setKhenSolo(SOLO_BED), SOLO_BEAT_MS);
    return () => clearTimeout(timer);
  }, [playing, verdictCount, lastVerdict]);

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

  const frameProps = { title: t('minigame.khen.title'), icon: '🎶' };
  const instructions = t('minigame.khen.instructions').replace(
    '{good}',
    String(KHEN_CONFIG.goodScore),
  );

  if (view.phase === 'result')
    return (
      <MiniGameDialog
        {...frameProps}
        instructions={
          view.rewarded
            ? t(keepsake ? 'minigame.khen.source' : 'minigame.khen.done')
            : view.grade === 'good'
              ? t('minigame.rhythm.claimed')
              : t('minigame.khen.noReward').replace('{good}', String(KHEN_CONFIG.goodScore))
        }
        phase="result"
        grade={view.grade}
        reward={
          view.rewarded
            ? keepsake
              ? `${t('minigame.khen.reward')}, ${t('minigame.khen.keepsake')}`
              : t('minigame.khen.reward')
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
  const blowing = press && elapsedMs - press.atMs < PRESS_SHOWN_MS * 2 ? press.lane : undefined;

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
          scene={<KhenScene blowing={blowing} verdict={board.judged.at(-1)} />}
          score={t('minigame.rhythm.score')
            .replace('{hits}', String(countHits(board.judged)))
            .replace('{total}', String(board.notes.length))}
        />
      }
    />
  );
}
