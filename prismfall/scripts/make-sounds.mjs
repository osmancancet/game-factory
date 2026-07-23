/**
 * Synthesises the sound effects as 16-bit PCM WAVs.
 *
 *   node scripts/make-sounds.mjs
 *
 * Generated rather than sourced, for the same reason the icon is: the game has
 * no licensing story for stock audio, and a handful of clean sine tones with a
 * fast decay is exactly what a match-3 wants.
 *
 * Everything is pinned to a C-major pentatonic scale. A pentatonic scale has no
 * semitone clashes, so the cascade ladder (match1..match6) can climb note by
 * note and every rung still sounds right against the one before it — which is
 * the whole point: a long chain should *sound* like a reward.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sfx');
const RATE = 44_100;

/* -------------------------------------------------------------------- wav */

function encodeWav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }

  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // format = PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);

  return Buffer.concat([header, data]);
}

/* ------------------------------------------------------------- synthesis */

/** MIDI note -> Hz. 69 = A4 = 440 Hz. */
const hz = (note) => 440 * 2 ** ((note - 69) / 12);

/** C major pentatonic from C5 upwards: C D E G A C. */
const C5 = 72;
const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16];

/**
 * One voice: a sine plus a quieter second harmonic, shaped by a fast attack and
 * an exponential decay. The harmonic is what stops it sounding like a test tone.
 */
function tone(samples, { start, duration, freq, gain = 0.5, decay = 6, harmonic = 0.25, detune = 0 }) {
  const attack = Math.min(0.006, duration * 0.2);
  const n = Math.floor(duration * RATE);
  const offset = Math.floor(start * RATE);

  for (let i = 0; i < n; i += 1) {
    const t = i / RATE;
    const env = t < attack ? t / attack : Math.exp(-decay * (t - attack));
    const phase = 2 * Math.PI * freq * t;
    const value =
      Math.sin(phase) + harmonic * Math.sin(2 * phase) + (detune ? 0.3 * Math.sin(phase * (1 + detune)) : 0);
    const at = offset + i;
    if (at < samples.length) samples[at] += value * env * gain;
  }
}

/** Filtered noise, for the crate/frost textures. */
function noise(samples, { start, duration, gain = 0.3, decay = 18 }) {
  const n = Math.floor(duration * RATE);
  const offset = Math.floor(start * RATE);
  let last = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / RATE;
    const env = Math.exp(-decay * t);
    // One-pole low-pass so it hisses rather than spits.
    last = last * 0.7 + (Math.random() * 2 - 1) * 0.3;
    const at = offset + i;
    if (at < samples.length) samples[at] += last * env * gain;
  }
}

const buffer = (seconds) => new Float32Array(Math.ceil(seconds * RATE));

/** Trims the tail and softens the very end so nothing clicks on stop. */
function finish(samples) {
  const fade = Math.floor(0.004 * RATE);
  for (let i = 0; i < fade; i += 1) {
    samples[samples.length - 1 - i] *= i / fade;
  }
  // Guard against the harmonic stacking past full scale.
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  if (peak > 0.98) for (let i = 0; i < samples.length; i += 1) samples[i] *= 0.98 / peak;
  return samples;
}

/* ----------------------------------------------------------------- voices */

const sounds = {};

// Selecting a gem: a soft, short blip.
sounds.select = () => {
  const s = buffer(0.09);
  tone(s, { start: 0, duration: 0.08, freq: hz(C5 + 7), gain: 0.28, decay: 30, harmonic: 0.1 });
  return finish(s);
};

// An illegal swap: a dull, low thud. Never harsh — the player made an honest guess.
sounds.reject = () => {
  const s = buffer(0.13);
  tone(s, { start: 0, duration: 0.11, freq: hz(C5 - 17), gain: 0.32, decay: 22, harmonic: 0.05 });
  return finish(s);
};

// The cascade ladder: match1 is the first clear, match6 a six-deep chain.
for (let step = 0; step < 6; step += 1) {
  sounds[`match${step + 1}`] = () => {
    const s = buffer(0.22);
    const root = C5 + PENTATONIC[step];
    tone(s, { start: 0, duration: 0.18, freq: hz(root), gain: 0.42, decay: 14 });
    tone(s, { start: 0.012, duration: 0.16, freq: hz(root + 12), gain: 0.16, decay: 16, harmonic: 0.1 });
    return finish(s);
  };
}

// A special is forged: a rising two-note flick.
sounds.special = () => {
  const s = buffer(0.3);
  tone(s, { start: 0, duration: 0.1, freq: hz(C5 + 4), gain: 0.36, decay: 16 });
  tone(s, { start: 0.06, duration: 0.22, freq: hz(C5 + 11), gain: 0.4, decay: 10, harmonic: 0.35 });
  return finish(s);
};

// A blast: noise burst plus a low body.
sounds.blast = () => {
  const s = buffer(0.34);
  noise(s, { start: 0, duration: 0.2, gain: 0.34, decay: 16 });
  tone(s, { start: 0, duration: 0.28, freq: hz(C5 - 24), gain: 0.4, decay: 11, harmonic: 0.4 });
  return finish(s);
};

// Coins.
sounds.coin = () => {
  const s = buffer(0.24);
  tone(s, { start: 0, duration: 0.08, freq: hz(C5 + 12), gain: 0.3, decay: 24, harmonic: 0.2 });
  tone(s, { start: 0.055, duration: 0.16, freq: hz(C5 + 16), gain: 0.32, decay: 16, harmonic: 0.2 });
  return finish(s);
};

// The level is won: an ascending arpeggio.
sounds.win = () => {
  const s = buffer(0.95);
  [0, 4, 7, 12, 16].forEach((semi, i) => {
    tone(s, {
      start: i * 0.075,
      duration: 0.5,
      freq: hz(C5 + semi),
      gain: 0.3,
      decay: 5,
      harmonic: 0.28,
    });
  });
  return finish(s);
};

// The level is lost: two notes falling, not a buzzer.
sounds.lose = () => {
  const s = buffer(0.7);
  tone(s, { start: 0, duration: 0.32, freq: hz(C5 - 3), gain: 0.34, decay: 6, harmonic: 0.2 });
  tone(s, { start: 0.19, duration: 0.44, freq: hz(C5 - 10), gain: 0.34, decay: 5, harmonic: 0.2 });
  return finish(s);
};

// The boss retaliates: a cold, descending shimmer.
sounds.freeze = () => {
  const s = buffer(0.4);
  noise(s, { start: 0, duration: 0.26, gain: 0.16, decay: 12 });
  tone(s, { start: 0, duration: 0.16, freq: hz(C5 + 19), gain: 0.22, decay: 18, harmonic: 0.5 });
  tone(s, { start: 0.09, duration: 0.28, freq: hz(C5 + 12), gain: 0.22, decay: 12, harmonic: 0.5 });
  return finish(s);
};

/* -------------------------------------------------------------------- run */

mkdirSync(OUT, { recursive: true });

let total = 0;
for (const [name, make] of Object.entries(sounds)) {
  const wav = encodeWav(make());
  writeFileSync(join(OUT, `${name}.wav`), wav);
  total += wav.length;
  console.log(`${name.padEnd(10)} ${(wav.length / 1024).toFixed(1).padStart(6)} KB`);
}
console.log(`\n${Object.keys(sounds).length} files, ${(total / 1024).toFixed(1)} KB total`);
