import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
  type SyntheticEvent,
} from 'react';
import { t, type MessageKey } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { useMusicOpen } from '../hud/music-open';
import { useGameStore } from '../state/game-store';
import { useTitleStore } from '../title/title-store';
import { listenForSecondTaps } from './second-tap';
import { steerPadValue } from './steer-pad';
import { touchDrive, type TouchPedal } from './touch-drive';

// Keep in step with styles/hud/touch-controls.css, which clears both bottom corners for these.
const HELD_SIDEWAYS = '(pointer: coarse) and (min-width: 601px) and (max-height: 520px)';
/** The ring is full at the top speed of the fastest bike for rent. */
const RING_FULL_KMH = 80;
/** Three quarters of a circle, open at the bottom. */
const RING = 'M-41 41A58 58 0 1 1 41 41';

function subscribeSideways(listener: () => void) {
  const query = window.matchMedia(HELD_SIDEWAYS);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}
const heldSideways = () => window.matchMedia(HELD_SIDEWAYS).matches;

const prevent = (event: SyntheticEvent) => event.preventDefault();

/** Finger id to what it asks for, oldest finger first. */
type Fingers = ReadonlyMap<number, number>;

/** The fingers on one control. Each stays, wherever it slides, until it is lifted. */
function useFingers(changed: (fingers: Fingers) => void) {
  const fingers = useRef(new Map<number, number>());
  useEffect(() => {
    const held = fingers.current;
    const unsubscribe = touchDrive.onRelease(() => {
      held.clear();
      changed(held);
    });
    return () => {
      unsubscribe();
      // A removed button hears no pointerup: without this the gas would stay on behind a dialog.
      for (const id of held.keys()) touchDrive.lift(id);
      held.clear();
    };
  }, [changed]);
  return {
    grab(event: PointerEvent, value: number) {
      fingers.current.set(event.pointerId, value);
      changed(fingers.current);
      // Its lift comes back here even when the finger ends up somewhere else on the screen.
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    move(event: PointerEvent, value: number) {
      if (!fingers.current.has(event.pointerId)) return;
      touchDrive.moveSteer(event.pointerId, value);
      fingers.current.set(event.pointerId, value);
      changed(fingers.current);
    },
    lift(event: PointerEvent) {
      if (!fingers.current.delete(event.pointerId)) return;
      touchDrive.lift(event.pointerId);
      changed(fingers.current);
    },
  };
}

function Pedal({
  pedal,
  label,
  className,
}: {
  pedal: TouchPedal;
  label: MessageKey;
  className: string;
}) {
  const [held, setHeld] = useState(false);
  const { grab, lift } = useFingers(
    useCallback((fingers: Fingers) => setHeld(fingers.size > 0), []),
  );
  return (
    <button
      type="button"
      // It works by holding, not by a click, and a keyboard already has its own keys for this.
      tabIndex={-1}
      className={className}
      data-held={held}
      onPointerDown={(event) => {
        event.preventDefault();
        if (event.button === 0 && touchDrive.pressPedal(event.pointerId, pedal)) grab(event, 1);
      }}
      onPointerUp={lift}
      onPointerCancel={lift}
      onLostPointerCapture={lift}
      onContextMenu={prevent}
    >
      {t(label)}
    </button>
  );
}

/** The knob keeps the same gap to the end of the pad as to its top and bottom. */
const travelPx = (pad: HTMLElement) => (pad.clientWidth - pad.clientHeight) / 2;

function thumbValue(event: PointerEvent<HTMLElement>) {
  const pad = event.currentTarget;
  const box = pad.getBoundingClientRect();
  return steerPadValue(event.clientX, box.left + box.width / 2, travelPx(pad));
}

function SteerPad() {
  const pad = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const { grab, move, lift } = useFingers(
    // Written to the elements directly: a render for every move of the thumb would cost frames.
    useCallback((fingers: Fingers) => {
      if (!pad.current || !knob.current) return;
      // The last finger on the pad steers, the same rule as in touchDrive.
      const value = [...fingers.values()].at(-1) ?? 0;
      pad.current.dataset.held = String(fingers.size > 0);
      pad.current.setAttribute('aria-valuenow', String(Math.round(value * 100)));
      knob.current.style.setProperty('--thumb-x', `${value * travelPx(pad.current)}px`);
      knob.current.style.setProperty('--thumb-turn', `${value * 21}deg`);
    }, []),
  );
  return (
    <div
      ref={pad}
      className="touch-pad"
      role="slider"
      tabIndex={-1}
      aria-label={t('ride.touch.steer')}
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={0}
      data-held="false"
      onPointerDown={(event) => {
        event.preventDefault();
        const value = thumbValue(event);
        if (event.button === 0 && touchDrive.grabSteer(event.pointerId, value)) grab(event, value);
      }}
      onPointerMove={(event) => move(event, thumbValue(event))}
      onPointerUp={lift}
      onPointerCancel={lift}
      onLostPointerCapture={lift}
      onContextMenu={prevent}
    >
      <svg className="touch-pad-arrow" viewBox="0 0 16 28" aria-hidden="true">
        <path d="M13.500 2.500L2.500 14l11 11.500" />
      </svg>
      <span ref={knob} className="touch-knob">
        <svg viewBox="0 0 46 28" aria-hidden="true">
          <path d="M4 6c6 0 9 6 13 8h12c4-2 7-8 13-8" />
          <circle cx="23" cy="15" r="6" />
        </svg>
      </span>
      <svg className="touch-pad-arrow" viewBox="0 0 16 28" aria-hidden="true">
        <path d="M2.500 2.500L13.500 14l-11 11.500" />
      </svg>
    </div>
  );
}

function SpeedRing() {
  const percent = useGameStore((s) =>
    Math.min(100, Math.round(((s?.speedKmh ?? 0) / RING_FULL_KMH) * 100)),
  );
  return (
    <svg className="touch-ring" viewBox="-64 -64 128 128" aria-hidden="true">
      <path className="touch-ring-track" d={RING} />
      {/* Not drawn at rest: a round line end shows as a dot even without any length. */}
      {percent > 0 && (
        <path
          className="touch-ring-speed"
          d={RING}
          pathLength="100"
          strokeDasharray={`${percent} 200`}
        />
      )}
    </svg>
  );
}

/** Gas, brake and steering for two thumbs, on a phone held sideways. */
export const TouchControls = memo(function TouchControls() {
  useLocale();
  const sideways = useSyncExternalStore(subscribeSideways, heldSideways);
  const driving = useGameStore((s) =>
    Boolean(s && !s.session.paused && s.session.tandemRole !== 'passenger'),
  );
  const titleOpen = useTitleStore((title) => title.open);
  // The only full-screen dialog that does not pause the game.
  const musicOpen = useMusicOpen();
  const shown = sideways && driving && !titleOpen && !musicOpen;
  useEffect(() => (shown ? listenForSecondTaps() : undefined), [shown]);
  // Taken off the page, not just hidden: that is what lifts the fingers still on the buttons.
  if (!shown) return null;
  return (
    <div className="touch-controls">
      <SteerPad />
      <Pedal pedal="brake" label="ride.touch.brake" className="touch-brake" />
      <div className="touch-gas">
        <SpeedRing />
        <Pedal pedal="throttle" label="ride.touch.gas" className="touch-gas-button" />
      </div>
    </div>
  );
});
