import { memo, useEffect, useState, useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  canBoard,
  canDismount,
  canSwap,
  TANDEM_CONSTANTS,
  TANDEM_DIRECTIONS,
  TANDEM_EMOTES,
} from '@phuot/shared';
import { getGroupRideSync, getRoomStore, getTandemStore } from '../net/room-client';
import { TandemRuntime } from '../net/tandem-runtime';
import { useGameStore } from '../state/game-store';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { RentalPanel } from './RentalPanel';
import { animateTandemSwap } from '../ride/RiderModel';
import { money } from './StopMenu';

const arrows: Record<string, string> = { left: '←', straight: '↑', right: '→' };
const faces: Record<string, string> = { wave: '👋', cheer: '🙌', heart: '💛', laugh: '😄' };

export const TandemHud = memo(function TandemHud() {
  useLocale();
  const store = getTandemStore();
  const room = getRoomStore();
  const data = useSyncExternalStore(
    (notify) => store?.subscribe(notify) ?? (() => {}),
    () => store?.getState(),
  );
  const members = useSyncExternalStore(
    (notify) => room?.subscribe(notify) ?? (() => {}),
    () => room?.getState().members,
  );
  const snapshot = useGameStore(
    useShallow((value) =>
      value
        ? {
            session: value.session,
            busy: value.session.paused,
            speedMps: value.speedKmh / 3.6,
            tired: value.sim.stamina < TANDEM_CONSTANTS.swapHintStamina,
            supportReady: value.session.supportReady,
            supportFastForward: value.session.supportFastForward,
          }
        : null,
    ),
  );
  const [now, setNow] = useState(Date.now);
  const [confirm, setConfirm] = useState(false);
  const [swapUntil, setSwapUntil] = useState(0);
  const [declined, setDeclined] = useState(0);
  const [support, setSupport] = useState<ReturnType<TandemRuntime['callSupport']>>();
  useEffect(() => {
    const offSwap = store?.subscribe((next, previous) => {
      const before = previous.session;
      const after = next.session.state;
      if (
        before.state.kind === 'paired' &&
        after.kind === 'paired' &&
        before.state.partnerId === after.partnerId &&
        before.state.role !== after.role &&
        before.state.partnerConnected &&
        after.partnerConnected
      ) {
        animateTandemSwap();
        setSwapUntil(Date.now() + 3000);
      }
    });
    const off = store?.getState().onEffect((effect) => {
      if (effect.type === 'declined') setDeclined(Date.now());
    });
    return () => {
      off?.();
      offSwap?.();
    };
  }, [store]);
  const transient =
    now < swapUntil ||
    now - declined < 3500 ||
    (data?.directionHint !== null &&
      data?.directionHint !== undefined &&
      now - data.directionHint.atMs < 3000) ||
    Boolean(data?.emotes.some((emote) => now - emote.atMs < 3000));
  const seekingPassenger = data?.session.state.kind === 'solo';
  useEffect(() => {
    if (!transient && !seekingPassenger) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [transient, seekingPassenger]);
  if (!data || !snapshot || !store) return null;
  const { session: pair, dispatch, directionHint, emotes } = data;
  const state = pair.state;
  const sim = snapshot.session;
  const name = (id: string) =>
    members?.find((member) => member.userId === id)?.nickname ?? t('tandem.companion');
  const paired = state.kind === 'paired';
  const passenger = paired && state.role === 'passenger';
  const ctx = { speedMps: snapshot.speedMps, busy: snapshot.busy };
  const swap = paired && canSwap({ ...ctx, partnerConnected: state.partnerConnected });
  const dismount = canDismount(ctx);
  const pending = Boolean(pair.incoming || pair.outgoing);
  const sync = getGroupRideSync();
  const offers =
    state.kind === 'solo' && !ctx.busy && !pending
      ? (members ?? []).flatMap((member) => {
          if (member.userId === pair.me) return [];
          const motion = sync?.motionOf(member.userId);
          if (!motion || motion.activity !== 'walking') return [];
          const ride = sim.rideState;
          let distanceM: number;
          if (motion.x !== undefined && motion.y !== undefined) {
            // NetRideState retains the live steering pose, but its base type omits x/y.
            if (
              !('x' in ride) ||
              typeof ride.x !== 'number' ||
              !('y' in ride) ||
              typeof ride.y !== 'number'
            )
              return [];
            distanceM = Math.hypot(motion.x - ride.x, motion.y - ride.y);
          } else {
            if (motion.segmentId !== ride.segmentId) return [];
            distanceM = Math.abs(motion.distM - ride.distM);
          }
          return Number.isFinite(distanceM) &&
            canBoard({
              driverSpeedMps: ctx.speedMps,
              distanceM,
              driverHasPassenger: false,
              walkerRentedBike: false,
              walkerOnSupportRide: false,
            })
            ? [{ ...member, distanceM }]
            : [];
        })
      : [];
  const hint =
    paired &&
    state.role === 'driver' &&
    directionHint?.from === state.partnerId &&
    now - directionHint.atMs < 3000
      ? directionHint
      : null;
  const bubbles = paired
    ? emotes.filter((emote) => emote.from === state.partnerId && now - emote.atMs < 3000).slice(-1)
    : [];
  if (!paired && state.kind !== 'stranded' && !pending && !offers.length && now - declined >= 3500)
    return null;
  const button = (label: string, run: () => void, disabled = false) => (
    <button className="poi-button" aria-label={label} disabled={disabled} onClick={run}>
      {label}
    </button>
  );
  return (
    <>
      {state.kind === 'stranded' && <RentalPanel />}
      {now < swapUntil && (
        <div
          className="hud-panel"
          role="status"
          data-testid="tandem-swap-animation"
          style={{
            position: 'absolute',
            bottom: 124,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: 12,
          }}
        >
          {t('tandem.swap')}
        </div>
      )}
      <style>{`
        .hud:has(.tandem-panel) .group-photo-entry:not(.group-photo-in-mode) {
          top: auto;
          bottom: var(--above-prompts);
        }
        .tandem-panel {
          position: absolute;
          top: 260px;
          right: 20px;
          padding: 14px;
          width: 270px;
          max-width: calc(100vw - 40px);
          max-height: calc(100dvh - 420px);
          overflow-y: auto;
          pointer-events: auto;
          display: grid;
          gap: 8px;
        }
        @media (max-height: 700px) {
          .tandem-panel { top: 240px; max-height: calc(100dvh - 390px); }
        }
      `}</style>
      <div
        style={{
          position: 'absolute',
          top: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          textAlign: 'center',
        }}
        role="status"
      >
        {hint && (
          <div
            className="hud-panel"
            data-testid="tandem-arrow"
            aria-label={t(`tandem.dir.${hint.dir as (typeof TANDEM_DIRECTIONS)[number]}`)}
            style={{ fontSize: 64, padding: '0 24px' }}
          >
            {arrows[hint.dir]}
          </div>
        )}
        {bubbles.map((emote) => (
          <div
            className="hud-panel"
            data-testid="tandem-emote"
            key={emote.atMs}
            style={{ fontSize: 32 }}
          >
            {faces[emote.emote]}
          </div>
        ))}
      </div>
      <section className="hud-panel tandem-panel" data-testid="tandem-hud">
        {passenger && (
          <>
            <small>{t('tandem.passenger').replace('{name}', name(state.partnerId))}</small>
            <strong>{t('tandem.directions')}</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              {TANDEM_DIRECTIONS.map((dir) => (
                <button
                  key={dir}
                  className="poi-button"
                  aria-label={t(`tandem.dir.${dir}`)}
                  onClick={() => dispatch({ type: 'direction', dir })}
                >
                  {arrows[dir]}
                </button>
              ))}
            </div>
            <strong>{t('tandem.emotes')}</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              {TANDEM_EMOTES.map((emote) => (
                <button
                  key={emote}
                  className="poi-button"
                  aria-label={t(`tandem.emote.${emote}`)}
                  onClick={() => dispatch({ type: 'emote', emote })}
                >
                  {faces[emote]}
                </button>
              ))}
            </div>
          </>
        )}
        {/* Passenger stamina is not networked; their 40% drain suggests they are fresher. */}
        {paired && !passenger && snapshot.tired && <small>{t('tandem.tired')}</small>}
        {paired && (
          <>
            {button(t('tandem.swap'), () => dispatch({ type: 'request-swap' }), !swap || pending)}
            {button(t('tandem.dismount'), () => setConfirm(true), !dismount)}
            {(!swap || !dismount) && (
              <small>
                {t(
                  !state.partnerConnected
                    ? 'tandem.disconnected'
                    : ctx.busy
                      ? 'tandem.busy'
                      : 'tandem.stopFirst',
                )}
              </small>
            )}
          </>
        )}
        {pair.incoming && (
          <article data-testid="tandem-request">
            <p>
              {t(`tandem.request.${pair.incoming.type}`).replace(
                '{name}',
                name(pair.incoming.peerId),
              )}
            </p>
            {button(
              t('tandem.accept'),
              () => dispatch({ type: 'reply', accept: true }),
              pair.incoming.type === 'swap' && !swap,
            )}
            {button(t('tandem.decline'), () => dispatch({ type: 'reply', accept: false }))}
          </article>
        )}
        {pair.outgoing && (
          <small role="status">
            {t('tandem.pending').replace('{name}', name(pair.outgoing.peerId))}
          </small>
        )}
        {now - declined < 3500 && <small role="status">{t('tandem.declined')}</small>}
        {state.kind === 'stranded' && (
          <>
            <strong>{t(`tandem.status.${state.status}`)}</strong>
            {state.status === 'walking' &&
              button(
                t('tandem.support'),
                () => {
                  if (sync)
                    setSupport(
                      new TandemRuntime({
                        me: pair.me,
                        store,
                        sync,
                        sim,
                        now: Date.now,
                      }).callSupport(),
                    );
                },
                ctx.busy || !sync,
              )}
            {state.status === 'waiting-support' &&
              button(
                t('tandem.skipWait'),
                () => sim.skipSupportWait(),
                ctx.busy || sim.supportReady,
              )}
            {state.status === 'support-ride' && (
              <button
                className="poi-button"
                aria-label={t('tandem.fastForward')}
                aria-pressed={sim.supportFastForward}
                disabled={ctx.busy}
                onClick={() => sim.setSupportFastForward(!sim.supportFastForward)}
              >
                {t('tandem.fastForward')}
              </button>
            )}
            {support && (
              <small role="status">
                {support.status === 'success'
                  ? t('tandem.fare')
                      .replace('{fare}', money(support.fareVnd))
                      .replace('{minutes}', String(support.waitMin))
                  : t(
                      support.status === 'insufficientFunds'
                        ? 'poi.insufficientFunds'
                        : 'tandem.supportFailed',
                    )}
              </small>
            )}
          </>
        )}
        {offers.map((offer) => (
          <div key={offer.userId}>
            {button(t('tandem.pickup').replace('{name}', offer.nickname), () =>
              dispatch({
                type: 'offer-board',
                to: offer.userId,
                distanceM: offer.distanceM,
                peerBusy: false,
              }),
            )}
          </div>
        ))}
      </section>
      {confirm && paired && (
        <div className="poi-backdrop">
          <div
            className="hud-panel poi-menu"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tandem-confirm"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setConfirm(false);
              if (event.key === 'Tab') {
                const buttons = Array.from(
                  event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
                );
                event.preventDefault();
                buttons[
                  (buttons.indexOf(document.activeElement as HTMLButtonElement) +
                    (event.shiftKey ? -1 : 1) +
                    buttons.length) %
                    buttons.length
                ]?.focus();
              }
            }}
          >
            <h2 id="tandem-confirm">{t('tandem.dismount')}</h2>
            <p>{t('tandem.confirm')}</p>
            <button
              autoFocus
              className="poi-button"
              aria-label={t('account.cancel')}
              onClick={() => setConfirm(false)}
            >
              {t('account.cancel')}
            </button>
            {button(
              t('tandem.confirmDismount'),
              () => {
                dispatch({ type: 'dismount' });
                setConfirm(false);
              },
              !dismount,
            )}
          </div>
        </div>
      )}
    </>
  );
});
