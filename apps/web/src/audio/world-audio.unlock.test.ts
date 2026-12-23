import { afterEach, expect, it, vi } from 'vitest';
import { WorldAudio } from './world-audio';
import { SoundSettingsStore } from './sound-settings';
import { soundFiles } from './sound-files';

const gestureTypes = ['pointerdown', 'keydown', 'pointerup', 'touchend', 'click'];
class Param {
  value = 0;
  setTargetAtTime = vi.fn((value: number) => {
    this.value = value;
  });
  setValueAtTime = vi.fn((value: number) => {
    this.value = value;
  });
}
class AudioNodeMock {
  gain = new Param();
  frequency = new Param();
  Q = new Param();
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}
class Context extends EventTarget {
  state = 'suspended';
  currentTime = 0;
  sampleRate = 16;
  destination = new AudioNodeMock();
  gains: AudioNodeMock[] = [];
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.changeState('suspended');
  });
  close = vi.fn(async () => {
    this.changeState('closed');
  });
  createGain() {
    const gain = new AudioNodeMock();
    this.gains.push(gain);
    return gain;
  }
  createBuffer = vi.fn(() => ({ getChannelData: () => new Float32Array(32) }));
  createOscillator = vi.fn(() => new AudioNodeMock());
  createBufferSource = vi.fn(() => new AudioNodeMock());
  createBiquadFilter = vi.fn(() => new AudioNodeMock());
  decodeAudioData = vi.fn(async () => ({}));
  changeState(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}
class Visibility extends EventTarget {
  hidden = false;
  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}
function deferred() {
  let resolve = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const players: WorldAudio[] = [];
afterEach(() => {
  players.splice(0).forEach((player) => player.dispose());
  vi.restoreAllMocks();
});
function setup() {
  const context = new Context();
  const gestures = new EventTarget();
  const addGesture = vi.spyOn(gestures, 'addEventListener');
  const removeGesture = vi.spyOn(gestures, 'removeEventListener');
  const removeState = vi.spyOn(context, 'removeEventListener');
  const visibility = new Visibility();
  const removeVisibility = vi.spyOn(visibility, 'removeEventListener');
  const createContext = vi.fn(() => context as unknown as AudioContext);
  const fetchFile = vi.fn<typeof fetch>(async () => new Response(new ArrayBuffer(1)));
  const player = new WorldAudio(() => null, {
    createContext,
    gestures,
    visibility,
    settings: new SoundSettingsStore(() => ({ getItem: () => null, setItem: () => {} })),
    fetch: fetchFile,
  });
  players.push(player);
  const gesture = (type = 'pointerdown') => gestures.dispatchEvent(new Event(type));
  const master = () => {
    const gain = context.gains[0];
    if (!gain) throw new Error('Missing master gain');
    return gain.gain;
  };
  const noGestures = () => {
    for (const type of gestureTypes) {
      const registration = addGesture.mock.calls.find(([name]) => name === type);
      if (!registration) throw new Error(`Missing capture listener: ${type}`);
      expect(registration[2]).toBe(true);
      expect(removeGesture).toHaveBeenCalledWith(type, registration[1], true);
    }
    const count = context.resume.mock.calls.length;
    const masterCalls = master().setTargetAtTime.mock.calls.length;
    gestureTypes.forEach(gesture);
    expect(context.resume).toHaveBeenCalledTimes(count);
    expect(master().setTargetAtTime).toHaveBeenCalledTimes(masterCalls);
  };
  return {
    player,
    context,
    visibility,
    createContext,
    fetchFile,
    gesture,
    master,
    noGestures,
    removeState,
    removeVisibility,
  };
}
async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

it.each(['touchend', 'pointerup', 'click'])(
  'retries pending pointerdown on %s with one context, graph and asset load',
  async (type) => {
    const h = setup();
    const old = deferred();
    h.context.resume.mockReturnValueOnce(old.promise);
    h.gesture();
    h.gesture(type);
    await flush();
    expect(h.context.resume).toHaveBeenCalledTimes(2);
    expect(h.master().value).toBe(1);
    h.noGestures();
    await vi.waitFor(() =>
      expect(h.fetchFile).toHaveBeenCalledTimes(Object.keys(soundFiles).length),
    );
    old.resolve();
    await flush();
    expect(h.createContext).toHaveBeenCalledOnce();
    expect(h.context.createBuffer).toHaveBeenCalledOnce();
    expect(h.context.createOscillator).toHaveBeenCalledOnce();
    expect(h.context.createBiquadFilter).toHaveBeenCalledTimes(5);
    expect(new Set(h.fetchFile.mock.calls.map(([url]) => url)).size).toBe(
      Object.keys(soundFiles).length,
    );
    expect(h.fetchFile).toHaveBeenCalledTimes(Object.keys(soundFiles).length);
  },
);

it('retries by touch when visible-tab resume resolves but remains interrupted', async () => {
  const h = setup();
  h.gesture();
  await flush();
  h.visibility.setHidden(true);
  h.context.resume.mockImplementationOnce(async () => {
    h.context.state = 'interrupted';
  });
  h.visibility.setHidden(false);
  await flush();
  expect(h.master().value).toBe(0);
  h.gesture('touchend');
  await flush();
  expect(h.master().value).toBe(1);
  expect(h.context.resume).toHaveBeenCalledTimes(3);
  h.noGestures();
});

it.each(['interrupted', 'suspended'])(
  'rearms gestures on visible %s statechange without visibilitychange',
  async (state) => {
    const h = setup();
    h.gesture();
    await flush();
    h.context.changeState(state);
    expect(h.master().value).toBe(0);
    h.gesture('pointerup');
    await flush();
    expect(h.master().value).toBe(1);
    expect(h.context.resume).toHaveBeenCalledTimes(2);
    h.noGestures();
  },
);

it('restores master and removes gestures on automatic recovery without resume completion', async () => {
  const h = setup();
  h.gesture();
  await flush();
  h.context.changeState('interrupted');
  expect(h.master().value).toBe(0);
  h.context.changeState('running');
  expect(h.master().value).toBe(1);
  h.noGestures();
  expect(h.context.resume).toHaveBeenCalledOnce();
});

it('does not unmute on late resume or automatic running while hidden', async () => {
  const h = setup();
  const old = deferred();
  h.context.resume.mockReturnValueOnce(old.promise);
  h.gesture();
  h.visibility.setHidden(true);
  h.context.changeState('running');
  old.resolve();
  await flush();
  expect(h.master().value).toBe(0);
  expect(h.master().setTargetAtTime).not.toHaveBeenCalled();
  expect(h.fetchFile).not.toHaveBeenCalled();
});

it.each(['resolve', 'reject'] as const)(
  'ignores old %s after a newer resume succeeds',
  async (outcome) => {
    const h = setup();
    const old = deferred();
    h.context.resume.mockReturnValueOnce(old.promise);
    h.gesture();
    h.gesture('touchend');
    await flush();
    expect(h.master().value).toBe(1);
    const calls = h.master().setTargetAtTime.mock.calls.length;
    if (outcome === 'resolve') old.resolve();
    else old.reject(new Error('Old autoplay failure'));
    await flush();
    expect(h.master().setTargetAtTime).toHaveBeenCalledTimes(calls);
    h.noGestures();
  },
);

it('invalidates a pending resume across hide/show and permits a fresh gesture', async () => {
  const h = setup();
  const old = deferred();
  h.context.resume.mockReturnValueOnce(old.promise);
  h.gesture();
  h.visibility.setHidden(true);
  h.visibility.setHidden(false);
  h.context.state = 'running';
  old.resolve();
  await flush();
  expect(h.master().value).toBe(0);
  h.gesture('click');
  await flush();
  expect(h.master().value).toBe(1);
  h.noGestures();
});

it('removes state, visibility and gesture listeners on dispose during pending resume', async () => {
  const h = setup();
  const old = deferred();
  h.context.resume.mockReturnValueOnce(old.promise);
  h.gesture();
  h.player.dispose();
  h.context.changeState('running');
  old.resolve();
  await flush();
  expect(h.master().setTargetAtTime).not.toHaveBeenCalled();
  expect(h.removeState).toHaveBeenCalledWith('statechange', expect.any(Function));
  expect(h.removeVisibility).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  h.noGestures();
  expect(h.context.close).toHaveBeenCalledOnce();
});

it('ignores a pending resume rejection after statechange automatically restores running', async () => {
  const h = setup();
  const old = deferred();
  h.context.resume.mockReturnValueOnce(old.promise);
  h.gesture();
  h.context.changeState('interrupted');
  h.context.changeState('running');
  expect(h.master().value).toBe(1);
  const calls = h.master().setTargetAtTime.mock.calls.length;
  old.reject(new Error('Interrupted resume finished late'));
  await flush();
  expect(h.master().value).toBe(1);
  expect(h.master().setTargetAtTime).toHaveBeenCalledTimes(calls);
  h.noGestures();
});
