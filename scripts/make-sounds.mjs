// Generates Waqt's built-in sounds (assets/sounds/*.wav) from scratch, so they're our own
// work under the project's MIT licence: no third-party audio, no attribution needed.
//
//   node scripts/make-sounds.mjs
//
// start.wav  — the "notification" start tone: two soft bell notes going up.
// end.wav    — the end (closing) tone: three warmer notes going down. Clearly different from start.
// chime.wav  — mosque-mode and Jumu'ah reminders: one small bell strike.
//
// Also writes the 8-bit theme's chiptune versions to assets/themes/8bit/sounds/.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 44_100;
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "sounds");

/**
 * One struck note: a few partials (frequency ratio, loudness, how fast it fades),
 * a short attack so it doesn't click, then an exponential decay.
 */
function note(buf, startSec, freq, partials, { attack = 0.008, gain = 1 } = {}) {
  const start = Math.round(startSec * RATE);
  for (let i = start; i < buf.length; i++) {
    const t = (i - start) / RATE;
    const env = Math.min(1, t / attack);
    let v = 0;
    for (const [ratio, amp, decay] of partials) v += amp * Math.exp(-t / decay) * Math.sin(2 * Math.PI * freq * ratio * t);
    buf[i] += gain * env * v;
  }
}

/** Scale to a comfortable peak, fade the last 50 ms, and encode as 16-bit mono WAV. */
function wav(buf, peak = 0.5) {
  const max = buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  const fade = Math.round(0.05 * RATE);
  const data = Buffer.alloc(buf.length * 2);
  for (let i = 0; i < buf.length; i++) {
    const tail = Math.min(1, (buf.length - 1 - i) / fade);
    const s = Math.max(-1, Math.min(1, (buf[i] / max) * peak * tail));
    data.writeInt16LE(Math.round(s * 32767), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); // fmt chunk size
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28); // bytes per second
  h.writeUInt16LE(2, 32); // block align
  h.writeUInt16LE(16, 34); // bits per sample
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const seconds = (s) => new Float64Array(Math.round(s * RATE));

// Bright, soft bell: fundamental plus quiet octave and twelfth.
const bell = [
  [1, 1, 0.55],
  [2, 0.22, 0.3],
  [3, 0.06, 0.18],
];
// Warmer, rounder: mostly fundamental, shorter ring.
const warm = [
  [1, 1, 0.42],
  [2, 0.12, 0.25],
];
// Small bell: inharmonic partials (like a real bell), higher ones fading faster.
const smallBell = [
  [1, 1, 0.9],
  [2.76, 0.42, 0.45],
  [5.4, 0.2, 0.22],
  [8.93, 0.08, 0.12],
];

const sounds = {
  start: () => {
    const b = seconds(1.6);
    note(b, 0, 783.99, bell); // G5
    note(b, 0.18, 1046.5, bell); // C6
    return b;
  },
  end: () => {
    const b = seconds(1.9);
    note(b, 0, 659.25, warm); // E5
    note(b, 0.22, 523.25, warm); // C5
    note(b, 0.44, 440, warm); // A4
    return b;
  },
  chime: () => {
    const b = seconds(2.4);
    note(b, 0, 880, smallBell, { attack: 0.004 }); // A5
    return b;
  },
};

/**
 * A chiptune note for the 8-bit theme: a square-ish wave (25% duty, like old consoles),
 * softened with a little low-pass smoothing, a fast attack and a short decay.
 */
function chip(buf, startSec, freq, lengthSec, { duty = 0.25, decay = 0.25 } = {}) {
  const start = Math.round(startSec * RATE);
  const end = Math.min(buf.length, start + Math.round(lengthSec * RATE));
  let smooth = 0;
  for (let i = start; i < end; i++) {
    const t = (i - start) / RATE;
    const phase = (freq * t) % 1;
    const raw = phase < duty ? 1 : -1;
    smooth += (raw - smooth) * 0.35; // takes the harsh edge off
    const env = Math.min(1, t / 0.004) * Math.exp(-t / decay) * Math.min(1, (end - i) / (0.01 * RATE));
    buf[i] += smooth * env;
  }
}

const chipSounds = {
  // Quick rising arpeggio C5-E5-G5-C6.
  start: () => {
    const b = seconds(0.6);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => chip(b, i * 0.07, f, i === 3 ? 0.3 : 0.07));
    return b;
  },
  // Falling G4-E4-C4, lower and slower: clearly the "ending" sound.
  end: () => {
    const b = seconds(0.8);
    [392, 329.63, 261.63].forEach((f, i) => chip(b, i * 0.12, f, i === 2 ? 0.4 : 0.12, { duty: 0.5, decay: 0.35 }));
    return b;
  },
  // Two bright blips, a step apart.
  chime: () => {
    const b = seconds(0.6);
    chip(b, 0, 987.77, 0.08, { duty: 0.125 });
    chip(b, 0.08, 1318.5, 0.4, { duty: 0.125, decay: 0.2 });
    return b;
  },
};

const outputs = [
  [OUT, sounds],
  [join(OUT, "..", "themes", "8bit", "sounds"), chipSounds],
];
for (const [dir, set] of outputs) {
  mkdirSync(dir, { recursive: true });
  for (const [name, make] of Object.entries(set)) {
    const file = join(dir, `${name}.wav`);
    writeFileSync(file, wav(make()));
    console.log(`wrote ${file}`);
  }
}
