// The sounds themselves, made on the fly with the browser's audio engine
// (Web Audio), so there are no sound files to download and they work offline.
//
// iPhones: the audio session is set to "ambient", which means the ring/silent
// switch mutes it (like game sounds should) and it mixes with your music
// instead of stopping it. (Safari 17+; older phones just play normally.)
import type { SoundName } from './cues';

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

let context: AudioContext | null = null;
let master: GainNode | null = null;

function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!context) {
    try {
      const nav = navigator as AudioSessionNavigator;
      if (nav.audioSession) nav.audioSession.type = 'ambient';
    } catch {
      // Not supported: fine.
    }
    context = new AudioContext();
    master = context.createGain();
    master.connect(context.destination);
  }
  // Browsers start audio paused until you tap something; every sound here follows a tap.
  if (context.state === 'suspended') void context.resume();
  return { ctx: context, out: master! };
}

/** A short burst of filtered noise: the swish of a card. */
function noise(ctx: AudioContext, out: AudioNode, at: number, length: number, freq: number, level: number) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 0.9;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  src.connect(filter).connect(gain).connect(out);
  src.start(at);
  src.stop(at + length + 0.02);
}

/** A plain tone that fades out: chips and the win jingle. */
function tone(
  ctx: AudioContext,
  out: AudioNode,
  at: number,
  freq: number,
  length: number,
  level: number,
  type: OscillatorType = 'triangle',
) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

const NOTE = { C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5, E6: 1318.5 };

/** Play one sound now at this volume (0-1). */
export function playSound(sound: SoundName, volume: number): void {
  if (volume <= 0) return;
  const a = audio();
  if (!a) return;
  const { ctx, out } = a;
  out.gain.value = volume;
  const t = ctx.currentTime + 0.005;
  switch (sound) {
    case 'deal':
      noise(ctx, out, t, 0.09, 3200, 0.5);
      break;
    case 'flip':
      noise(ctx, out, t, 0.05, 2400, 0.45);
      noise(ctx, out, t + 0.07, 0.06, 4200, 0.35);
      break;
    case 'chip':
      tone(ctx, out, t, 2600, 0.07, 0.18, 'sine');
      tone(ctx, out, t + 0.05, 3400, 0.06, 0.14, 'sine');
      tone(ctx, out, t + 0.1, 2900, 0.05, 0.1, 'sine');
      break;
    case 'win':
      [NOTE.C5, NOTE.E5, NOTE.G5].forEach((f, i) => tone(ctx, out, t + i * 0.09, f, 0.25, 0.22));
      break;
    case 'blackjack':
      [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6].forEach((f, i) =>
        tone(ctx, out, t + i * 0.08, f, i === 4 ? 0.6 : 0.28, 0.22),
      );
      break;
  }
}

/** A short vibration, where the phone allows it (Android; iPhones don't let websites vibrate). */
export function vibrate(pattern: number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Not allowed here.
  }
}
