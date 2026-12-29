/** A finger that slides further than this is dragging: about where browsers draw the line too. */
const TAP_SLOP_PX = 16;
/** A browser's own click follows the lift closely; a busy phone may take a little longer. */
const OWN_CLICK_MS = 700;

interface Tap {
  button: Element;
  x: number;
  y: number;
  /** Another finger was on the glass at some moment of this tap. */
  together: boolean;
}

function buttonUnder(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const button = target.closest<HTMLElement>('button, a[href]');
  // The pedals and the pad work by holding: a click on them would mean nothing.
  if (!button || button.closest('.touch-controls') || button.matches(':disabled')) return null;
  return button;
}

/**
 * Some browsers do send a click for a second finger. It would come after ours and could even land
 * on something our click has just opened, so it is stopped wherever it goes. This stays on duty
 * after listenForSecondTaps has ended, because opening a menu ends that.
 */
function swallowOwnClick(lift: PointerEvent) {
  let pressedAgain = false;
  const click = (event: MouseEvent) => {
    if (!event.isTrusted) return;
    const sameFinger = 'pointerId' in event && event.pointerId === lift.pointerId;
    // Older browsers do not say which finger clicked. A key press clicks too, with detail 0.
    const samePlace =
      !pressedAgain &&
      event.detail > 0 &&
      Math.hypot(event.clientX - lift.clientX, event.clientY - lift.clientY) <= TAP_SLOP_PX;
    if (!sameFinger && !samePlace) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    end();
  };
  const press = (event: PointerEvent) => {
    pressedAgain = true;
    // The number is in use again, so from here on it means a new tap.
    if (event.pointerId === lift.pointerId) end();
  };
  const end = () => {
    clearTimeout(timer);
    window.removeEventListener('click', click, true);
    window.removeEventListener('pointerdown', press, true);
  };
  const timer = setTimeout(end, OWN_CLICK_MS);
  window.addEventListener('click', click, true);
  window.addEventListener('pointerdown', press, true);
}

/**
 * Browsers make a click only out of a finger that is alone on the glass. With a thumb on the gas
 * every other button would be dead, so a tap that shares the glass is clicked here instead.
 */
export function listenForSecondTaps(): () => void {
  const taps = new Map<number, Tap>();

  const down = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') return;
    // A primary finger is the only one on the glass, so whatever is left here has been missed.
    if (event.isPrimary) taps.clear();
    // The browser drops the click of a finger that came first as well.
    else for (const tap of taps.values()) tap.together = true;
    const button = buttonUnder(event.target);
    if (!button) return;
    taps.set(event.pointerId, {
      button,
      x: event.clientX,
      y: event.clientY,
      together: !event.isPrimary,
    });
  };
  const move = (event: PointerEvent) => {
    const tap = taps.get(event.pointerId);
    if (tap && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > TAP_SLOP_PX)
      taps.delete(event.pointerId);
  };
  const cancel = (event: PointerEvent) => {
    taps.delete(event.pointerId);
  };
  const up = (event: PointerEvent) => {
    const tap = taps.get(event.pointerId);
    taps.delete(event.pointerId);
    if (!tap?.together) return;
    // A touch reports the element it began on, so ask what is really under the finger now:
    // the button may be gone, or something may have opened over it.
    const button = buttonUnder(document.elementFromPoint(event.clientX, event.clientY));
    if (!button || button !== tap.button) return;
    swallowOwnClick(event);
    button.click();
  };

  window.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('pointerup', up);
  return () => {
    window.removeEventListener('pointerdown', down);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('pointerup', up);
  };
}
