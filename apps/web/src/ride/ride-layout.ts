import { useSyncExternalStore } from 'react';

/** Where things stand on the ride screen; the stylesheets read it from data-layout on .hud. */
export type RideLayout = 'computer' | 'upright' | 'sideways';

export interface RideScreen {
  layout: RideLayout;
  /** Two thumbs: the pad, the gas and the brake are on the screen, and there are no key hints. */
  touch: boolean;
}

/**
 * Fingers get the two phone layouts on every size, also on a tablet: without buttons they cannot
 * drive at all. A mouse only gets them in a window that is too small for the computer layout.
 */
export function rideScreen(touch: boolean, width: number, height: number): RideScreen {
  if (touch) return { touch, layout: width < height ? 'upright' : 'sideways' };
  return {
    touch,
    layout: width <= 600 ? 'upright' : height <= 520 ? 'sideways' : 'computer',
  };
}

let current: RideScreen = { layout: 'computer', touch: false };

function read(): RideScreen {
  const next = rideScreen(
    window.matchMedia('(pointer: coarse)').matches,
    window.innerWidth,
    window.innerHeight,
  );
  // The same object while nothing changed: a resize must not render the screen for every pixel.
  if (next.layout !== current.layout || next.touch !== current.touch) current = next;
  return current;
}

function subscribe(listener: () => void) {
  const pointer = window.matchMedia('(pointer: coarse)');
  pointer.addEventListener('change', listener);
  window.addEventListener('resize', listener);
  return () => {
    pointer.removeEventListener('change', listener);
    window.removeEventListener('resize', listener);
  };
}

export function useRideScreen(): RideScreen {
  return useSyncExternalStore(subscribe, read);
}
