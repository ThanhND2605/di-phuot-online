import { useEffect, useRef, useState } from 'react';
import { HERD_EVENT_ID } from '@phuot/content';
import { availableChoices } from '@phuot/shared';
import { t } from '../i18n';
import type { MessageKey } from '../i18n';
import { useGameStore } from '../state/game-store';
import { CornMiniGame, type CornGame } from '../minigame/CornMiniGame';
import { HerdMiniGame } from '../minigame/HerdMiniGame';
import { PatchMiniGame } from '../minigame/PatchMiniGame';
import type { EventGame } from '../minigame/useEventMiniGame';
import { money } from './StopMenu';

const emoji: Record<string, string> = {
  'flat-tyre': '🛞',
  'broken-chain': '🔧',
  'brake-fade': '🛑',
  overheat: '♨️',
  'rain-start': '🌧',
  'fog-ma-pi-leng': '🌫',
  'corn-seller': '🌽',
  'tea-invite': '🍵',
  'photo-kids': '📸',
  'lost-way': '🗺',
  [HERD_EVENT_ID]: '🐐',
};
export function EventCard() {
  const s = useGameStore();
  const event = s?.event;
  const dialog = useRef<HTMLDivElement>(null);
  const [toast, setToast] = useState<string>();
  const [game, setGame] = useState<
    ({ kind: 'corn' } & CornGame) | ({ kind: 'patch' | 'herd' } & EventGame)
  >();
  const settled = useRef(false);
  // A round belongs to one session and, until settled, to one event.
  useEffect(() => {
    if (game && (s?.session !== game.session || (!settled.current && s.event !== game.event)))
      setGame(undefined);
  }, [s, game]);
  const cornCost = event?.choices
    .find((choice) => choice.id === 'buy')
    ?.effects.find((effect) => effect.type === 'money');
  const cornPrice = money(cornCost?.type === 'money' ? Math.abs(cornCost.delta) : 0);
  useEffect(() => {
    if (!event || game) return;
    const opener = document.activeElement;
    dialog.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [event, game]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(undefined), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <>
      {game?.kind === 'patch' && (
        <PatchMiniGame
          game={game}
          settled={settled}
          onClose={(message) => {
            setGame(undefined);
            setToast(message);
          }}
        />
      )}
      {game?.kind === 'herd' && (
        <HerdMiniGame
          game={game}
          settled={settled}
          onClose={(message) => {
            setGame(undefined);
            setToast(message);
          }}
        />
      )}
      {game?.kind === 'corn' && (
        <CornMiniGame
          game={game}
          settled={settled}
          onClose={(message) => {
            setGame(undefined);
            setToast(message);
          }}
        />
      )}
      {s && event && !game && (
        <div className="poi-backdrop">
          <div
            ref={dialog}
            className="hud-panel poi-menu event-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="event-title"
            aria-describedby="event-body"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
              }
              if (e.key !== 'Tab') return;
              e.preventDefault();
              const buttons = Array.from(
                e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
              );
              const index = buttons.findIndex((button) => button === document.activeElement);
              buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
            }}
          >
            <span className="event-emoji" aria-hidden="true">
              {emoji[event.id]}
            </span>
            <h2 id="event-title">{t(`event.${event.id}.title` as MessageKey)}</h2>
            <p id="event-body">{t(`event.${event.id}.body` as MessageKey)}</p>
            {availableChoices(event, s.sim, s.inventory).map((choice) => (
              <button
                className="poi-button"
                key={choice.id}
                disabled={Boolean(choice.locked)}
                onClick={() => {
                  const result = s.session.choose(choice.id);
                  setToast(
                    result === 'success'
                      ? `${t(`event.${event.id}.${choice.id}` as MessageKey)} · ${t('poi.success')}`
                      : t(result === 'missingItem' ? 'event.missingItem' : 'poi.insufficientFunds'),
                  );
                }}
              >
                {t(`event.${event.id}.${choice.id}` as MessageKey)}
                {choice.locked && (
                  <small>
                    {choice.locked.reason === 'missingItem'
                      ? `${t('event.missingItem')} ${t(`prep.${choice.locked.item}`)}`
                      : t('poi.insufficientFunds')}
                  </small>
                )}
              </button>
            ))}
            {event.id === 'corn-seller' && s.session.canPlayCornMiniGame && (
              <button
                type="button"
                className="poi-button"
                onClick={() => {
                  settled.current = false;
                  setToast(undefined);
                  setGame({ kind: 'corn', session: s.session, event, price: cornPrice });
                }}
              >
                🌽 {t('minigame.corn.play')} · {cornPrice}
              </button>
            )}
            {event.id === 'flat-tyre' && s.session.canPlayPatchMiniGame && (
              <button
                type="button"
                className="poi-button"
                onClick={() => {
                  settled.current = false;
                  setToast(undefined);
                  setGame({ kind: 'patch', session: s.session, event });
                }}
              >
                🛞 {t('minigame.patch.play')}
              </button>
            )}
            {s.session.herdMiniGamePlaceId !== undefined && (
              <button
                type="button"
                className="poi-button"
                onClick={() => {
                  settled.current = false;
                  setToast(undefined);
                  setGame({ kind: 'herd', session: s.session, event });
                }}
              >
                🐐 {t('minigame.herd.play')}
              </button>
            )}
          </div>
        </div>
      )}
      {toast && (
        <div className="hud-toast poi-toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
