/** Original procedural audio, dedicated to CC0-1.0. No samples or existing tunes.
 * Run: FFMPEG=/path/to/ffmpeg FFPROBE=/path/to/ffprobe node scripts/generate-world-audio.ts
 * Requires FFmpeg with libmp3lame. Refuses to overwrite any destination file.
 * Delete/move ONLY these generated files explicitly before regenerating.
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const ffprobe = process.env.FFPROBE ?? 'ffprobe';
const output =
  process.env.AUDIO_OUTPUT_DIR ??
  fileURLToPath(new URL('../apps/web/public/assets/audio/', import.meta.url));
const rate = 44_100;
const tau = 2 * Math.PI;
const definitions = [
  { name: 'cicada', seconds: 8, loop: true },
  { name: 'river', seconds: 8, loop: true },
  { name: 'cricket', seconds: 8, loop: true },
  { name: 'rooster', seconds: 2.4, loop: false },
  { name: 'khen', seconds: 8, loop: false },
  { name: 'crash', seconds: 0.8, loop: false },
  { name: 'refuel', seconds: 1.6, loop: false },
  { name: 'stamp', seconds: 0.35, loop: false },
  { name: 'quest', seconds: 1.2, loop: false },
  { name: 'photo', seconds: 0.3, loop: false },
  { name: 'horn', seconds: 0.22, loop: false },
] as const;
type SoundName = (typeof definitions)[number]['name'];

function run(executable: string, args: string[], input?: Buffer) {
  const result = spawnSync(executable, args, { input, maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.toString());
  return result;
}

function loudness(args: string[], seconds: number) {
  const result = run(ffmpeg, [
    '-hide_banner',
    ...args,
    '-af',
    `${seconds < 3 ? `aloop=loop=7:size=${Math.round(seconds * rate)},` : ''}loudnorm=I=-24:TP=-3:LRA=11:print_format=json`,
    '-f',
    'null',
    '-',
  ]);
  const json = result.stderr.toString().match(/\{\s*"input_i"[\s\S]*?\}/)?.[0];
  if (!json) throw new Error('FFmpeg did not return loudness measurements');
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null) throw new Error('Invalid loudness result');
  const fields = parsed as Record<string, unknown>;
  const integrated = Number(fields.input_i);
  const truePeak = Number(fields.input_tp);
  if (!Number.isFinite(integrated) || !Number.isFinite(truePeak)) {
    throw new Error('Non-finite loudness measurement');
  }
  return { integrated, truePeak };
}

function synthesize(name: SoundName, seconds: number, loop: boolean): Buffer {
  const count = Math.round(seconds * rate);
  const overlap = loop ? Math.round(rate * 0.25) : 0;
  const samples = new Float64Array(count + overlap);
  // Fixed deterministic noise seed, separate for every original design.
  let seed = 1729 + definitions.findIndex((entry) => entry.name === name);
  let low = 0;
  let medium = 0;
  let phase = 0;
  const tone = (frequency: number, time: number) => Math.sin(tau * frequency * time);
  const reed = (frequency: number, time: number) =>
    tone(frequency, time) + 0.28 * tone(frequency * 2, time) + 0.1 * tone(frequency * 3, time);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = (seed / 2 ** 32) * 2 - 1;
    low += 0.035 * (noise - low);
    medium += 0.23 * (noise - medium);
    let value = 0;
    switch (name) {
      case 'cicada':
        value =
          (0.7 * tone(3600, t) + 0.2 * tone(4275, t) + 0.2 * (noise - medium)) *
          (0.6 + 0.4 * tone(43, t)) *
          (0.7 + 0.3 * tone(0.5, t));
        break;
      case 'river':
        value = 3 * low + 0.6 * medium + 0.05 * tone(480 + 40 * tone(2, t), t);
        value *= 0.8 + 0.12 * tone(0.375, t) + 0.08 * tone(1.125, t);
        break;
      case 'cricket': {
        const beat = t % 0.5;
        const pulse = beat < 0.18 ? Math.sin((Math.PI * beat) / 0.18) ** 2 : 0;
        value = pulse * (0.6 + 0.4 * tone(36, t)) * tone(4100, t) + 0.02 * low;
        break;
      }
      case 'rooster': {
        // Four breathy rising/falling syllables, an imitation rather than a recording.
        const syllable = Math.floor(t / 0.6);
        const u = (t % 0.6) / 0.6;
        const base = [590, 750, 680, 530][Math.min(3, syllable)]!;
        phase += (tau * (base + 75 * Math.sin(Math.PI * u))) / rate;
        value =
          Math.sin(Math.PI * u) ** 1.5 *
          (Math.sin(phase) + 0.35 * Math.sin(2 * phase) + 0.12 * medium);
        break;
      }
      case 'khen': {
        // Newly composed gentle pentatonic phrase; NOT a traditional Hmong melody.
        const notes = [293.6648, 329.6276, 391.9954, 329.6276, 440, 391.9954, 329.6276, 293.6648];
        const note = Math.min(7, Math.floor(t));
        const u = t % 1;
        const envelope = Math.min(1, u / 0.12, (1 - u) / 0.18);
        phase += (tau * notes[note]! * (1 + 0.002 * tone(4.5, t))) / rate;
        value =
          0.6 * envelope * (Math.sin(phase) + 0.25 * Math.sin(phase * 2)) +
          0.15 * reed(146.8324, t) +
          0.05 * low;
        break;
      }
      case 'crash':
        value = (1.4 * medium + 0.6 * low + 0.2 * tone(90, t)) * Math.exp(-7 * t);
        break;
      case 'refuel':
        value = 2 * low * (0.7 + 0.3 * tone(6, t)) + 0.12 * tone(180, t);
        break;
      case 'stamp':
        value = (1.6 * low + 0.6 * tone(130, t)) * Math.exp(-24 * t);
        break;
      case 'quest': {
        const note = Math.min(2, Math.floor(t / 0.4));
        const u = t % 0.4;
        value =
          reed([523.2511, 659.2551, 783.9909][note]!, t) *
          Math.exp(-5 * u) *
          Math.min(1, u / 0.012);
        break;
      }
      case 'photo':
        value = medium * (Math.exp(-65 * t) + 0.7 * Math.exp(-80 * Math.abs(t - 0.11)));
        break;
      case 'horn':
        // Small rounded motorcycle beep, no bright sawtooth or high harmonics.
        value = tone(440, t) + 0.2 * tone(550, t);
        break;
    }
    const edge = loop ? 1 : Math.min(1, t / 0.015, Math.max(0, (seconds - t) / 0.06));
    samples[i] = value * edge;
  }
  // Wrap the end into the first 250 ms. The boundary follows adjacent source
  // samples; raised-cosine weights preserve both value and slope at the join.
  for (let i = 0; i < overlap; i++) {
    const weight = 0.5 - 0.5 * Math.cos((Math.PI * i) / overlap);
    samples[i] = samples[count + i]! * (1 - weight) + samples[i]! * weight;
  }
  const pcm = Buffer.alloc(count * 4);
  for (let i = 0; i < count; i++) pcm.writeFloatLE(samples[i]!, i * 4);
  return pcm;
}

// Preflight all destinations before creating anything, including on reruns.
for (const entry of definitions) {
  if (existsSync(join(output, `${entry.name}.mp3`))) {
    throw new Error(`Refusing to overwrite ${entry.name}.mp3; move the generated files first`);
  }
}
mkdirSync(output, { recursive: true });
const temporaryDir = mkdtempSync(join(tmpdir(), 'phuot-t35-'));
let total = 0;
for (const entry of definitions) {
  const pcm = synthesize(entry.name, entry.seconds, entry.loop);
  const temporary = join(temporaryDir, `${entry.name}.f32`);
  writeFileSync(temporary, pcm, { flag: 'wx' });
  const rawArgs = ['-f', 'f32le', '-ar', String(rate), '-ac', '1', '-i', temporary];
  const measured = loudness(rawArgs, entry.seconds);
  // Static gain only: no compressor pumping or filter transient at loop edges.
  const gain = Math.min(-24 - measured.integrated, -4 - measured.truePeak);
  const destination = join(output, `${entry.name}.mp3`);
  run(ffmpeg, [
    '-v',
    'error',
    '-n',
    ...rawArgs,
    '-af',
    `volume=${gain}dB`,
    '-ar',
    String(rate),
    '-ac',
    '1',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '64k',
    '-write_xing',
    '1',
    '-map_metadata',
    '-1',
    destination,
  ]);
  // Probe actual encoded file, then decode and validate gapless sample count,
  // finite samples, peak, loudness and loop joins. No source downloads are used.
  const probe = run(ffprobe, [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_name,channels,sample_rate',
    '-of',
    'json',
    destination,
  ]);
  const metadata = probe.stdout.toString();
  if (!metadata.includes('"mp3"') || !metadata.includes('"channels": 1')) throw new Error(metadata);
  const decoded = run(ffmpeg, [
    '-v',
    'error',
    '-i',
    destination,
    '-f',
    'f32le',
    '-ac',
    '1',
    '-ar',
    String(rate),
    '-',
  ]).stdout;
  if (decoded.length !== pcm.length) throw new Error(`${entry.name}: gapless length mismatch`);
  let peak = 0;
  let stepPower = 0;
  let previous = decoded.readFloatLE(0);
  for (let i = 0; i < decoded.length; i += 4) {
    const sample = decoded.readFloatLE(i);
    if (!Number.isFinite(sample)) throw new Error('Non-finite sample');
    peak = Math.max(peak, Math.abs(sample));
    stepPower += (sample - previous) ** 2;
    previous = sample;
  }
  const peakDb = 20 * Math.log10(peak);
  const finalLoudness = loudness(['-i', destination], entry.seconds);
  const bytes = statSync(destination).size;
  total += bytes;
  if (bytes > 200_000 || peakDb > -3 || finalLoudness.truePeak > -3)
    throw new Error('Size/peak limit exceeded');
  if (Math.abs(finalLoudness.integrated + 24) > 1.5)
    throw new Error(`${entry.name}: loudness mismatch`);
  let seam = '';
  if (entry.loop) {
    const joinStep = Math.abs(decoded.readFloatLE(0) - previous);
    const rmsStep = Math.sqrt(stepPower / (decoded.length / 4));
    if (joinStep > 4 * rmsStep) throw new Error(`${entry.name}: discontinuous loop`);
    seam = `; join=${joinStep.toFixed(6)}, stepRMS=${rmsStep.toFixed(6)}`;
  }
  unlinkSync(temporary);
  process.stdout.write(
    `${entry.name}\t${(decoded.length / 4 / rate).toFixed(3)} s\t${bytes} B\t${peakDb.toFixed(2)} dBFS\t${finalLoudness.integrated.toFixed(2)} LUFS\tTP ${finalLoudness.truePeak.toFixed(2)} dBTP${seam}\n`,
  );
}
rmdirSync(temporaryDir);
if (total > 1_000_000) throw new Error('Audio bundle exceeds 1 MB');
process.stdout.write(`TOTAL\t${total} B\n`);
