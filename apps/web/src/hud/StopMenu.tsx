import { StopQuests } from './StopQuests';
import { QuestNotice } from './QuestNotice';
import { useCallback, useEffect, useRef, useState } from 'react';
import { hasQuestCargo, nextStop, SIM_CONSTANTS, VISIT_MAX_KMH } from '@phuot/shared';
import { t } from '../i18n';
import type { MessageKey } from '../i18n';
import { getLocale, useLocale } from '../i18n/locale-store';
import { placeName } from '../i18n/place-name';
import { useGameStore } from '../state/game-store';
import type { GameSnapshot } from '../state/game-store';
import { Icon } from '../ui/icons';
import { Button } from '../ui/Button';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import type { IconName } from '../ui/icon-shapes';
import { WeaveMiniGame } from '../minigame/WeaveMiniGame';
import { ThrowConMiniGame } from '../minigame/ThrowConMiniGame';
import { PackingMiniGame } from '../minigame/PackingMiniGame';
import { KhenMiniGame } from '../minigame/KhenMiniGame';
import { PoundCakeMiniGame } from '../minigame/PoundCakeMiniGame';
import { ShuttlecockMiniGame } from '../minigame/ShuttlecockMiniGame';
import { BoatMiniGame } from '../minigame/BoatMiniGame';
import { DuoInvites } from '../minigame/DuoLobby';
import type { RhythmStopGame } from '../minigame/useRhythmGame';
import { getDuoClient } from '../net/duo-client';

export const money = (value: number) =>
  `${new Intl.NumberFormat(getLocale()).format(value)} ${t('poi.currency')}`;
const mealKeys: Record<string, MessageKey> = {
  'com-pho': 'poi.com-pho',
  'thang-co': 'poi.thang-co',
  'chao-au-tau': 'poi.chao-au-tau',
  tra: 'poi.tra',
};
const results: Record<string, MessageKey> = {
  questCargo: 'questUi.questCargo',
  success: 'poi.success',
  insufficientFunds: 'poi.insufficientFunds',
  tankFull: 'poi.tankFull',
  notFaulted: 'poi.notFaulted',
  notAllowed: 'poi.notAllowed',
  bikeFaulted: 'poi.bikeFaulted',
  exhausted: 'poi.exhausted',
  insufficientFuel: 'poi.insufficientFuel',
  interrupted: 'poi.interrupted',
  unavailable: 'poi.unavailable',
  backward: 'poi.unavailable',
};
// Games opened by a plain button; packing starts from its quest card instead.
const buttonGames = {
  weave: { Game: WeaveMiniGame, icon: 'thread', label: 'minigame.weave.play' },
  'throw-con': { Game: ThrowConMiniGame, icon: 'con-ball', label: 'minigame.throwCon.play' },
  khen: { Game: KhenMiniGame, icon: 'khen', label: 'minigame.khen.play' },
  'pound-cake': { Game: PoundCakeMiniGame, icon: 'mortar', label: 'minigame.poundCake.play' },
  shuttlecock: {
    Game: ShuttlecockMiniGame,
    icon: 'shuttlecock',
    label: 'minigame.shuttlecock.play',
  },
  boat: { Game: BoatMiniGame, icon: 'boat', label: 'minigame.boat.play' },
} as const;
type ButtonGameKind = keyof typeof buttonGames;
type StopGameKind = ButtonGameKind | 'packing';
// One object per round: the mini game's HUD overlay follows its identity.
type OpenGame = RhythmStopGame & ({ kind: ButtonGameKind } | { kind: 'packing'; questId: string });

const placeIcons = { fuel: 'fuel', food: 'food', lodging: 'bed', repair: 'wrench' } as const;
const eventIcons: Record<string, IconName> = {
  'corn-seller': 'corn',
  'tea-invite': 'tea',
  'photo-kids': 'camera',
  'cho-tet': 'flower',
  'banh-tam-giac-mach': 'fire',
};

/**
 * What the E key presses. A stop or a shop only opens for a slow bike, so at speed the key belongs
 * to the place beside the road, whose button shows long before the bike is there.
 */
function keyTarget({ speedKmh, nearbyPoi, nearbyStop, nearbyEvent }: GameSnapshot) {
  return (speedKmh < VISIT_MAX_KMH ? (nearbyPoi ?? nearbyStop) : undefined) ?? nearbyEvent;
}

export function StopMenu() {
  // Menus must also update while the simulation is paused and emits no snapshots.
  const locale = useLocale();
  const snapshot = useGameStore();
  const [toast, setToast] = useState<{ text: string }>();
  const dialog = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const focusMenu = useCallback(() => dialog.current?.focus(), []);
  const menu = snapshot?.menu;
  const [game, setGame] = useState<OpenGame>();
  const playing = game && game.session === snapshot?.session && game.menu === menu;
  const gameButtons = useRef<Partial<Record<StopGameKind, HTMLButtonElement | null>>>({});
  const returning = useRef<StopGameKind>(undefined);
  // The clock stands still in a menu, so only a round counter makes each game a fresh puzzle.
  const rounds = useRef(0);
  useEffect(() => {
    if (!menu) return;
    // Click/E capture the opener before the prompt is unmounted by the open menu.
    opener.current ??=
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.current?.focus();
    return () => {
      const previous = opener.current;
      const restored = previous?.isConnected
        ? previous
        : Array.from(document.querySelectorAll<HTMLButtonElement>('.poi-prompts button')).find(
            (button) =>
              previous?.dataset.stopOpener &&
              button.dataset.stopOpener === previous.dataset.stopOpener,
          );
      restored?.focus();
      opener.current = null;
    };
  }, [menu]);
  // A round belongs to one session and one stop menu; drop it before it can come back.
  if (game && !playing) setGame(undefined);
  // The menu is rebuilt after a round, so the button that opened the game is a new node.
  useEffect(() => {
    if (game || !returning.current) return;
    const kind = returning.current;
    returning.current = undefined;
    (gameButtons.current[kind] ?? dialog.current)?.focus();
  }, [game]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(undefined), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const s = useGameStore.getState();
      // The mini game owns the keyboard even if focus slipped out of its dialog.
      if (!s || event.repeat || s.session.miniGameOpen) return;
      if (event.code === 'Escape' && s.menu) {
        event.preventDefault();
        s.session.dismissQuestNotice();
        s.session.closeMenu();
      }
      if (
        event.code === 'KeyE' &&
        !s.menu &&
        !(
          event.target instanceof HTMLElement &&
          /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)
        )
      ) {
        const target = keyTarget(s);
        if (target) {
          event.preventDefault();
          if ('spot' in target) s.session.visitEvent();
          else {
            opener.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            s.session.openMenu(target);
          }
        }
      }
      if (event.code === 'Tab' && s.menu && dialog.current) {
        const buttons = Array.from(
          dialog.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
        );
        const first = buttons[0];
        const last = buttons.at(-1);
        if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === dialog.current)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  if (!snapshot) return null;
  const { session, nearbyPoi, nearbyStop, nearbyEvent, speedKmh, sim } = snapshot;
  const { economy, menuPrices } = session;
  const ownsBike = session.tandemRole !== 'passenger' && session.tandemRole !== 'walker';
  const keyPlace = keyTarget(snapshot);
  const closeGame = (kind: StopGameKind, message?: string) => {
    returning.current = kind;
    setGame(undefined);
    if (message) setToast({ text: message });
  };
  const act = (action: () => string, success: MessageKey = 'poi.success') => {
    const result = action();
    setToast({ text: t(result === 'success' ? success : (results[result] ?? 'poi.unavailable')) });
  };
  const gameButton = (kind: ButtonGameKind, placeId: string | undefined, cost = '') =>
    menu &&
    placeId !== undefined && (
      <Button
        variant="outline"
        key={kind}
        type="button"
        className="stop-action"
        ref={(node) => {
          gameButtons.current[kind] = node;
        }}
        // Enter still held from "continue" must not reopen the game.
        onKeyDown={(event) => {
          if (event.repeat && event.key === 'Enter') event.preventDefault();
        }}
        onClick={() => {
          setToast(undefined);
          setGame({ session, menu, kind, round: ++rounds.current });
        }}
      >
        <Icon name={buttonGames[kind].icon} size={28} />
        <span className="stop-action-copy">{t(buttonGames[kind].label)}</span>
        {cost && <span className="stop-action-price">{cost}</span>}
      </Button>
    );
  const Game = playing && game.kind !== 'packing' ? buttonGames[game.kind].Game : undefined;
  const next = menu && !('osmId' in menu) ? nextStop(session.route.stops, menu.distM) : undefined;
  const travelBlockedReason: MessageKey | undefined = !session.difficulty.fastTravel
    ? 'poi.notAllowed'
    : sim.faults.length > 0
      ? 'poi.bikeFaulted'
      : sim.stamina <= 0
        ? 'poi.exhausted'
        : hasQuestCargo(session.questLog, session.content.quests)
          ? 'questUi.questCargo'
          : undefined;
  return (
    <>
      {!menu && (
        <div
          className="poi-prompts"
          onClickCapture={(event) => {
            const button =
              event.target instanceof Element
                ? event.target.closest<HTMLButtonElement>('[data-stop-opener]')
                : null;
            if (button) opener.current = button;
          }}
        >
          {speedKmh < VISIT_MAX_KMH &&
            [nearbyPoi, nearbyStop].map(
              (place) =>
                place &&
                (ownsBike ||
                  !('osmId' in place) ||
                  (place.kind !== 'fuel' && place.kind !== 'repair')) && (
                  <button
                    type="button"
                    className="poi-prompt"
                    key={place.id}
                    // One yellow button on the screen: the place the E key opens.
                    data-main={place === keyPlace}
                    aria-keyshortcuts={place === keyPlace ? 'E' : undefined}
                    data-stop-opener={`${'osmId' in place ? 'poi' : 'stop'}:${place.id}`}
                    onClick={() => session.openMenu(place)}
                  >
                    {session.questMark(place) ? (
                      <Icon
                        className="poi-prompt-mark"
                        name={session.questMark(place) === 'target' ? 'star' : 'quest-new'}
                      />
                    ) : (
                      <Icon name={'osmId' in place ? placeIcons[place.kind] : 'pin'} size={28} />
                    )}
                    <span className="poi-prompt-text">
                      {t('poi.prompt')} {placeName(place, locale)}
                    </span>
                    {/* Có hai nơi cùng lúc thì chỉ nơi phím E thật sự mở mới mang dấu phím. */}
                    {place === keyPlace && <kbd aria-hidden="true">E</kbd>}
                  </button>
                ),
            )}
          {nearbyEvent && (
            <button
              type="button"
              className="poi-prompt"
              data-main={nearbyEvent === keyPlace}
              aria-pressed={snapshot.visitingEvent}
              aria-keyshortcuts={nearbyEvent === keyPlace ? 'E' : undefined}
              // Pressed while riding: taking the focus would turn the next Space into a second press.
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => session.visitEvent()}
            >
              <Icon name={eventIcons[nearbyEvent.spot.eventId] ?? 'pin'} size={28} />
              <span className="poi-prompt-text">
                {t('poi.prompt')} {t(`event.${nearbyEvent.spot.eventId}.place` as MessageKey)}
              </span>
              {nearbyEvent === keyPlace && <kbd aria-hidden="true">E</kbd>}
            </button>
          )}
          {ownsBike && sim.fuelL === 0 && (
            <button
              type="button"
              className="poi-prompt"
              data-main={!keyPlace}
              onClick={() => act(() => session.callRescue(), 'poi.refueled')}
            >
              <Icon name="fuel" size={28} />
              <span className="poi-prompt-text">
                {t('poi.rescue')} ({money(economy.rescueFuelVnd)})
              </span>
            </button>
          )}
        </div>
      )}
      {playing && game.kind === 'packing' && (
        <PackingMiniGame
          game={game}
          questId={game.questId}
          onClose={(message) => closeGame(game.kind, message)}
        />
      )}
      {playing && Game && <Game game={game} onClose={(message) => closeGame(game.kind, message)} />}
      {menu && !playing && (
        <div className="poi-backdrop stop-backdrop">
          <div
            className="ui-card ui-on-indigo poi-menu stop-menu"
            role="dialog"
            aria-modal="true"
            aria-labelledby="poi-title"
            tabIndex={-1}
            ref={dialog}
          >
            <BrocadeStrip />
            <header className="stop-heading">
              <div className="stop-heading-copy">
                <h2 id="poi-title">{placeName(menu, locale)}</h2>
                <p className="stop-wallet">
                  {t('poi.wallet')}: {money(sim.moneyVnd)}
                </p>
              </div>
              <Button
                variant="outline"
                className="stop-close"
                aria-keyshortcuts="Escape"
                onClick={() => {
                  session.dismissQuestNotice();
                  session.closeMenu();
                }}
              >
                <Icon name="close" size={18} />
                {t('poi.close')}
                <kbd aria-hidden="true">Esc</kbd>
              </Button>
            </header>
            <div className="stop-scroll">
              <QuestNotice inMenu focusMenu={focusMenu} />
              <StopQuests
                focusMenu={focusMenu}
                onPack={(questId) => {
                  setToast(undefined);
                  setGame({ session, menu, kind: 'packing', questId, round: ++rounds.current });
                }}
              />
              <div className="stop-actions">
                {'osmId' in menu ? (
                  <>
                    {ownsBike && menu.kind === 'fuel' && (
                      <>
                        <Button
                          variant="primary"
                          shape="compact"
                          className="stop-action stop-place-primary"
                          aria-describedby="stop-fuel-rate"
                          onClick={() =>
                            act(() => session.refuel(SIM_CONSTANTS.tankL), 'poi.refueled')
                          }
                        >
                          <Icon name="fuel" size={28} />
                          <span className="stop-action-copy">{t('poi.fill')}</span>
                          <span
                            className="stop-action-price"
                            id="stop-fuel-rate"
                            aria-hidden="true"
                          >
                            {money(economy.fuelPricePerL)} / {t('hud.liter')}
                          </span>
                        </Button>
                        <Button
                          variant="outline"
                          className="stop-action"
                          aria-describedby="stop-liter-price"
                          onClick={() => act(() => session.refuel(1), 'poi.refueled')}
                        >
                          <Icon name="fuel" size={28} />
                          <span className="stop-action-copy">{t('poi.oneLiter')}</span>
                          <span
                            className="stop-action-price"
                            id="stop-liter-price"
                            aria-hidden="true"
                          >
                            {money(economy.fuelPricePerL)}
                          </span>
                        </Button>
                      </>
                    )}
                    {menu.kind === 'food' &&
                      menuPrices?.meals.map((meal, index) => (
                        <Button
                          variant={index === 0 ? 'primary' : 'outline'}
                          shape="compact"
                          className={`stop-action${index === 0 ? ' stop-place-primary' : ''}`}
                          key={meal.id}
                          onClick={() => act(() => session.buyMeal(meal.id), 'poi.ate')}
                        >
                          <Icon name={meal.id === 'tra' ? 'tea' : 'food'} size={28} />
                          <span className="stop-action-copy">
                            {t(mealKeys[meal.id] ?? 'poi.food')}
                            {meal.specialty && <small>{t('poi.specialty')}</small>}
                          </span>
                          <small className="stop-action-price">{money(meal.priceVnd)}</small>
                        </Button>
                      ))}
                    {menu.kind === 'lodging' && menuPrices && (
                      <Button
                        variant="primary"
                        shape="compact"
                        className="stop-action stop-place-primary"
                        onClick={() => act(() => session.stayOvernight(), 'poi.slept')}
                      >
                        <Icon name="bed" size={28} />
                        <span className="stop-action-copy">{t('poi.sleep')} ·</span>
                        <span className="stop-action-price">
                          {money(menuPrices.lodgingPerNightVnd)}
                        </span>
                      </Button>
                    )}
                    {ownsBike &&
                      menu.kind === 'repair' &&
                      (sim.faults.length ? (
                        sim.faults.map((fault, index) => (
                          <Button
                            variant={index === 0 ? 'primary' : 'outline'}
                            shape="compact"
                            className={`stop-action${index === 0 ? ' stop-place-primary' : ''}`}
                            key={fault}
                            onClick={() => act(() => session.repair(fault), 'poi.repaired')}
                          >
                            <Icon name="wrench" size={28} />
                            <span className="stop-action-copy">{t(`poi.${fault}`)} ·</span>
                            <span className="stop-action-price">
                              {money(economy.repairPriceVnd[fault])}
                            </span>
                          </Button>
                        ))
                      ) : (
                        <p className="stop-info">
                          <Icon name="check" />
                          {t('poi.notFaulted')}
                        </p>
                      ))}
                  </>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      shape="compact"
                      className="stop-action stop-place-primary"
                      onClick={() => act(() => session.rest(), 'poi.rested')}
                    >
                      <Icon name="tea" size={28} />
                      <span className="stop-action-copy">
                        {t('poi.rest')}
                        <span className="sr-only"> · </span>
                        <small>
                          {economy.scenicRestMinutes} {t('poi.minutes')}
                        </small>
                      </span>
                    </Button>
                    {menu.id === 'ma-pi-leng' && (
                      <Button
                        variant="outline"
                        className="stop-action"
                        disabled={sim.moneyVnd < economy.nhoQueBoatVnd}
                        onClick={() => act(() => session.boat())}
                      >
                        <Icon name="boat" size={28} />
                        <span className="stop-action-copy">
                          {t('poi.boat')} (
                          <span className="stop-boat-details">
                            {money(economy.nhoQueBoatVnd)}, {t('poi.boatDuration')})
                          </span>
                          {sim.moneyVnd < economy.nhoQueBoatVnd && (
                            <small>{t('poi.insufficientFunds')}</small>
                          )}
                        </span>
                      </Button>
                    )}
                  </>
                )}
              </div>
              <div className="stop-games">
                <DuoInvites
                  session={session}
                  focusMenu={focusMenu}
                  onJoin={({ roundId, offer }) => {
                    if (!getDuoClient().accept(roundId)) {
                      setToast({ text: t('minigame.duo.gone') });
                      return;
                    }
                    setToast(undefined);
                    setGame({
                      session,
                      menu,
                      kind: offer.gameId,
                      round: ++rounds.current,
                      duoRoundId: roundId,
                    });
                  }}
                />
                {'osmId' in menu ? (
                  menu.kind === 'lodging' && gameButton('khen', session.khenMiniGamePlaceId)
                ) : (
                  <>
                    {gameButton('weave', session.weaveMiniGamePlaceId)}
                    {gameButton('throw-con', session.throwConMiniGamePlaceId)}
                    {gameButton('khen', session.khenMiniGamePlaceId)}
                    {gameButton('pound-cake', session.poundCakeMiniGamePlaceId)}
                    {gameButton('shuttlecock', session.shuttlecockMiniGamePlaceId)}
                    {session.canPlayBoatMiniGame &&
                      gameButton(
                        'boat',
                        session.boatMiniGamePlaceId,
                        ` (${money(economy.nhoQueBoatVnd)}, ${t('poi.boatDuration')})`,
                      )}
                  </>
                )}
              </div>
              {!('osmId' in menu) && ownsBike && next && (
                <div className="stop-travel">
                  <Button
                    variant="outline"
                    className="stop-action"
                    disabled={travelBlockedReason !== undefined}
                    onClick={() => act(() => session.fastTravel())}
                  >
                    <Icon name="arrow-right" size={28} />
                    <span className="stop-action-copy">
                      {t('poi.travel')} {placeName(next, locale)}
                    </span>
                  </Button>
                  {travelBlockedReason && <p className="stop-blocked">{t(travelBlockedReason)}</p>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className="hud-toast poi-toast" role="status">
          {toast.text}
        </div>
      )}
    </>
  );
}
