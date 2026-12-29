import { useSyncExternalStore } from 'react';

// Keep this historical catalogue unchanged when introducing future actions.
const V1_IDS = ['backpack', 'photo', 'music', 'chat', 'autopilot', 'map'] as const;
export const HUD_IDS = [...V1_IDS, 'quests'] as const;
export type HudActionId = (typeof HUD_IDS)[number];
export const DEFAULT_PINS: readonly HudActionId[] = ['backpack', 'photo', 'music', 'chat'];
export const HUD_PINS_KEY = 'phuot.hudPins';
const ids = (value: unknown[]): HudActionId[] => HUD_IDS.filter((id) => value.includes(id));

export function parsePins(raw: string | null): readonly HudActionId[] {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    // Legacy arrays knew all six U1 ids; absence means deliberately unpinned.
    if (Array.isArray(value)) {
      return HUD_IDS.filter(
        (id) =>
          value.includes(id) ||
          (!V1_IDS.some((known) => known === id) && DEFAULT_PINS.includes(id)),
      );
    }
    if (
      typeof value !== 'object' ||
      value === null ||
      !('v' in value) ||
      value.v !== 1 ||
      !('pins' in value) ||
      !Array.isArray(value.pins)
    )
      return DEFAULT_PINS;
    const pins = ids(value.pins);
    // Persist the known catalogue so future default-on actions are added without
    // restoring actions the user deliberately removed. Bare v1 uses the U1 catalogue.
    const known = 'known' in value ? value.known : V1_IDS;
    if (!Array.isArray(known)) return DEFAULT_PINS;
    return HUD_IDS.filter(
      (id) => pins.includes(id) || (!known.includes(id) && DEFAULT_PINS.includes(id)),
    );
  } catch {
    return DEFAULT_PINS;
  }
}

function readPins() {
  try {
    return parsePins(window.localStorage.getItem(HUD_PINS_KEY));
  } catch {
    return DEFAULT_PINS;
  }
}
let pins = readPins();
const listeners = new Set<() => void>();
export const getPins = () => pins;
function save(next: readonly HudActionId[]) {
  pins = next;
  try {
    window.localStorage.setItem(HUD_PINS_KEY, JSON.stringify({ v: 1, pins, known: HUD_IDS }));
  } catch {
    // Private browsing/quota failures must not disable in-memory preferences.
  }
  listeners.forEach((listener) => listener());
}
export function togglePin(id: HudActionId) {
  save(
    HUD_IDS.filter((candidate) =>
      candidate === id ? !pins.includes(id) : pins.includes(candidate),
    ),
  );
}
export function resetPins() {
  save(DEFAULT_PINS);
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function useHudPins() {
  return useSyncExternalStore(subscribe, getPins, getPins);
}

export const HUD_GAUGES_KEY = 'phuot.hudGauges';

/** "Always show all gauges". Only a clear yes counts: broken or missing data means off. */
export function parseGaugesAlways(raw: string | null): boolean {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    return (
      typeof value === 'object' &&
      value !== null &&
      'v' in value &&
      value.v === 1 &&
      'always' in value &&
      value.always === true
    );
  } catch {
    return false;
  }
}

function readGaugesAlways() {
  try {
    return parseGaugesAlways(window.localStorage.getItem(HUD_GAUGES_KEY));
  } catch {
    return false;
  }
}
let gaugesAlways = readGaugesAlways();
export const getGaugesAlways = () => gaugesAlways;
export function setGaugesAlways(always: boolean) {
  gaugesAlways = always;
  try {
    window.localStorage.setItem(HUD_GAUGES_KEY, JSON.stringify({ v: 1, always }));
  } catch {
    // Same as the pins: without storage the choice lasts until the page is closed.
  }
  listeners.forEach((listener) => listener());
}
export function useGaugesAlways() {
  return useSyncExternalStore(subscribe, getGaugesAlways, getGaugesAlways);
}
