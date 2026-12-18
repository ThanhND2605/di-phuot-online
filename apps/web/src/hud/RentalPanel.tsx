import { useState } from 'react';
import { bikes, rentalPoints, haGiangRoute } from '@phuot/content';
import { atRentalPoint, isStopped } from '@phuot/shared';
import { getGroupRideSync, getTandemStore } from '../net/room-client';
import { TandemRuntime } from '../net/tandem-runtime';
import { useGameStore } from '../state/game-store';
import { t, type MessageKey } from '../i18n';
import { money } from './StopMenu';

export function RentalPanel() {
  const snapshot = useGameStore();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<MessageKey>();
  const store = getTandemStore();
  const sync = getGroupRideSync();
  const pair = store?.getState().session;
  if (!snapshot || !store || !sync || !pair) return null;
  const sim = snapshot.session;
  const state = pair.state;
  const rental = atRentalPoint(sim.rideState, rentalPoints);
  if (
    state.kind !== 'stranded' ||
    (state.status !== 'walking' && state.status !== 'support-ride') ||
    !rental ||
    (state.status === 'support-ride' && !isStopped(sim.rideState.speedMps)) ||
    sim.paused ||
    sim.finished
  )
    return null;
  const stop = haGiangRoute.stops.find((entry) => entry.id === rental.stopId);
  const runtime = () => new TandemRuntime({ me: pair.me, store, sync, sim, now: Date.now });
  return (
    <>
      <section
        className="hud-panel"
        data-testid="tandem-rental-panel"
        aria-labelledby="rental-title"
        style={{
          position: 'absolute',
          left: 20,
          top: 160,
          width: 330,
          maxWidth: 'calc(100vw - 40px)',
          maxHeight: 'calc(100dvh - 300px)',
          overflowY: 'auto',
          padding: 16,
          pointerEvents: 'auto',
        }}
      >
        <h2 id="rental-title">
          {t('rental.title').replace('{name}', stop?.name ?? rental.stopId)}
        </h2>
        {bikes.map((bike) => (
          <article key={bike.id} style={{ borderTop: '1px solid #d6cbb5', padding: '10px 0' }}>
            <strong>{t(`prep.${bike.id}` as MessageKey)}</strong>
            <p>
              {t('rental.speed').replace(
                '{speed}',
                String(Math.round(bike.params.maxSpeedMps * 3.6)),
              )}
            </p>
            <p>{t('rental.price').replace('{price}', money(bike.rentalVnd))}</p>
            <button
              className="poi-button"
              onClick={() => {
                const result = runtime().rentHere(bike.id);
                setError(
                  result === 'success'
                    ? undefined
                    : result === 'insufficientFunds'
                      ? 'poi.insufficientFunds'
                      : 'rental.unavailable',
                );
              }}
            >
              {t('rental.rent')}
            </button>
          </article>
        ))}
        {error && <p role="alert">{t(error)}</p>}
        <button className="poi-button" onClick={() => setConfirm(true)}>
          {t('rental.bus')}
        </button>
      </section>
      {confirm && (
        <div className="poi-backdrop">
          <div
            className="hud-panel poi-menu"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rental-confirm"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setConfirm(false);
              if (event.key === 'Tab') {
                const buttons = Array.from(
                  event.currentTarget.querySelectorAll<HTMLButtonElement>('button'),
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
            <h2 id="rental-confirm">{t('rental.bus')}</h2>
            <p>{t('rental.confirm')}</p>
            <button autoFocus className="poi-button" onClick={() => setConfirm(false)}>
              {t('account.cancel')}
            </button>
            <button
              className="poi-button"
              onClick={() => {
                const result = sim.busHomeHere();
                setConfirm(false);
                if (result !== 'success') setError('rental.unavailable');
              }}
            >
              {t('rental.bus')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
