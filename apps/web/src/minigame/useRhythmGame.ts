import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type {
  DuoOffer,
  MiniGameConfig,
  RhythmJudgement,
  RhythmNote,
  RhythmTiming,
  RoundOutcome,
} from '@phuot/shared';
import { t } from '../i18n';
import { getDuoClient, useDuo, useDuoMembers } from '../net/duo-client';
import {
  activePartner,
  advanceRoundBoard,
  duoRound,
  duoStage,
  finalJudged,
  pressRoundBoard,
  roundComplete,
  soloRound,
  type RhythmRound,
} from './duo-round';
import { pressedLane, type RhythmLane, type RhythmPress } from './RhythmBoard';
import { roundSeed } from './seed';
import { useEventMiniGame, type StopGame } from './useEventMiniGame';

export type RhythmStopGame = StopGame & {
  round: number;
  /** Có khi trò được mở từ thẻ mời: ván này đã được nhận lời và đang chờ người mời bắt đầu. */
  duoRoundId?: string;
};

type SettleResult = ReturnType<Parameters<typeof useEventMiniGame>[0]['settle']>;

interface Options {
  game: RhythmStopGame;
  gameId: DuoOffer['gameId'];
  config: MiniGameConfig;
  lanes: readonly RhythmLane[];
  notes(seed: number, easy: boolean): readonly RhythmNote[];
  timing(easy: boolean): RhythmTiming;
  score(judged: readonly RhythmJudgement[]): number;
  placeId(): string | undefined;
  settle(outcome: RoundOutcome): SettleResult;
  failed: string;
  onClose(message?: string): void;
}

export const partnerName = (userId: string) =>
  getDuoClient()
    .members()
    .find((member) => member.userId === userId)?.nickname ?? t('minigame.duo.friend');

/** Trò nhịp chơi được một mình hoặc đôi: hai cách chỉ khác bảng nốt, chung luật chấm và thưởng. */
export function useRhythmGame({
  game,
  gameId,
  config,
  lanes,
  notes,
  timing,
  score,
  placeId,
  settle,
  failed,
  onClose,
}: Options) {
  const settled = useRef(false);
  const [press, setPress] = useState<RhythmPress>();
  const [lobby, setLobby] = useState<'host' | 'guest' | undefined>(
    game.duoRoundId ? 'guest' : undefined,
  );
  const [notice, setNotice] = useState<string>();
  const [companion, setCompanion] = useState<string>();
  const roundId = useRef(game.duoRoundId);
  const started = useRef(false);
  const duo = useDuo();
  const members = useDuoMembers();

  const phase = () => getDuoClient().getState()?.phase;

  function leave() {
    const id = roundId.current;
    roundId.current = undefined;
    if (id) getDuoClient().leaveRound(id);
  }

  // Báo ngay khi bảng đổi: kết quả cuối phải đi trước tin rời ván.
  function report(board: RhythmRound) {
    if (activePartner(board)) getDuoClient().judged(board.mine.judged);
    return board;
  }

  const { view, easy, setEasy, start, startWith, skip, update } = useEventMiniGame<RhythmRound>({
    game,
    config,
    settled,
    createBoard: (easy) => {
      const current = phase();
      if (current?.kind !== 'playing' || current.roundId !== roundId.current)
        return soloRound(notes(roundSeed(game), easy), timing(easy));
      const { seed, easy: agreed } = current.offer;
      const name = partnerName(current.partnerId);
      return duoRound(notes(seed, agreed), timing(agreed), current, name);
    },
    advanceBoard: (board, elapsedMs) => report(advanceRoundBoard(board, elapsedMs, phase())),
    scoreBoard: (board) => score(finalJudged(board)),
    isComplete: roundComplete,
    placeId,
    settle: (outcome) => {
      const result = settle(outcome);
      leave();
      return result;
    },
    // Bỏ qua thì quay lại menu trong im lặng, không có gì để báo.
    closeMessage: (status) => (status === 'success' ? '' : failed),
    onClose,
  });

  const follow = useRef<() => void>(() => {});
  useEffect(() => {
    follow.current = () => {
      if (!roundId.current || started.current) return;
      const current = phase();
      // Hai người mời nhau cùng lúc thì một máy chuyển sang ván của người kia khi đang chờ.
      if (current && current.kind !== 'idle' && current.offer.gameId === gameId)
        roundId.current = current.roundId;
      const stage = duoStage(roundId.current, current);
      if (stage === 'waiting') return;
      if (stage === 'playing' && current?.kind === 'playing') {
        started.current = true;
        setCompanion(partnerName(current.partnerId));
        setLobby(undefined);
        startWith(current.offer.easy, true);
        return;
      }
      roundId.current = undefined;
      if (lobby === 'guest') onClose(t('minigame.duo.gone'));
      else {
        setLobby(undefined);
        setNotice(t('minigame.duo.noAnswer'));
      }
    };
  });

  const leaving = useRef<number>(undefined);
  const leaveLater = useRef(() => {
    leaving.current = window.setTimeout(leave);
  });
  useEffect(() => {
    // StrictMode gỡ rồi gắn lại ngay; rời ván trễ một nhịp để lần gắn lại kịp giữ lời mời.
    const later = leaveLater.current;
    window.clearTimeout(leaving.current);
    const off = getDuoClient().subscribe(() => follow.current());
    follow.current();
    return () => {
      off();
      later();
    };
  }, []);

  function invite() {
    const place = placeId();
    if (place === undefined) {
      onClose(failed);
      return;
    }
    const id = getDuoClient().invite({ gameId, placeId: place, easy, seed: roundSeed(game) });
    if (!id) {
      setNotice(t('minigame.duo.noAnswer'));
      return;
    }
    roundId.current = id;
    setNotice(undefined);
    setLobby('host');
  }

  function cancel() {
    leave();
    if (lobby === 'guest') onClose();
    else setLobby(undefined);
  }

  function play(lane: number) {
    update((board, elapsedMs) => {
      setPress({ lane, atMs: elapsedMs });
      return report(pressRoundBoard(board, lane, elapsedMs));
    });
  }

  function onBoardKeyDown(event: KeyboardEvent<HTMLElement>) {
    const lane = pressedLane(event, lanes);
    if (lane !== undefined) play(lane);
  }

  const canInvite =
    duo?.phase.kind === 'idle' && members.some((member) => member.userId !== duo.me);

  return {
    view,
    press,
    play,
    onBoardKeyDown,
    skip,
    companion: companion && t('minigame.duo.together').replace('{name}', () => companion),
    intro: { easy, onEasyChange: setEasy, onStart: start, onSkip: skip, notice },
    onInvite: canInvite ? invite : undefined,
    waiting: lobby && {
      message:
        lobby === 'host' && duo?.phase.kind !== 'joining'
          ? t('minigame.duo.waiting')
          : t('minigame.duo.joining').replace('{name}', () => hostName(duo?.phase)),
      onCancel: cancel,
    },
  };
}

const hostName = (phase: NonNullable<ReturnType<typeof useDuo>>['phase'] | undefined) =>
  phase?.kind === 'joining' ? partnerName(phase.hostId) : t('minigame.duo.friend');
