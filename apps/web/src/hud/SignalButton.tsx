import { useCallback, useEffect, useState } from 'react';
import { hornRideEnabled, signalKeyAllowed } from '../ride/horn-input';
import { useGameStore } from '../state/game-store';
import { Button } from '../ui/Button';
import { Icon } from '../ui/icons';
import type { IconName } from '../ui/icon-shapes';

interface SignalButtonProps {
  icon: IconName;
  /** Letter on the key, such as H; its code is KeyH. */
  letter: string;
  label: string;
  className: string;
  limitedUntil: () => number;
  send: () => void;
}

/** A quick signal to the road, by key or by touch, that recharges when used too often. */
export function SignalButton({
  icon,
  letter,
  label,
  className,
  limitedUntil,
  send,
}: SignalButtonProps) {
  const game = useGameStore();
  const [pressed, setPressed] = useState(false);
  const [, refresh] = useState(0);
  const until = limitedUntil();
  const enabled = hornRideEnabled(game?.session) && until === 0;
  useEffect(() => {
    if (!until) return;
    const timer = window.setTimeout(
      () => refresh((value) => value + 1),
      Math.max(0, until - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [until]);
  useEffect(() => {
    if (!pressed) return;
    const timer = window.setTimeout(() => setPressed(false), 180);
    return () => window.clearTimeout(timer);
  }, [pressed]);
  const fire = useCallback((): boolean => {
    if (!hornRideEnabled(useGameStore.getState()?.session) || limitedUntil()) return false;
    send();
    setPressed(true);
    refresh((value) => value + 1);
    return true;
  }, [limitedUntil, send]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!signalKeyAllowed(event, `Key${letter}`)) return;
      if (document.querySelector('[role="dialog"], dialog[open]')) return;
      if (fire()) event.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [fire, letter]);
  return (
    <Button
      shape="icon"
      className={`hud-pin signal-entry ${className}${pressed ? ' signal-pressed' : ''}`}
      aria-label={label}
      title={label}
      disabled={!enabled}
      onPointerDown={(event) => event.preventDefault()}
      onClick={fire}
    >
      <Icon name={icon} size={26} />
      <kbd aria-hidden="true">{letter}</kbd>
    </Button>
  );
}
