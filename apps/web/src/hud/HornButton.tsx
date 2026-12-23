import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { getHornClient } from '../net/room-client';
import { hornKeyAllowed, hornRideEnabled } from '../ride/horn-input';
import { useGameStore } from '../state/game-store';

export function HornButton() {
  const game = useGameStore();
  const client = getHornClient();
  const [pressed, setPressed] = useState(false);
  const [, refresh] = useState(0);
  const limitedUntil = client.limitedUntil();
  const enabled = hornRideEnabled(game?.session) && limitedUntil === 0;
  useEffect(() => {
    if (!limitedUntil) return;
    const timer = window.setTimeout(
      () => refresh((value) => value + 1),
      Math.max(0, limitedUntil - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [limitedUntil]);
  useEffect(() => {
    if (!pressed) return;
    const timer = window.setTimeout(() => setPressed(false), 180);
    return () => window.clearTimeout(timer);
  }, [pressed]);
  const honk = () => {
    if (!hornRideEnabled(useGameStore.getState()?.session) || client.limitedUntil()) return;
    void client.honk();
    setPressed(true);
    refresh((value) => value + 1);
  };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!hornKeyAllowed(event) || document.querySelector('[role="dialog"], dialog[open]')) return;
      if (!hornRideEnabled(useGameStore.getState()?.session) || client.limitedUntil()) return;
      event.preventDefault();
      void client.honk();
      setPressed(true);
      refresh((value) => value + 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [client]);
  return (
    <button
      type="button"
      className={`hud-panel poi-button hud-pin horn-entry${pressed ? ' horn-pressed' : ''}`}
      aria-label={t('hud.honk')}
      title={t('hud.honk')}
      disabled={!enabled}
      onPointerDown={(event) => event.preventDefault()}
      onClick={honk}
    >
      <span aria-hidden="true">📣</span>
      <kbd aria-hidden="true">H</kbd>
    </button>
  );
}
