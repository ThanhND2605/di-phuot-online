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
import { Button } from '../ui/Button';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { Icon } from '../ui/icons';
import type { IconName } from '../ui/icon-shapes';

const eventIcons: Record<string, IconName> = {
  'flat-tyre': 'tyre',
  'broken-chain': 'wrench',
  'brake-fade': 'brake',
  overheat: 'overheat',
  'rain-start': 'rain',
  'fog-ma-pi-leng': 'fog',
  'corn-seller': 'corn',
  'tea-invite': 'tea',
  'photo-kids': 'camera',
  'lost-way': 'map',
  [HERD_EVENT_ID]: 'goat',
  'cho-tet': 'flower',
  'trau-qua-duong': 'warning',
  'sat-lo-nho': 'warning',
  'mua-gat': 'food',
  'banh-tam-giac-mach': 'fire',
  'suong-muoi': 'fog',
};
const choiceIcons: Record<string, IconName> = {
  patch: 'patch',
  fix: 'wrench',
  adjust: 'wrench',
  mechanic: 'wrench',
  rescue: 'motorbike',
  walk: 'arrow-right',
  pass: 'arrow-right',
  continue: 'arrow-right',
  'di-tiep': 'arrow-right',
  'dat-xe': 'arrow-right',
  ride: 'motorbike',
  cool: 'hourglass',
  rest: 'tea',
  raincoat: 'raincoat',
  shelter: 'tea',
  lights: 'sun',
  jacket: 'jacket',
  photo: 'camera',
  wave: 'wave',
  map: 'map',
  ask: 'chat',
  cho: 'hourglass',
  'cho-nang': 'sun',
  'giup-don': 'group',
  'uong-nuoc': 'water',
  'chup-anh': 'camera',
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
  const choices = s && event ? availableChoices(event, s.sim, s.inventory) : [];
  const firstEnabled = choices.find((choice) => !choice.locked)?.id;
  const fault = event?.trigger.kind === 'fault';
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
        <div className="poi-backdrop event-backdrop">
          <div
            ref={dialog}
            className="ui-card ui-on-indigo poi-menu event-card"
            data-fault={fault}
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
            <BrocadeStrip />
            <div className="event-content">
              <div className="event-art" aria-hidden="true">
                <Icon name={eventIcons[event.id] ?? 'pin'} size={52} />
                {fault && <Icon name="warning" className="event-warning" size={24} />}
              </div>
              <h2 id="event-title">{t(`event.${event.id}.title` as MessageKey)}</h2>
              <p id="event-body">{t(`event.${event.id}.body` as MessageKey)}</p>
              <div className="event-actions">
                {choices.map((choice) => {
                  const cost = choice.effects.find(
                    (effect) => effect.type === 'money' && effect.delta < 0,
                  );
                  return (
                    <Button
                      variant={choice.id === firstEnabled ? 'primary' : 'outline'}
                      shape="compact"
                      className="event-action"
                      key={choice.id}
                      disabled={Boolean(choice.locked)}
                      onClick={() => {
                        const result = s.session.choose(choice.id);
                        setToast(
                          result === 'success'
                            ? `${t(`event.${event.id}.${choice.id}` as MessageKey)} · ${t('poi.success')}`
                            : t(
                                result === 'missingItem'
                                  ? 'event.missingItem'
                                  : 'poi.insufficientFunds',
                              ),
                        );
                      }}
                    >
                      <Icon
                        name={choiceIcons[choice.id] ?? eventIcons[event.id] ?? 'pin'}
                        size={28}
                      />
                      <span className="event-action-copy">
                        {t(`event.${event.id}.${choice.id}` as MessageKey)}
                        {choice.locked && (
                          <small>
                            {choice.locked.reason === 'missingItem'
                              ? `${t('event.missingItem')} ${t(`prep.${choice.locked.item}`)}`
                              : t('poi.insufficientFunds')}
                          </small>
                        )}
                      </span>
                      {cost?.type === 'money' && (
                        <span className="event-action-price" aria-hidden="true">
                          {money(-cost.delta)}
                        </span>
                      )}
                    </Button>
                  );
                })}
                {event.id === 'corn-seller' && s.session.canPlayCornMiniGame && (
                  <Button
                    type="button"
                    variant="outline"
                    className="event-action event-game"
                    onClick={() => {
                      settled.current = false;
                      setToast(undefined);
                      setGame({ kind: 'corn', session: s.session, event, price: cornPrice });
                    }}
                  >
                    <Icon name="corn" size={28} />
                    <span className="event-action-copy">
                      {t('minigame.corn.play')}
                      <span className="sr-only"> · </span>
                    </span>
                    <span className="event-action-price">{cornPrice}</span>
                  </Button>
                )}
                {event.id === 'flat-tyre' && s.session.canPlayPatchMiniGame && (
                  <Button
                    type="button"
                    variant="outline"
                    className="event-action event-game"
                    onClick={() => {
                      settled.current = false;
                      setToast(undefined);
                      setGame({ kind: 'patch', session: s.session, event });
                    }}
                  >
                    <Icon name="tyre" size={28} />
                    <span className="event-action-copy">{t('minigame.patch.play')}</span>
                  </Button>
                )}
                {s.session.herdMiniGamePlaceId !== undefined && (
                  <Button
                    type="button"
                    variant="outline"
                    className="event-action event-game"
                    onClick={() => {
                      settled.current = false;
                      setToast(undefined);
                      setGame({ kind: 'herd', session: s.session, event });
                    }}
                  >
                    <Icon name="goat" size={28} />
                    <span className="event-action-copy">{t('minigame.herd.play')}</span>
                  </Button>
                )}
              </div>
            </div>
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
