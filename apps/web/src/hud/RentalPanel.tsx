import { useState } from 'react';
import { bikes, rentalPoints, haGiangRoute } from '@phuot/content';
import { atRentalPoint, isStopped } from '@phuot/shared';
import { getGroupRideSync, getTandemStore } from '../net/room-client';
import { TandemRuntime } from '../net/tandem-runtime';
import { useGameStore } from '../state/game-store';
import { t, type MessageKey } from '../i18n';
import { money } from './StopMenu';
import { Button } from '../ui/Button';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { Icon } from '../ui/icons';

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
        className="ui-card ui-on-indigo rental-panel"
        data-testid="tandem-rental-panel"
        aria-labelledby="rental-title"
      >
        <BrocadeStrip />
        <h2 id="rental-title">
          {t('rental.title').replace('{name}', stop?.name ?? rental.stopId)}
        </h2>
        <div className="rental-bikes">
          {bikes.map((bike, index) => (
            <article key={bike.id} className="ui-card ui-on-cream rental-bike">
              <div className="rental-bike-heading">
                <Icon name="motorbike" size={36} />
                <h3>{t(`prep.${bike.id}` as MessageKey)}</h3>
              </div>
              <p>
                {t('rental.speed').replace(
                  '{speed}',
                  String(Math.round(bike.params.maxSpeedMps * 3.6)),
                )}
              </p>
              <p>{t('rental.price').replace('{price}', money(bike.rentalVnd))}</p>
              <Button
                variant={index === 0 ? 'primary' : 'solid'}
                shape="compact"
                className="rental-rent"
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
              </Button>
            </article>
          ))}
        </div>
        <footer className="rental-footer">
          {error && <p role="alert">{t(error)}</p>}
          <Button variant="outline" className="rental-bus" onClick={() => setConfirm(true)}>
            <Icon name="bus" />
            {t('rental.bus')}
          </Button>
        </footer>
      </section>
      {confirm && (
        <div className="poi-backdrop rental-backdrop">
          <div
            className="ui-card ui-on-indigo poi-menu rental-confirm"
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
            <BrocadeStrip />
            <div className="rental-confirm-content">
              <div className="rental-confirm-art">
                <Icon name="bus" size={48} />
              </div>
              <h2 id="rental-confirm">{t('rental.bus')}</h2>
              <p>{t('rental.confirm')}</p>
              <div className="rental-confirm-actions">
                <Button autoFocus variant="outline" onClick={() => setConfirm(false)}>
                  {t('account.cancel')}
                </Button>
                <Button
                  variant="primary"
                  shape="compact"
                  onClick={() => {
                    const result = sim.busHomeHere();
                    setConfirm(false);
                    if (result !== 'success') setError('rental.unavailable');
                  }}
                >
                  {t('rental.bus')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
