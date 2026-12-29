import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listenForSecondTaps } from './second-tap';

/** Only as much of a page as the module asks for; the real browser is in the e2e test. */
class Node_ extends EventTarget {
  disabled = false;
  clicks = 0;
  kind: 'button' | 'plain';
  parent: Node_ | undefined;
  className: string;
  constructor(kind: 'button' | 'plain', parent?: Node_, className = '') {
    super();
    this.kind = kind;
    this.parent = parent;
    this.className = className;
  }
  closest(selector: string): Node_ | null {
    const fits =
      selector === '.touch-controls'
        ? this.className === 'touch-controls'
        : this.kind === 'button' && selector.includes('button');
    return fits ? this : (this.parent?.closest(selector) ?? null);
  }
  matches(selector: string) {
    return selector === ':disabled' && this.disabled;
  }
  click() {
    this.clicks++;
    page.dispatchEvent(new Event('click'));
  }
}

let page: EventTarget;
let under: Node_ | null;
let stop: () => void;
let horn: Node_;
/** Trusted clicks that reached the page, as a real button would hear them. */
let heard: number;

interface Finger {
  id?: number;
  first?: boolean;
  type?: string;
  x?: number;
  y?: number;
  on?: Node_ | null;
}
function finger(name: string, { id = 2, first = false, type = 'touch', x = 0, y = 0, on }: Finger) {
  const event = new Event(name);
  Object.defineProperties(event, {
    pointerId: { value: id },
    isPrimary: { value: first },
    pointerType: { value: type },
    clientX: { value: x },
    clientY: { value: y },
    target: { value: on ?? null },
  });
  page.dispatchEvent(event);
}
function browserClick(more: { pointerId?: number; x?: number; detail?: number } = {}) {
  const event = new Event('click', { cancelable: true });
  Object.defineProperties(event, {
    isTrusted: { value: true },
    clientX: { value: more.x ?? 0 },
    clientY: { value: 0 },
    detail: { value: more.detail ?? 1 },
    ...(more.pointerId === undefined ? {} : { pointerId: { value: more.pointerId } }),
  });
  // Listens last, as a button does: in a real page the window hears a click before it.
  const button = () => heard++;
  page.addEventListener('click', button);
  page.dispatchEvent(event);
  page.removeEventListener('click', button);
  return event;
}
function tap(on: Node_, more: Finger = {}) {
  under = on;
  finger('pointerdown', { on, ...more });
  finger('pointerup', { on, ...more });
}

beforeEach(() => {
  vi.useFakeTimers();
  page = new EventTarget();
  horn = new Node_('button');
  under = horn;
  heard = 0;
  vi.stubGlobal('window', page);
  vi.stubGlobal('Element', Node_);
  vi.stubGlobal('document', { elementFromPoint: () => under });
  stop = listenForSecondTaps();
});
afterEach(() => {
  stop();
  vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a tap that shares the glass with another finger', () => {
  it('clicks the button once, also when the finger is on its icon', () => {
    tap(horn);
    expect(horn.clicks).toBe(1);
    tap(new Node_('plain', horn));
    expect(horn.clicks).toBe(2);
    // The lift alone, without a press before it, is nothing.
    finger('pointerup', { on: horn });
    expect(horn.clicks).toBe(2);
  });

  it('clicks when the gas thumb landed after it, for the browser drops that click too', () => {
    finger('pointerdown', { id: 1, first: true, on: horn });
    finger('pointerdown', { id: 2, on: new Node_('plain') });
    finger('pointerup', { id: 1, first: true, on: horn });
    expect(horn.clicks).toBe(1);
  });

  it('leaves a finger that is alone, a mouse and a pen to the browser', () => {
    tap(horn, { id: 1, first: true });
    tap(horn, { type: 'mouse' });
    tap(horn, { type: 'pen' });
    expect(horn.clicks).toBe(0);
    expect(browserClick({ pointerId: 1 }).defaultPrevented).toBe(false);
    expect(heard).toBe(1);
  });

  it('keeps two tapping fingers apart', () => {
    const wave = new Node_('button');
    finger('pointerdown', { id: 2, on: horn });
    finger('pointerdown', { id: 3, on: wave });
    under = wave;
    finger('pointerup', { id: 3, on: wave });
    expect([horn.clicks, wave.clicks]).toEqual([0, 1]);
    under = horn;
    finger('pointerup', { id: 2, on: horn });
    expect([horn.clicks, wave.clicks]).toEqual([1, 1]);
  });
});

describe('no click', () => {
  it('for a finger that slid away, even if it came back', () => {
    finger('pointerdown', { on: horn });
    finger('pointermove', { x: 17, on: horn });
    finger('pointermove', { x: 0, on: horn });
    finger('pointerup', { on: horn });
    expect(horn.clicks).toBe(0);
    // A thumb always trembles a little.
    finger('pointerdown', { on: horn });
    finger('pointermove', { x: 9, y: 9, on: horn });
    finger('pointerup', { x: 9, y: 9, on: horn });
    expect(horn.clicks).toBe(1);
  });

  it('for a cancelled finger', () => {
    finger('pointerdown', { on: horn });
    finger('pointercancel', { on: horn });
    finger('pointerup', { on: horn });
    expect(horn.clicks).toBe(0);
  });

  it('for the pedals, a disabled button, the road and a text field', () => {
    const pedal = new Node_('button', new Node_('plain', undefined, 'touch-controls'));
    tap(pedal);
    horn.disabled = true;
    tap(horn);
    const road = new Node_('plain');
    tap(road);
    expect([pedal.clicks, horn.clicks, road.clicks]).toEqual([0, 0, 0]);
  });

  it('when the button was switched off or covered before the lift', () => {
    finger('pointerdown', { on: horn });
    horn.disabled = true;
    finger('pointerup', { on: horn });
    horn.disabled = false;
    finger('pointerdown', { on: horn });
    const inDialog = new Node_('button');
    under = inDialog;
    finger('pointerup', { on: horn });
    under = null;
    finger('pointerdown', { on: horn });
    finger('pointerup', { on: horn });
    expect([horn.clicks, inDialog.clicks]).toEqual([0, 0]);
  });

  it('for a drag that began on the road and ends on a button', () => {
    finger('pointerdown', { on: new Node_('plain') });
    finger('pointerup', { on: horn });
    expect(horn.clicks).toBe(0);
  });

  it('for a finger from before the controls came back', () => {
    finger('pointerdown', { on: horn });
    stop();
    stop = listenForSecondTaps();
    finger('pointerup', { on: horn });
    expect(horn.clicks).toBe(0);
    stop();
    tap(horn);
    expect(horn.clicks).toBe(0);
  });
});

describe("a browser's own click for the same tap", () => {
  it('is stopped once, by its finger, wherever it lands', () => {
    tap(horn, { id: 5 });
    expect(browserClick({ pointerId: 5, x: 300 }).defaultPrevented).toBe(true);
    expect(browserClick({ pointerId: 5, x: 300 }).defaultPrevented).toBe(false);
    expect(heard).toBe(1);
  });

  it('is stopped by its place when the browser does not name the finger', () => {
    tap(horn, { x: 100 });
    expect(browserClick({ x: 104 }).defaultPrevented).toBe(true);
    expect(heard).toBe(0);
  });

  it('is stopped also when the tap has just taken the controls away', () => {
    horn.click = () => {
      horn.clicks++;
      stop();
    };
    tap(horn, { id: 5 });
    expect(browserClick({ pointerId: 5 }).defaultPrevented).toBe(true);
    expect([horn.clicks, heard]).toEqual([1, 0]);
  });

  it('does not take somebody else down with it', () => {
    tap(horn, { id: 5, x: 100 });
    // Elsewhere, from a key, after a new press at the same place, and much later.
    browserClick({ x: 200 });
    browserClick({ x: 100, detail: 0 });
    finger('pointerdown', { id: 6, first: true, x: 100, on: horn });
    browserClick({ pointerId: 6, x: 100 });
    expect(heard).toBe(3);
    tap(horn, { id: 7, x: 100 });
    vi.advanceTimersByTime(701);
    browserClick({ pointerId: 7, x: 100 });
    expect(heard).toBe(4);
  });

  it('is not mixed up with a new finger that got the same number', () => {
    tap(horn, { id: 5 });
    finger('pointerdown', { id: 5, first: true, on: horn });
    expect(browserClick({ pointerId: 5 }).defaultPrevented).toBe(false);
  });
});
