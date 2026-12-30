import { useEffect, useState } from 'react';
import type { RideWarning } from '../net/group-ride-sync';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { placeName } from '../i18n/place-name';
import { touchInput } from '../lib/touch-input';
import { useGameStore, type AutopilotNotice as Notice } from '../state/game-store';
import { Icon } from '../ui/icons';
import { hudAlertKey } from './hud-status';
import type { FriendNotice } from './use-group-hud';

const crashFaultNames = {
  flatTyre: 'event.flat-tyre.title',
  brakeFade: 'event.brake-fade.title',
  brokenChain: 'event.broken-chain.title',
  overheat: 'event.overheat.title',
} as const;

export function InjuryNote() {
  const injury = useGameStore((s) => s?.sim.injury ?? 'none');
  if (injury === 'none') return null;
  return (
    <div className="hud-note hud-danger-note hud-injury" data-testid="hud-injury" role="status">
      <Icon name="first-aid" size={22} />
      <div>
        <strong>{t(injury === 'severe' ? 'hud.injurySevere' : 'hud.injury')}</strong>
        <small>{t('hud.injuryHelp')}</small>
      </div>
    </div>
  );
}

const autopilotReasons = {
  crash: 'hud.autopilot.crash',
  fuel: 'hud.autopilot.fuel',
  offroad: 'hud.autopilot.offroad',
  deadEnd: 'hud.autopilot.deadEnd',
} as const;

type AutopilotToast = Exclude<Notice, null> | keyof typeof autopilotReasons;

function AutopilotNotice() {
  const locale = useLocale();
  const [toast, setToast] = useState<AutopilotToast>();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useGameStore.subscribe((state, previous) => {
      if (
        state?.autopilotNotice === previous?.autopilotNotice &&
        state?.autopilotOffReason === previous?.autopilotOffReason
      )
        return;
      clearTimeout(timer);
      const reason = state?.autopilotOffReason;
      const next =
        state?.autopilotNotice ??
        (reason && reason in autopilotReasons
          ? (reason as keyof typeof autopilotReasons)
          : undefined);
      setToast(next);
      if (next) timer = setTimeout(() => setToast(undefined), 4000);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, []);
  // Unlike the other notices this one stays: the rider must not stand there without a word.
  const waiting = useGameStore((state) => state?.autopilotWaiting);
  if (!toast)
    return waiting ? (
      <div className="hud-note hud-toast" data-testid="autopilot-waiting">
        {t(`hud.autopilot.waiting.${waiting}`, locale)}
      </div>
    ) : null;
  let text: string;
  if (typeof toast === 'object') {
    const session = useGameStore.getState()?.session;
    const stop = (
      session?.content.network?.segments.flatMap((segment) => segment.stops) ??
      session?.route.stops ??
      []
    ).find((stop) => stop.id === toast.stopId);
    if (!stop) return null;
    text = t(touchInput() ? 'hud.autopilot.arrivedTouch' : 'hud.autopilot.arrived', locale).replace(
      '{stop}',
      () => placeName(stop, locale),
    );
  } else {
    text =
      toast === 'unavailableReal'
        ? t('hud.autopilot.unavailableReal', locale)
        : t('hud.autopilot.off', locale).replace('{reason}', t(autopilotReasons[toast], locale));
  }
  return (
    <div className="hud-note hud-toast" data-testid="autopilot-notice">
      {text}
    </div>
  );
}

export function Alerts() {
  const crash = useGameStore((s) => s?.session.activeCrash);
  // Historical events survive repairs, so only current sim state can keep an alert active.
  const key = useGameStore((s) => (s ? hudAlertKey(s.sim) : undefined));
  return (
    <div className="hud-alerts" role="status" aria-live="polite">
      <AutopilotNotice />
      {crash ? (
        <div
          className="hud-note hud-danger-note hud-toast hud-crash"
          data-testid="crash-banner"
          data-tier={crash.tier}
          data-hit={crash.hit ?? undefined}
        >
          {crash.hit && <span>{t(`hud.crash.hit.${crash.hit}`)}</span>}
          <span>{t(`hud.crash.${crash.tier}`)}</span>
          {crash.newFault && <small>{t(crashFaultNames[crash.newFault])}</small>}
        </div>
      ) : (
        key && (
          <div className="hud-note hud-danger-note hud-toast">
            <Icon name="warning" size={26} />
            <span>{t(key)}</span>
          </div>
        )
      )}
    </div>
  );
}

const WEATHER_NOTE_MS = 8000;

/** Where today's weather comes from. Worth reading once, not all the way to the finish. */
export function WeatherSource() {
  const locale = useLocale();
  const status = useGameStore((s) =>
    s && !s.preparing && s.weatherStatus !== 'off' ? s.weatherStatus : undefined,
  );
  const [told, setTold] = useState<typeof status>();
  useEffect(() => {
    if (!status || status === 'loading') return;
    const timer = setTimeout(() => setTold(status), WEATHER_NOTE_MS);
    return () => clearTimeout(timer);
  }, [status]);
  if (!status || status === told) return null;
  return (
    <p className="hud-note hud-toast" role="status">
      {t(`weather.${status}`, locale)}
    </p>
  );
}

export function GroupLag({ warnings }: { warnings: RideWarning[] }) {
  // Subscribe even with no warnings so stationary riders see locale changes immediately.
  const locale = useLocale();
  if (warnings.length === 0) return null;
  const ordered = [...warnings].sort(
    (a, b) => Number(b.self) - Number(a.self) || b.behindM - a.behindM,
  );
  const km = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <div
      className="hud-note hud-toast hud-group-lag"
      data-testid="group-lag"
      role="status"
      aria-live="polite"
    >
      {ordered.slice(0, 2).map((warning, index) => (
        <div key={warning.userId}>
          {t(warning.self ? 'hud.groupLagSelf' : 'hud.groupLagFriend', locale)
            .replace('{km}', km.format(warning.behindM / 1000))
            .replace('{nickname}', () => warning.nickname)}
          {index === 1 && ordered.length > 2 && (
            <span>
              {' '}
              {t('hud.groupLagMore', locale).replace('{count}', String(ordered.length - 2))}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export function FriendEvents({ events }: { events: FriendNotice[] }) {
  return events.map((event) => (
    <div
      key={event.userId}
      className="hud-note hud-toast hud-friend-event"
      data-testid="friend-event"
      role="status"
      aria-live="polite"
    >
      {t(event.activity === 'crash' ? 'hud.friendCrash' : 'hud.friendRescue').replace(
        '{nickname}',
        () => event.nickname,
      )}
    </div>
  ));
}
