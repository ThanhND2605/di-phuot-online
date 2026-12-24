import {
  soundBus,
  worldMix,
  type SoundEffect,
  type SoundScene,
  type WorldMix,
} from '@phuot/shared';
import { soundSettings, type SoundSettingsStore } from './sound-settings';
import type { SoundFile } from './sound-files';

type PlaceLoop = 'cicada' | 'river' | 'cricket';
type PlaceCall = 'rooster' | 'khen';
interface BufferVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  mix?: PlaceLoop | PlaceCall;
}

type ChannelMix = 'engineGain' | 'wind' | 'rain' | 'brake' | 'gravel';
interface Channel {
  source: OscillatorNode | AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  mix: ChannelMix;
  level: number;
}

interface AudioOptions {
  createContext?: () => AudioContext;
  gestures?: EventTarget;
  visibility?: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>;
  settings?: SoundSettingsStore;
  fetch?: typeof fetch;
  random?: () => number;
}

const UPDATE_MS = 100;
// Khèn solo: lên nhanh để nốt trúng nghe rõ, xuống chậm hơn cho êm, tắt hẳn thì nhanh hơn thế.
const SOLO_ATTACK_S = 0.04;
const SOLO_RELEASE_S = 0.25;
const SOLO_CUT_S = 0.06;
const FADE_S = 0.08;
const GESTURES = ['pointerdown', 'keydown', 'pointerup', 'touchend', 'click'] as const;

// Trò khèn nằm trong HUD, không giữ được đối tượng của World; chỉ một WorldAudio sống tại một lúc.
let activeAudio: WorldAudio | undefined;

/** Nâng độ lớn của khèn nền khi chơi trò Thổi khèn; null trả về trạng thái nền. Không bao giờ ném lỗi. */
export function setKhenSolo(level: number | null): void {
  activeAudio?.setKhenSolo(level);
}

function claimActive(audio: WorldAudio): void {
  activeAudio = audio;
}

export class WorldAudio {
  private context: AudioContext | undefined;
  private world: GainNode | undefined;
  private master: GainNode | undefined;
  private effects: GainNode | undefined;
  private readonly buffers = new Map<SoundFile, AudioBuffer>();
  private readonly loops: BufferVoice[] = [];
  private readonly voices = new Set<BufferVoice>();
  private readonly nextCall = new Map<PlaceCall, number>();
  private readonly loading = new AbortController();
  private loadStarted = false;
  private mix: WorldMix | undefined;
  private readonly fetchFile: typeof fetch;
  private readonly random: () => number;
  private readonly channels: Channel[] = [];
  private disposed = false;
  private solo: number | null = null;
  private soloLevel = 0;
  private soloVoice: BufferVoice | undefined;
  private unlocked = false;
  private activation = 0;
  private lastUpdateMs = -Infinity;
  private readonly gestures: EventTarget;
  private readonly visibility: NonNullable<AudioOptions['visibility']>;
  private readonly settings: SoundSettingsStore;
  private readonly createContext: () => AudioContext;
  private readonly unsubscribe: () => void;
  private readonly readScene: () => SoundScene | null;

  constructor(readScene: () => SoundScene | null, options: AudioOptions = {}) {
    this.readScene = readScene;
    this.gestures = options.gestures ?? window;
    this.visibility = options.visibility ?? document;
    this.settings = options.settings ?? soundSettings;
    this.createContext = options.createContext ?? (() => new AudioContext());
    this.fetchFile = options.fetch ?? ((...args) => fetch(...args));
    this.random = options.random ?? Math.random;
    this.listenForGesture();
    this.visibility.addEventListener('visibilitychange', this.onVisibility);
    this.unsubscribe = this.settings.subscribe(this.applySettings);
    claimActive(this);
  }

  private listenForGesture(): void {
    for (const type of GESTURES) this.gestures.addEventListener(type, this.onGesture, true);
  }

  private removeGestures(): void {
    for (const type of GESTURES) this.gestures.removeEventListener(type, this.onGesture, true);
  }

  private onGesture = (): void => {
    void this.activate(true);
  };

  private restoreRunning(context: AudioContext): void {
    if (this.disposed || this.visibility.hidden || context !== this.context) return;
    if (context.state !== 'running') {
      this.master?.gain.setValueAtTime(0, context.currentTime);
      this.listenForGesture();
      return;
    }
    // Automatic recovery also supersedes pending resume promises.
    ++this.activation;
    this.unlocked = true;
    this.removeGestures();
    if (!this.loadStarted) {
      this.loadStarted = true;
      void this.loadSounds(context);
    }
    this.master?.gain.setTargetAtTime(1, context.currentTime, FADE_S);
    this.update();
  }

  private async activate(fromGesture: boolean): Promise<void> {
    if (this.disposed || this.visibility.hidden) return;
    if (!fromGesture && !this.unlocked) return;
    // Each gesture can retry a pending Safari resume; only the newest result may act.
    const activation = ++this.activation;
    try {
      if (!this.context) {
        // Construct inside the capture listener so even the start button can unlock audio.
        this.context = this.createContext();
        try {
          this.createGraph(this.context);
          this.context.addEventListener?.('statechange', this.onStateChange);
        } catch {
          this.releaseContext();
          return;
        }
      }
      const context = this.context;
      if (context.state !== 'running') await context.resume();
      if (activation !== this.activation) return;
      this.restoreRunning(context);
    } catch {
      // Autoplay can reject again after a tab switch; the next gesture can retry.
      if (!this.disposed && activation === this.activation) {
        this.master?.gain.setValueAtTime(0, this.context?.currentTime ?? 0);
        this.listenForGesture();
      }
    }
  }

  private onStateChange = (): void => {
    const context = this.context;
    if (this.disposed || !context) return;
    if (this.visibility.hidden) {
      this.master?.gain.setValueAtTime(0, context.currentTime);
      return;
    }
    // Compare only with running: Safari can also report interrupted, even when
    // the installed DOM types do not include that state.
    this.restoreRunning(context);
  };

  private onVisibility = (): void => {
    const context = this.context;
    if (this.disposed || !context) return;
    if (this.visibility.hidden) {
      ++this.activation;
      // Also gate the output immediately while the browser asynchronously suspends its clock.
      this.master?.gain.setValueAtTime(0, context.currentTime);
      for (const voice of this.voices) this.stopVoice(voice);
      this.listenForGesture();
      try {
        void context.suspend().catch(() => {});
      } catch {
        // A device/context failure must never interrupt the game.
      }
    } else {
      void this.activate(false);
    }
  };

  private createGraph(context: AudioContext): void {
    this.master = context.createGain();
    this.master.gain.value = 0;
    this.master.connect(context.destination);
    this.world = context.createGain();
    this.world.gain.value = this.settings.getSnapshot().world;
    this.world.connect(this.master);

    const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = noise.getChannelData(0);
    // Generate only at graph creation; every noise channel shares this looping buffer.
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    const engine = context.createOscillator();
    engine.type = 'sawtooth';
    this.addChannel(context, engine, 'engineGain', 0.32, 'lowpass', 260, 0.45);
    this.addNoise(context, noise, 'wind', 0.16, 'lowpass', 420, 0.5);
    this.addNoise(context, noise, 'rain', 0.18, 'highpass', 1700, 0.5);
    this.addNoise(context, noise, 'gravel', 0.18, 'bandpass', 850, 1.2);
    this.addNoise(context, noise, 'brake', 0.1, 'bandpass', 2600, 2.5);
  }

  private addNoise(
    context: AudioContext,
    buffer: AudioBuffer,
    mix: ChannelMix,
    level: number,
    type: BiquadFilterType,
    frequency: number,
    q: number,
  ): void {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    this.addChannel(context, source, mix, level, type, frequency, q);
  }

  private addChannel(
    context: AudioContext,
    source: Channel['source'],
    mix: ChannelMix,
    level: number,
    type: BiquadFilterType,
    frequency: number,
    q: number,
  ): void {
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.world!);
    this.channels.push({ source, filter, gain, mix, level });
    source.start();
  }

  private applySettings = (): void => {
    if (this.disposed || !this.context) return;
    // Buses react immediately, independently of the scene's 10 Hz budget.
    this.world?.gain.setTargetAtTime(
      this.settings.getSnapshot().world,
      this.context.currentTime,
      0.05,
    );
    this.effects?.gain.setTargetAtTime(
      this.settings.getSnapshot().effects,
      this.context.currentTime,
      0.05,
    );
  };

  private async loadSounds(context: AudioContext): Promise<void> {
    try {
      // URL module (including inline data URLs) and all binary work wait for unlock.
      const { soundFiles } = await import('./sound-files');
      if (this.disposed) return;
      await Promise.all(
        (Object.keys(soundFiles) as SoundFile[]).map(async (name) => {
          try {
            const response = await this.fetchFile(soundFiles[name], {
              signal: this.loading.signal,
            });
            if (!response.ok || this.disposed) return;
            const bytes = await response.arrayBuffer();
            if (this.disposed) return;
            const buffer = await context.decodeAudioData(bytes);
            if (this.disposed || this.context !== context) return;
            this.buffers.set(name, buffer);
            if (name === 'cicada' || name === 'river' || name === 'cricket') {
              const voice = this.bufferVoice(context, buffer, this.world!, name);
              voice.source.loop = true;
              this.loops.push(voice);
              try {
                voice.source.start();
              } catch {
                this.loops.splice(this.loops.indexOf(voice), 1);
                this.releaseVoice(voice);
              }
            } else if (name === 'rooster' || name === 'khen') {
              this.scheduleCall(name, context.currentTime);
            }
          } catch {
            // Each failed fetch/decode is isolated; never queue a missed effect.
          }
        }),
      );
    } catch {
      // An unavailable asset chunk must leave procedural channels operational.
    }
  }

  private bufferVoice(
    context: AudioContext,
    buffer: AudioBuffer,
    bus: GainNode,
    mix?: BufferVoice['mix'],
    level = 1,
  ): BufferVoice {
    const source = context.createBufferSource();
    const gain = context.createGain();
    try {
      source.buffer = buffer;
      gain.gain.value = mix ? (this.mix?.[mix] ?? 0) : level;
      source.connect(gain);
      gain.connect(bus);
      return { source, gain, mix };
    } catch (error) {
      source.disconnect();
      gain.disconnect();
      throw error;
    }
  }

  private scheduleCall(name: PlaceCall, time: number): void {
    const minimum = name === 'rooster' ? 15 : 45;
    const span = name === 'rooster' ? 20 : 75;
    this.nextCall.set(name, time + minimum + this.random() * span);
  }

  private startVoice(
    buffer: AudioBuffer,
    bus: GainNode,
    mix?: PlaceCall,
    level = 1,
  ): BufferVoice | undefined {
    if (this.voices.size >= 8 || !this.context) return undefined;
    const voice = this.bufferVoice(this.context, buffer, bus, mix, level);
    this.voices.add(voice);
    voice.source.onended = () => this.releaseVoice(voice);
    try {
      voice.source.start();
    } catch {
      this.releaseVoice(voice);
      return undefined;
    }
    return voice;
  }

  setKhenSolo(level: number | null): void {
    try {
      this.solo =
        level === null || !Number.isFinite(level) ? null : Math.min(1, Math.max(0, level));
      this.syncSolo();
    } catch {
      // Âm thanh chỉ là phần thêm: lỗi ở đây không được làm hỏng ván chơi.
    }
  }

  // Dùng lại buffer khen.mp3 đã nạp cho lớp nền; giọng solo không theo worldMix vì khi mở
  // menu/trò chơi cảnh âm thanh là null và mọi lớp nền đã về 0.
  private syncSolo(): void {
    const context = this.context;
    const ready =
      this.solo !== null &&
      !this.disposed &&
      this.unlocked &&
      !this.visibility.hidden &&
      context !== undefined &&
      context.state === 'running';
    if (!ready) {
      this.fadeOutSolo();
      return;
    }
    let voice = this.soloVoice;
    if (!voice) {
      const buffer = this.buffers.get('khen');
      // Chưa nạp xong thì update() sẽ thử lại.
      if (!buffer || !this.world) return;
      voice = this.startVoice(buffer, this.world, undefined, 0);
      if (!voice) return;
      voice.source.loop = true;
      this.soloVoice = voice;
      this.soloLevel = 0;
    }
    const target = this.solo!;
    if (target === this.soloLevel) return;
    const constant =
      target === 0 ? SOLO_CUT_S : target > this.soloLevel ? SOLO_ATTACK_S : SOLO_RELEASE_S;
    voice.gain.gain.setTargetAtTime(target, context!.currentTime, constant);
    this.soloLevel = target;
  }

  private fadeOutSolo(): void {
    const voice = this.soloVoice;
    this.soloVoice = undefined;
    this.soloLevel = 0;
    const context = this.context;
    if (!voice || !context) return;
    // Giảm về 0 rồi mới dừng để không bị tiếng "tách"; onended sẽ giải phóng giọng.
    voice.gain.gain.setTargetAtTime(0, context.currentTime, SOLO_CUT_S);
    try {
      voice.source.stop(context.currentTime + SOLO_CUT_S * 6);
    } catch {
      this.stopVoice(voice);
    }
  }

  private releaseVoice(voice: BufferVoice): void {
    if (voice === this.soloVoice) this.soloVoice = undefined;
    this.voices.delete(voice);
    voice.source.onended = null;
    voice.source.disconnect();
    voice.gain.disconnect();
  }

  private stopVoice(voice: BufferVoice): void {
    try {
      voice.source.stop();
    } catch {
      // start() may have failed, or the voice may already have ended.
    }
    this.releaseVoice(voice);
  }

  playEffect(effect: SoundEffect, gain = 1): void {
    try {
      const context = this.context;
      const buffer = this.buffers.get(effect);
      if (
        this.disposed ||
        !this.unlocked ||
        this.visibility.hidden ||
        !context ||
        context.state !== 'running' ||
        !buffer ||
        !Number.isFinite(gain) ||
        gain <= 0 ||
        this.voices.size >= 8
      )
        return;
      let bus = this.world;
      if (soundBus(effect) === 'effects') {
        if (!this.effects) {
          this.effects = context.createGain();
          this.effects.gain.value = this.settings.getSnapshot().effects;
          this.effects.connect(this.master!);
        }
        bus = this.effects;
      }
      if (bus) this.startVoice(buffer, bus, undefined, Math.min(1, gain));
    } catch {
      // Sound is best effort, including failures during node creation/start.
    }
  }

  update(nowMs = performance.now()): void {
    const context = this.context;
    if (this.disposed || !this.unlocked || !context || this.visibility.hidden) return;
    // Chạy trước nhịp 10 Hz: giọng solo phải bắt đầu ngay khi buffer nạp xong hoặc tab hiện lại.
    this.syncSolo();
    if (nowMs - this.lastUpdateMs < UPDATE_MS) return;
    this.lastUpdateMs = nowMs;
    let mix: WorldMix | undefined;
    try {
      const scene = this.readScene();
      if (scene) mix = worldMix(scene);
    } catch {
      // Invalid transient simulation values should silence this tick, never break rendering.
    }
    this.mix = mix;
    for (const voice of [...this.loops, ...this.voices]) {
      if (voice.mix)
        voice.gain.gain.setTargetAtTime(mix?.[voice.mix] ?? 0, context.currentTime, FADE_S);
    }
    for (const [name, due] of this.nextCall) {
      if (context.currentTime < due) continue;
      this.scheduleCall(name, context.currentTime);
      const buffer = this.buffers.get(name);
      if ((mix?.[name] ?? 0) > 0 && buffer && context.state === 'running') {
        try {
          this.startVoice(buffer, this.world!, name);
        } catch {
          // A failed intermittent call must not interrupt the simulation frame.
        }
      }
    }
    for (const channel of this.channels) {
      channel.gain.gain.setTargetAtTime(
        (mix?.[channel.mix] ?? 0) * channel.level,
        context.currentTime,
        FADE_S,
      );
      if (channel.mix === 'engineGain' && mix) {
        const oscillator = channel.source as OscillatorNode;
        // A low fundamental and a gentle low-pass keep the small single-cylinder engine mellow.
        oscillator.frequency.setTargetAtTime(24 + mix.engineRpm * 90, context.currentTime, 0.12);
        channel.filter.frequency.setTargetAtTime(
          220 + mix.engineRpm * 240,
          context.currentTime,
          0.12,
        );
      }
    }
  }

  private releaseContext(): void {
    for (const voice of [...this.loops, ...this.voices]) this.stopVoice(voice);
    this.loops.length = 0;
    this.buffers.clear();
    this.nextCall.clear();
    for (const { source, filter, gain } of this.channels) {
      try {
        source.stop();
      } catch {
        // Partial graph construction may fail before start().
      }
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    }
    this.channels.length = 0;
    this.world?.disconnect();
    this.effects?.disconnect();
    this.master?.disconnect();
    const context = this.context;
    context?.removeEventListener?.('statechange', this.onStateChange);
    this.context = undefined;
    this.world = this.master = this.effects = undefined;
    try {
      void context?.close().catch(() => {});
    } catch {
      // Closing an already failed audio device is best effort.
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (activeAudio === this) activeAudio = undefined;
    ++this.activation;
    this.loading.abort();
    this.removeGestures();
    this.visibility.removeEventListener('visibilitychange', this.onVisibility);
    this.unsubscribe();
    this.releaseContext();
  }
}
