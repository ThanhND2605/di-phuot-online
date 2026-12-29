import { DuoWaiting } from './DuoLobby';
import { Icon } from '../ui/icons';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { MiniGameGrade } from '@phuot/shared';
import { t } from '../i18n';
import './minigame.css';

interface CommonProps {
  /** Text props arrive translated, so the frame never needs to know which game it hosts. */
  title: string;
  instructions: string;
  icon?: string;
}

export type MiniGameDialogProps = CommonProps &
  (
    | {
        phase: 'intro';
        easy: boolean;
        onEasyChange(easy: boolean): void;
        onStart(): void;
        onSkip(): void;
        /** Chỉ có khi rủ được người khác trong phòng chơi cùng. */
        onInvite?(): void;
        notice?: string;
      }
    | {
        phase: 'waiting';
        message: string;
        onCancel(): void;
      }
    | {
        phase: 'playing';
        remainingMs: number;
        limitMs: number;
        board: ReactNode;
        notice?: string;
        onBoardKeyDown?(event: KeyboardEvent<HTMLElement>): void;
        onSkip(): void;
      }
    | {
        phase: 'result';
        grade: MiniGameGrade;
        /** Set only when the reward was actually granted. */
        reward?: string;
        companion?: string;
        /** Phần thưởng nhìn thấy được, như tấm ảnh vừa chụp. */
        extra?: ReactNode;
        onContinue(): void;
      }
  );

const focusable =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])';
const activatable = 'button, a[href], input[type="checkbox"]';
const STRAY_PRESS_MS = 600;
const textEntry = 'input:not([type="checkbox"]), textarea, select, [contenteditable="true"]';

export function MiniGameDialog(props: MiniGameDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const { phase } = props;

  // Must stay above the phase effect: the opener has to be read before focus moves inside.
  useEffect(() => {
    const opener = document.activeElement;
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  // Each phase unmounts the focused control; without this, keys would fall through to the ride.
  const shownAt = useRef(0);
  useEffect(() => {
    (phase === 'playing' ? board : primary).current?.focus();
    shownAt.current = performance.now();
  }, [phase]);

  // A game board may remove its own focused target mid-round.
  useEffect(() => {
    if (document.activeElement === document.body) dialog.current?.focus();
  });

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // The dialog owns the keyboard: ride, horn and HUD shortcuts must not hear these.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (event.repeat) return;
      if (props.phase === 'result') props.onContinue();
      else if (props.phase === 'waiting') props.onCancel();
      else props.onSkip();
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(focusable));
      const index = controls.indexOf(document.activeElement as HTMLElement);
      const step = event.shiftKey ? -1 : 1;
      const next = index < 0 && event.shiftKey ? controls.length - 1 : index + step;
      controls[(next + controls.length) % controls.length]?.focus();
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest(textEntry)) return;
    // Enter and Space belong to the focused control; other keys stay game input after a tap.
    if ((event.key === 'Enter' || event.key === ' ') && target.closest(activatable)) {
      // A key still held from the round must not press the button that just appeared.
      // Space is a game key: a press meant for the last beat must not close the result unread.
      const stray =
        props.phase === 'result' &&
        event.key === ' ' &&
        performance.now() - shownAt.current < STRAY_PRESS_MS;
      if (event.repeat || stray) event.preventDefault();
      return;
    }
    if (props.phase === 'playing') props.onBoardKeyDown?.(event);
  }

  return (
    <div
      className="poi-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) event.preventDefault();
      }}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        className={`hud-panel minigame-dialog${phase === 'waiting' ? ' duo-lobby ui-on-indigo' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-help`}
        onKeyDown={onKeyDown}
      >
        {phase === 'waiting' && (
          <div className="duo-edge">
            <BrocadeStrip />
          </div>
        )}
        <header className="minigame-header">
          {props.icon && (
            <span className="minigame-icon" aria-hidden="true">
              {phase === 'waiting' ? <Icon name="group" size={32} /> : props.icon}
            </span>
          )}
          <h2 id={`${id}-title`}>{props.title}</h2>
          {props.phase !== 'result' && props.phase !== 'waiting' && (
            <button type="button" className="poi-button" onClick={props.onSkip}>
              {t('minigame.skip')}
            </button>
          )}
        </header>
        {props.phase === 'playing' && props.notice ? (
          // Thế chỗ hướng dẫn thay vì chèn thêm, để nút bấm không xê dịch giữa ván.
          <p id={`${id}-help`} role="status" className="minigame-notice">
            {props.notice}
          </p>
        ) : (
          <p id={`${id}-help`} className="minigame-help">
            {props.instructions}
          </p>
        )}

        {props.phase === 'intro' && (
          <>
            <label className="minigame-easy">
              <input
                type="checkbox"
                checked={props.easy}
                onChange={(event) => props.onEasyChange(event.target.checked)}
              />
              <span>
                <strong>{t('minigame.easy')}</strong>
                <small>{t('minigame.easyHint')}</small>
              </span>
            </label>
            {props.notice && (
              <p role="status" className="minigame-notice">
                {props.notice}
              </p>
            )}
            <div className="minigame-actions">
              <button
                ref={primary}
                type="button"
                className="poi-button minigame-primary"
                onClick={props.onStart}
              >
                {t('minigame.start')}
              </button>
              {props.onInvite && (
                <button type="button" className="poi-button" onClick={props.onInvite}>
                  <span aria-hidden="true">👥 </span>
                  {t('minigame.duo.invite')}
                </button>
              )}
            </div>
          </>
        )}

        {props.phase === 'waiting' && (
          <>
            <DuoWaiting message={props.message} />
            <button ref={primary} type="button" className="poi-button" onClick={props.onCancel}>
              {t('minigame.duo.cancel')}
            </button>
          </>
        )}

        {props.phase === 'playing' && (
          <>
            <div className="minigame-timer">
              <span>
                {t('minigame.timeLeft').replace(
                  '{seconds}',
                  String(Math.ceil(Math.max(0, props.remainingMs) / 1000)),
                )}
              </span>
              <progress
                aria-hidden="true"
                max={props.limitMs}
                value={Math.max(0, props.remainingMs)}
              />
            </div>
            <div
              ref={board}
              tabIndex={0}
              className="minigame-board"
              role="group"
              aria-labelledby={`${id}-title`}
              aria-describedby={`${id}-help`}
            >
              {props.board}
            </div>
          </>
        )}

        {props.phase === 'result' && (
          <>
            <div id={`${id}-result`} className="minigame-result" role="status">
              <strong>{t(`minigame.grade.${props.grade}`)}</strong>
              {props.companion && <p>{props.companion}</p>}
              {props.reward && (
                <p>
                  {t('minigame.reward')} {props.reward}
                </p>
              )}
            </div>
            {props.extra}
            <button
              ref={primary}
              type="button"
              className="poi-button minigame-primary"
              aria-describedby={`${id}-result`}
              onClick={props.onContinue}
            >
              {t('minigame.continue')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
