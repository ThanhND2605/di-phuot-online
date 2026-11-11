import { fetchWeather } from '../lib/weather';
import { useEffect, useRef, useState } from 'react';
import { bikes, difficulties, items, packLimits, maintenanceVnd } from '@phuot/content';
import {
  addItem,
  removeItem,
  packTotals,
  rentalCondition,
  maintenanceCost,
  finalizePrep,
} from '@phuot/shared';
import type { DifficultyId, Inventory, PartId } from '@phuot/shared';
import { t } from '../i18n';
import type { MessageKey } from '../i18n';
import { useGameStore } from '../state/game-store';
import { money } from '../hud/StopMenu';
import { icons, PackTotals } from './Pack';
const steps = ['prep.step1', 'prep.step2', 'prep.step3', 'prep.step4'] as const;
const parts: PartId[] = ['tyre', 'brake', 'chain', 'oil'];
export function PrepScreen() {
  const s = useGameStore();
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [difficulty, setDifficulty] = useState<DifficultyId>('phuot');
  const [bikeId, setBikeId] = useState('wave');
  const [maintain, setMaintain] = useState<PartId[]>([]);
  const [inventory, setInventory] = useState<Inventory>({});
  const [realWeather, setRealWeather] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reason, setReason] = useState<MessageKey>();
  useEffect(() => {
    if (s?.preparing) heading.current?.focus({ preventScroll: true });
  }, [step, s?.preparing]);
  if (!s?.preparing) return null;
  const bike = bikes.find((b) => b.id === bikeId)!;
  const condition = rentalCondition(s.seed);
  const costs = {
    rental: bike.rentalVnd,
    maintenance: maintenanceCost(maintain, maintenanceVnd),
    goods: packTotals(inventory, items).priceVnd,
  };
  const remaining =
    difficulties[difficulty].startMoneyVnd - costs.rental - costs.maintenance - costs.goods;
  const start = async () => {
    const result = finalizePrep({
      difficulty: difficulties[difficulty],
      seed: s.seed,
      startWeekday: 6,
      bike,
      maintain,
      inventory,
      catalog: items,
      limits: packLimits,
      maintenancePrices: maintenanceVnd,
    });
    if (result.ok) {
      if (realWeather) {
        setLoading(true);
        const forecast = await fetchWeather();
        s.session.setForecast(forecast, forecast ? 'used' : 'fallback');
        setLoading(false);
      }
      s.session.startPrepared(result);
    } else setReason(`prep.${result.reason}`);
  };
  return (
    <div className="prep-backdrop">
      <section
        className="hud-panel prep-screen"
        role="dialog"
        aria-modal="true"
        aria-labelledby="prep-title"
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const controls = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled), input:not(:disabled)',
            ),
          );
          const first = controls[0];
          const last = controls.at(-1);
          if (
            event.shiftKey &&
            (document.activeElement === first || document.activeElement === heading.current)
          ) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
      >
        <header>
          <span className="prep-mascot" aria-hidden="true">
            🛵 ✿
          </span>
          <h2 id="prep-title">{t('prep.title')}</h2>
          <p>{t('prep.subtitle')}</p>
        </header>
        <nav className="prep-steps">
          {steps.map((key, i) => (
            <button
              key={key}
              className="poi-button"
              aria-current={step === i ? 'step' : undefined}
              disabled={i > step || loading}
              onClick={() => {
                setStep(i);
                setReason(undefined);
              }}
            >
              {i + 1} · {t(key)}
            </button>
          ))}
        </nav>
        <div className="prep-body" key={step}>
          <h3 ref={heading} tabIndex={-1}>
            {t(steps[step]!)}
          </h3>
          {step === 0 && (
            <div className="prep-grid">
              {Object.values(difficulties).map((d) => (
                <button
                  className="poi-button prep-card"
                  aria-pressed={difficulty === d.id}
                  key={d.id}
                  onClick={() => setDifficulty(d.id)}
                >
                  <span aria-hidden="true">
                    {d.id === 'relaxed' ? '🌼' : d.id === 'phuot' ? '🏕' : '⛰'}
                  </span>
                  <strong>{t(`prep.${d.id}`)}</strong>
                  <p>{t(`prep.${d.id}Desc`)}</p>
                  <b>{money(d.startMoneyVnd)}</b>
                </button>
              ))}
            </div>
          )}
          {step === 1 && (
            <>
              <div className="prep-grid">
                {bikes.map((b) => (
                  <button
                    className="poi-button prep-card"
                    key={b.id}
                    aria-pressed={bikeId === b.id}
                    onClick={() => setBikeId(b.id)}
                  >
                    <span aria-hidden="true">🛵</span>
                    <strong>{t(`prep.${b.id}`)}</strong>
                    <b>
                      {Math.round(b.params.maxSpeedMps * 3.6)} {t('ride.speedUnit')} ·{' '}
                      {money(b.rentalVnd)}
                    </b>
                    <p>{t(`prep.${b.id}Desc`)}</p>
                  </button>
                ))}
              </div>
              <div className="prep-maintenance">
                {parts.map((part) => (
                  <label key={part}>
                    <span>
                      {t(`prep.${part}`)} · {maintain.includes(part) ? 100 : condition[part]}%
                    </span>
                    <progress max="100" value={maintain.includes(part) ? 100 : condition[part]} />
                    <span>
                      <input
                        type="checkbox"
                        checked={maintain.includes(part)}
                        onChange={(e) =>
                          setMaintain(
                            e.target.checked
                              ? [...maintain, part]
                              : maintain.filter((p) => p !== part),
                          )
                        }
                      />{' '}
                      {t('prep.maintenance')} · {money(maintenanceVnd[part])}
                    </span>
                  </label>
                ))}
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <PackTotals inventory={inventory} />
              <div className="prep-items">
                {items.map((item) => (
                  <article className="prep-item" key={item.id} data-testid={`item-${item.id}`}>
                    <strong>
                      {icons[item.id]} {t(`prep.${item.id}`)}
                    </strong>
                    <p>
                      {money(item.priceVnd)} · {item.volumeL} {t('hud.liter')} · {item.weightKg}{' '}
                      {t('prep.kg')}
                    </p>
                    <div>
                      <button
                        className="poi-button"
                        aria-label={`${t('prep.remove')} ${t(`prep.${item.id}`)}`}
                        disabled={!inventory[item.id]}
                        onClick={() => {
                          setInventory(removeItem(inventory, item.id));
                          setReason(undefined);
                        }}
                      >
                        −
                      </button>
                      <output>{inventory[item.id] ?? 0}</output>
                      <button
                        className="poi-button"
                        aria-label={`${t('prep.add')} ${t(`prep.${item.id}`)}`}
                        onClick={() => {
                          const result = addItem(inventory, item.id, items, packLimits);
                          if (result.ok) {
                            setInventory(result.inventory);
                            setReason(undefined);
                          } else setReason(`prep.${result.reason}`);
                        }}
                      >
                        +
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <label className="weather-toggle">
                <input
                  type="checkbox"
                  checked={realWeather}
                  disabled={loading}
                  onChange={(event) => setRealWeather(event.target.checked)}
                />
                {t('weather.toggle')}
              </label>
              {loading && <p role="status">{t('weather.loading')}</p>}
              <div className="prep-receipt">
                {(Object.keys(costs) as (keyof typeof costs)[]).map((key) => (
                  <p key={key}>
                    <span>{t(`prep.${key}`)}</span>
                    <strong>{money(costs[key])}</strong>
                  </p>
                ))}
                <p className={remaining < 0 ? 'prep-error' : ''}>
                  <span>{t('prep.remaining')}</span>
                  <strong data-testid="prep-remaining">{money(remaining)}</strong>
                </p>
              </div>
              <PackTotals inventory={inventory} />
              <small>
                {t('prep.seed')}: {s.seed}
              </small>
              {remaining < 0 && (
                <p className="prep-error" role="alert">
                  {t('prep.insufficientFunds')}
                </p>
              )}
            </>
          )}
          {reason && (
            <p className="prep-error" role="status">
              {t(reason)}
            </p>
          )}
        </div>
        <footer>
          <button
            className="poi-button"
            disabled={step === 0 || loading}
            onClick={() => {
              setStep(step - 1);
              setReason(undefined);
            }}
          >
            {t('prep.back')}
          </button>
          <button
            className="poi-button prep-primary"
            disabled={loading || (step === 3 && remaining < 0)}
            onClick={() => {
              if (step === 3) void start();
              else {
                setStep(step + 1);
                setReason(undefined);
              }
            }}
          >
            {t(step === 3 ? 'prep.start' : 'prep.next')} →
          </button>
        </footer>
      </section>
    </div>
  );
}
