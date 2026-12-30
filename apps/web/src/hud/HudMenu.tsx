import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefAttributes,
  type ButtonHTMLAttributes,
} from 'react';
import { soundSettings } from '../audio/sound-settings';
import type { SimSession } from '../ride/sim-session';
import { t, type MessageKey } from '../i18n';
import { setLocale, useLocale } from '../i18n/locale-store';
import { Button } from '../ui/Button';
import { Icon } from '../ui/icons';
import type { IconName } from '../ui/icon-shapes';
import {
  resetPins,
  setGaugesAlways,
  togglePin,
  useGaugesAlways,
  useHudPins,
  type HudActionId,
} from './hud-prefs';

export interface HudAction {
  id: HudActionId;
  icon: IconName;
  /** The menu still shows this one, and it is part of the name the button is known by. */
  emoji: string;
  key: string;
  label: MessageKey;
  run: () => void;
  disabled?: boolean;
  pressed?: boolean;
  badge?: number;
}

export function HudPin({
  action,
  className = '',
  ...props
}: { action: HudAction; className?: string } & ButtonHTMLAttributes<HTMLButtonElement> &
  RefAttributes<HTMLButtonElement>) {
  useLocale();
  const label = `${t(action.label)} (${action.key})`;
  return (
    <Button
      shape="icon"
      className={`hud-pin ${className}`}
      aria-label={`${action.emoji} ${label}`}
      aria-pressed={action.pressed}
      disabled={action.disabled}
      onClick={action.run}
      {...props}
    >
      <span hidden>{action.emoji}</span>
      <Icon name={action.icon} size={26} />
      <kbd aria-hidden="true">{action.key}</kbd>
      {!!action.badge && (
        <span className="chat-badge" aria-hidden="true">
          {action.badge}
        </span>
      )}
      <span className="hud-pin-tooltip" aria-hidden="true">
        {label}
      </span>
    </Button>
  );
}

export function HudMenu({
  actions,
  session,
}: {
  actions: HudAction[];
  session: SimSession | undefined;
}) {
  const locale = useLocale();
  const sound = useSyncExternalStore(soundSettings.subscribe, soundSettings.getSnapshot);
  const pins = useHudPins();
  const gaugesAlways = useGaugesAlways();
  const unread = actions.find((action) => action.id === 'chat' && !pins.includes('chat'))?.badge;
  const [view, setView] = useState<'menu' | 'settings' | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!view) return;
    session?.setHudOverlay('menu', true);
    // Release any held throttle before capturing keyboard input for the dialog.
    window.dispatchEvent(new Event('blur'));
    dialog.current?.querySelector<HTMLElement>('button')?.focus();
    const key = (event: KeyboardEvent) => {
      event.stopImmediatePropagation();
      if (event.code === 'Escape') {
        event.preventDefault();
        session?.setHudOverlay('menu', false);
        setView(null);
        opener.current?.focus();
      } else if (event.code === 'Tab') {
        event.preventDefault();
        const controls = Array.from(
          dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, select') ??
            [],
        );
        const index = controls.indexOf(document.activeElement as HTMLElement);
        controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      session?.setHudOverlay('menu', false);
    };
  }, [view, session]);
  function close() {
    // Release synchronously before an action checks session.paused.
    session?.setHudOverlay('menu', false);
    setView(null);
    opener.current?.focus();
  }
  return (
    <>
      <Button
        shape="icon"
        ref={opener}
        className="hud-pin hud-menu-toggle"
        aria-label={t('hud.menu')}
        title={t('hud.menu')}
        aria-haspopup="dialog"
        aria-expanded={view !== null}
        onClick={() => setView('menu')}
      >
        <Icon name="menu" size={26} />
        {!!unread && (
          <span className="hud-menu-badge" aria-hidden="true">
            {unread}
          </span>
        )}
      </Button>
      {view && (
        <div className="poi-backdrop hud-menu-backdrop">
          <div
            ref={dialog}
            className="hud-panel hud-menu-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hud-menu-title"
          >
            <header className="poi-heading">
              <h2 id="hud-menu-title">{t(view === 'menu' ? 'hud.menu' : 'hud.settings')}</h2>
              <button className="poi-button" onClick={close}>
                {t('poi.close')}
              </button>
            </header>
            {view === 'menu' ? (
              <>
                <div className="hud-menu-actions">
                  {actions.map((action) => (
                    <button
                      key={action.id}
                      className="poi-button hud-menu-action"
                      disabled={action.disabled}
                      aria-pressed={action.pressed}
                      onClick={() => {
                        close();
                        action.run();
                      }}
                    >
                      <span aria-hidden="true">{action.emoji}</span>
                      <span>{t(action.label)}</span>
                      {!!action.badge && <span className="hud-action-badge">{action.badge}</span>}
                      <kbd>{action.key}</kbd>
                    </button>
                  ))}
                </div>
                <button
                  className="poi-button hud-settings-entry"
                  onClick={() => setView('settings')}
                >
                  ⚙ {t('hud.settings')}
                </button>
              </>
            ) : (
              <>
                <fieldset className="hud-sound-settings">
                  <legend>{t('hud.sound')}</legend>
                  {(['world', 'effects'] as const).map((bus) => (
                    <label key={bus}>
                      <span>{t(bus === 'world' ? 'hud.soundWorld' : 'hud.soundEffects')}</span>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.01"
                        aria-label={t(bus === 'world' ? 'hud.soundWorld' : 'hud.soundEffects')}
                        value={sound[bus]}
                        onChange={(event) =>
                          soundSettings.setVolume(bus, event.target.valueAsNumber)
                        }
                      />
                    </label>
                  ))}
                </fieldset>
                <p>{t('hud.pinHelp')}</p>
                <div className="hud-settings-pins">
                  {actions.map((action) => (
                    <label key={action.id}>
                      <span aria-hidden="true">{action.emoji}</span>
                      <span>{t(action.label)}</span>
                      <input
                        type="checkbox"
                        checked={pins.includes(action.id)}
                        onChange={() => togglePin(action.id)}
                      />
                    </label>
                  ))}
                </div>
                <button className="poi-button hud-reset" onClick={resetPins}>
                  {t('hud.resetPins')}
                </button>
                <label className="hud-gauges-always">
                  <span>{t('hud.gaugesAlways')}</span>
                  <input
                    type="checkbox"
                    checked={gaugesAlways}
                    onChange={(event) => setGaugesAlways(event.target.checked)}
                  />
                </label>
                <label className="hud-language">
                  {t('hud.language')}
                  <select value={locale} onChange={(event) => setLocale(event.target.value)}>
                    <option value="vi">{t('hud.vietnamese')}</option>
                    <option value="en">{t('hud.english')}</option>
                  </select>
                </label>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
