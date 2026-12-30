import { useEffect, useRef, useState } from 'react';
import { isNight, timeOfDay, weekday } from '@phuot/shared';
import { t, type MessageKey } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { SpeedRing } from '../ride/SpeedRing';
import { useGameStore } from '../state/game-store';
import { Icon } from '../ui/icons';
import type { IconName } from '../ui/icon-shapes';
import type { WorldStats } from '../world/FpsMeter';
import { useGaugesAlways } from './hud-prefs';
import { gaugePills, percentLeft, resourceBarModel, resourceGaugeLevel } from './hud-status';
import type { HudResource } from './hud-status';
import { money } from './StopMenu';

const GAUGES: Record<HudResource, { icon: IconName; label: MessageKey }> = {
  fuelL: { icon: 'fuel', label: 'hud.fuel' },
  stamina: { icon: 'bolt', label: 'hud.stamina' },
  satiety: { icon: 'food', label: 'hud.satiety' },
  hydration: { icon: 'water', label: 'hud.hydration' },
};
const DAYS: readonly MessageKey[] = [
  'hud.sun',
  'hud.mon',
  'hud.tue',
  'hud.wed',
  'hud.thu',
  'hud.fri',
  'hud.sat',
];

function Clock() {
  const locale = useLocale();
  const weather = useGameStore((s) => s?.weather);
  const clock = useGameStore((s) => (s ? Math.floor(s.sim.clockMin) : undefined));
  const startWeekday = useGameStore((s) => s?.sim.startWeekday ?? 0);
  if (clock === undefined) return null;
  const { hour, minute } = timeOfDay(clock);
  const night = isNight(clock);
  const kind = weather?.raining
    ? weather.fog
      ? 'rain-fog'
      : 'rain'
    : weather?.fog
      ? 'fog'
      : 'clear';
  const sky = t(`weather.${kind}`, locale);
  const icon = weather?.raining ? 'rain' : weather?.fog ? 'fog' : night ? 'moon' : 'sun';
  return (
    <section className="hud-clock" aria-label={t('hud.time')}>
      {/* On a phone this picture is all that tells the weather, so it carries the words as well. */}
      <Icon
        name={icon}
        size={22}
        className="hud-sky"
        label={`${t(night ? 'hud.night' : 'hud.day')}, ${sky}`}
      />
      <strong data-testid="hud-clock">
        {String(hour).padStart(2, '0')}:{String(minute).padStart(2, '0')}
      </strong>
      <small data-testid="hud-weather">
        {t(DAYS[weekday({ clockMin: clock, startWeekday })]!)}, {sky.toLocaleLowerCase(locale)}
      </small>
    </section>
  );
}

function Wallet() {
  const value = useGameStore((s) => s?.sim.moneyVnd);
  return (
    <p className="hud-wallet" data-testid="hud-money">
      <span className="hud-spoken">{t('poi.wallet')}: </span>
      {value === undefined ? '—' : money(value)}
    </p>
  );
}

function ResourceGauge({ resource }: { resource: HudResource }) {
  const { icon, label } = GAUGES[resource];
  const value = useGameStore((s) => s?.sim[resource]);
  const injury = useGameStore((s) => s?.sim.injury ?? 'none');
  const { max, fillPercent, capPercent, danger } = resourceBarModel(resource, value, injury);
  const level = resourceGaugeLevel(resource, value, injury);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [held, setHeld] = useState(false);
  const [touchInput, setTouchInput] = useState(false);
  const cancelHold = () => {
    clearTimeout(timer.current);
    setHeld(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div
      className={`hud-gauge ${resource}${danger ? ' hud-danger' : ''}`}
      role="progressbar"
      tabIndex={0}
      aria-label={t(label)}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-describedby={`gauge-tip-${resource}`}
      data-level={level}
      data-fill-percent={fillPercent}
      data-cap-percent={capPercent ?? undefined}
      data-held={held}
      data-touch={touchInput}
      onPointerEnter={(event) => setTouchInput(event.pointerType === 'touch')}
      onPointerDown={(event) => {
        if (event.pointerType !== 'touch') return;
        setTouchInput(true);
        // Prevent touch focus from bypassing the deliberate long-press delay.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setHeld(true), 400);
      }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onLostPointerCapture={cancelHold}
      onBlur={cancelHold}
      onContextMenu={(event) => event.preventDefault()}
    >
      <Icon name={icon} size={20} />
      <span className="gauge-name" aria-hidden="true">
        {t(label)}
      </span>
      <b aria-hidden="true">
        {value === undefined ? '—' : `${percentLeft(resource, value, injury)}%`}
      </b>
      <i className="gauge-track">
        <i className="gauge-fill" style={{ width: `${fillPercent}%` }} />
        {capPercent !== null && (
          <i
            className="gauge-cap"
            data-testid="hud-stamina-cap"
            style={{ left: `${capPercent}%` }}
          />
        )}
      </i>
      <span className="gauge-tooltip" id={`gauge-tip-${resource}`} role="tooltip">
        {t(label)}{' '}
        <strong data-testid={`hud-${resource}`}>
          {value === undefined ? '—' : value.toFixed(resource === 'fuelL' ? 2 : 1)}
        </strong>{' '}
        {t(resource === 'fuelL' ? 'hud.liter' : 'hud.percent')}
      </span>
    </div>
  );
}

/** What there is time to read at rest: the hour, the money and how much is left of everything. */
export function RestCard({ wallet }: { wallet: boolean }) {
  useLocale();
  return (
    <div className="hud-rest">
      <div className="hud-status">
        <Clock />
        {wallet && <Wallet />}
      </div>
      <section className="hud-resources" aria-label={t('hud.resources')}>
        <ResourceGauge resource="fuelL" />
        <ResourceGauge resource="stamina" />
        <ResourceGauge resource="satiety" />
        <ResourceGauge resource="hydration" />
      </section>
    </div>
  );
}

/** What just ran low, and the few states of the bike a rider has to know about. */
export function Pills({ most }: { most: number }) {
  const locale = useLocale();
  const always = useGaugesAlways();
  // A string again: percents change every few seconds, the ride publishes ten times a second.
  // Where the gauges themselves are on the screen, at rest or always, they say it already.
  const shown = useGameStore((s) =>
    s && !s.atRest && !always
      ? gaugePills(s.hudShown, s.sim, most)
          .map((id) => `${id} ${percentLeft(id, s.sim[id], s.sim.injury ?? 'none')}`)
          .join('|')
      : '',
  );
  const autopilotOn = useGameStore((s) => s?.autopilotOn);
  // With an empty tank the message already says to walk the bike.
  const limit = useGameStore((s) => (s && s.sim.fuelL > 0 ? s.limits.maxSpeedKmh : Infinity));
  return (
    <div className="hud-pills">
      {shown &&
        shown.split('|').map((pill) => {
          const [id, percent] = pill.split(' ') as [HudResource, string];
          return (
            <p key={id} className="hud-pill hud-gauge-pill" data-resource={id}>
              <Icon name={GAUGES[id].icon} size={20} />
              {t('hud.left', locale)
                .replace('{name}', t(GAUGES[id].label, locale))
                .replace('{percent}', percent)}
            </p>
          );
        })}
      {autopilotOn && (
        <p className="hud-pill hud-autopilot" data-testid="autopilot-label" role="status">
          {t('hud.autopilot.label', locale)}
        </p>
      )}
      {Number.isFinite(limit) && (
        <p className="hud-pill hud-limit">
          {t('hud.limit', locale)} {limit} {t('ride.speedUnit', locale)}
        </p>
      )}
    </div>
  );
}

export function Speed({ stats, fly, ring }: { stats: WorldStats; fly: boolean; ring: boolean }) {
  const speed = useGameStore((s) => Math.round(s?.speedKmh ?? 0));
  const km = useGameStore((s) => (s?.km ?? 0).toFixed(2));
  return (
    <section className="hud-speed" aria-label={t('hud.speed')}>
      {ring && <SpeedRing />}
      <div className="hud-speed-value">
        <strong data-testid="hud-speed">{fly ? '—' : speed}</strong>
        <small>{t('ride.speedUnit')}</small>
      </div>
      {/* Not on the approved screen: the sign says how far it is. Other parts still read it. */}
      <span hidden>
        <span data-testid="km">{fly ? stats.km.toFixed(2) : km}</span> {t('world.km')}
      </span>
    </section>
  );
}
