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
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { Card } from '../ui/Card';
import { ChoiceInput } from '../ui/Choice';
import { Slider } from '../ui/Slider';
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
  /** Part of the name a pinned button is known by. */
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
        <div ref={dialog} className="poi-backdrop hud-menu-backdrop">
          <Card
            className="hud-menu-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hud-menu-title"
          >
            <header className="hud-menu-heading">
              <h2 id="hud-menu-title">{t(view === 'menu' ? 'hud.menu' : 'hud.settings')}</h2>
              <Button variant="outline" onClick={close}>
                <Icon name="close" size={18} />
                {t('poi.close')}
              </Button>
            </header>
            <BrocadeStrip />
            <div className="hud-menu-scroll" key={view}>
              {view === 'menu' ? (
                <>
                  <div className="hud-menu-actions">
                    {actions.map((action) => (
                      <Button
                        key={action.id}
                        variant="thick"
                        shape="tile"
                        className="hud-menu-action"
                        disabled={action.disabled}
                        aria-pressed={action.pressed}
                        onClick={() => {
                          close();
                          action.run();
                        }}
                      >
                        <Icon name={action.icon} size={32} />
                        <span>{t(action.label)}</span>
                        {!!action.badge && <span className="hud-action-badge">{action.badge}</span>}
                        <kbd>{action.key}</kbd>
                      </Button>
                    ))}
                  </div>
                  <Button
                    variant="outline"
                    className="hud-settings-entry"
                    aria-label={`⚙ ${t('hud.settings')}`}
                    onClick={() => setView('settings')}
                  >
                    <Icon name="settings" />
                    {t('hud.settings')}
                    <Icon name="chevron-right" size={20} />
                  </Button>
                </>
              ) : (
                <div className="hud-settings-groups">
                  <fieldset className="hud-sound-settings">
                    <legend>{t('hud.sound')}</legend>
                    {(['world', 'effects'] as const).map((bus) => (
                      <Slider
                        key={bus}
                        label={t(bus === 'world' ? 'hud.soundWorld' : 'hud.soundEffects')}
                        min={0}
                        max={1}
                        step="0.01"
                        value={sound[bus]}
                        onChange={(event) =>
                          soundSettings.setVolume(bus, event.target.valueAsNumber)
                        }
                      />
                    ))}
                  </fieldset>
                  <fieldset className="hud-pins-settings">
                    <legend>{t('hud.pins')}</legend>
                    <p>{t('hud.pinHelp')}</p>
                    <div className="hud-settings-pins">
                      {actions.map((action) => (
                        <ChoiceInput
                          key={action.id}
                          type="checkbox"
                          checked={pins.includes(action.id)}
                          onChange={() => togglePin(action.id)}
                        >
                          <Icon name={action.icon} />
                          <span>{t(action.label)}</span>
                        </ChoiceInput>
                      ))}
                    </div>
                    <Button variant="outline" className="hud-reset" onClick={resetPins}>
                      <Icon name="replay" size={20} />
                      {t('hud.resetPins')}
                    </Button>
                  </fieldset>
                  <fieldset className="hud-gauges-settings">
                    <legend>{t('hud.gauges')}</legend>
                    <ChoiceInput
                      className="hud-gauges-always"
                      type="checkbox"
                      checked={gaugesAlways}
                      onChange={(event) => setGaugesAlways(event.target.checked)}
                    >
                      <span>{t('hud.gaugesAlways')}</span>
                    </ChoiceInput>
                  </fieldset>
                  <fieldset className="hud-language-settings">
                    <legend>{t('hud.language')}</legend>
                    <div className="hud-language">
                      <select
                        aria-label={t('hud.language')}
                        value={locale}
                        onChange={(event) => setLocale(event.target.value)}
                      >
                        <option value="vi">{t('hud.vietnamese')}</option>
                        <option value="en">{t('hud.english')}</option>
                      </select>
                    </div>
                  </fieldset>
                </div>
              )}
            </div>
            {view === 'settings' && (
              <footer className="hud-menu-footer">
                <Button variant="outline" onClick={() => setView('menu')}>
                  <Icon name="arrow-left" size={20} />
                  {t('hud.backToMenu')}
                </Button>
              </footer>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
