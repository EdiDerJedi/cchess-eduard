// sounds.js
//
// Töne beim Ziehen. Sie werden berechnet (Web Audio), es gibt keine Audiodateien.

import { store } from "../store/state.js";

let audioContext = null;
let noiseBuffer = null;

/** Startet die Audioausgabe beim ersten Ton. null, wenn Töne ausgeschaltet sind. */
function getAudio() {
  if (store.settings.sound === false) {
    return null;
  }
  try {
    audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === "suspended") {
      audioContext.resume();
    }

    if (!noiseBuffer) {
      noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate * 0.2, audioContext.sampleRate);
      const samples = noiseBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = Math.random() * 2 - 1;
      }
    }

    return audioContext;
  } catch {
    return null;
  }
}

/** Holzklopfen, wie eine Figur auf dem Brett. */
function knock({
  f: frequency = 330,
  vol: volume = 0.5,
  dur: duration = 0.055,
  bright: brightness = 1,
  when: delay = 0,
} = {}) {
  const audio = getAudio();

  if (!audio) {
    return;
  }
  const start = audio.currentTime + delay;
  const filter = audio.createBiquadFilter();

  filter.type = "lowpass";
  filter.frequency.value = 2600 * brightness;
  filter.Q.value = 0.4;
  filter.connect(audio.destination);

  for (const [pitch, level, length] of [
    [1, 1, duration],
    [2.32, 0.5, duration * 0.6],
    [4.1, 0.22 * brightness, duration * 0.35],
  ]) {
    const oscillator = audio.createOscillator();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency * pitch * 1.06, start);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * pitch, start + 0.012);
    const envelope = audio.createGain();

    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume * level, start + 0.002);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(envelope).connect(filter);
    oscillator.start(start);
    oscillator.stop(start + length + 0.01);
  }

  const noise = audio.createBufferSource();

  noise.buffer = noiseBuffer;
  const toneFilter = audio.createBiquadFilter();

  toneFilter.type = "bandpass";
  toneFilter.frequency.value = 1500 * brightness;
  toneFilter.Q.value = 0.8;
  const gain = audio.createGain();

  gain.gain.setValueAtTime(volume * 0.55, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.014);
  noise.connect(toneFilter).connect(gain).connect(filter);
  noise.start(start, Math.random() * 0.1);
  noise.stop(start + 0.02);
}

/** Einzelner Ton. */
function tone(frequency, delay, volume = 0.1, duration = 0, type = "sine") {
  const audio = getAudio();

  if (!audio) {
    return;
  }
  const start = audio.currentTime + duration;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();

  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + delay);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + delay);
}

/** Alle Töne der App. */
export const sounds = {
  move: () => knock({ f: 330, vol: 0.5 }),
  capture: () => {
    knock({ f: 420, vol: 0.6, dur: 0.04, bright: 1.5 });
    knock({ f: 250, vol: 0.55, dur: 0.07, when: 0.028 });
  },
  castle: () => {
    knock({ f: 330, vol: 0.45 });
    knock({ f: 290, vol: 0.5, when: 0.11 });
  },
  check: () => {
    knock({ f: 330, vol: 0.5 });
    knock({ f: 660, vol: 0.4, dur: 0.05, bright: 1.7, when: 0.07 });
  },
  good: () => {
    tone(659, 0.14, 0.11);
    tone(988, 0.3, 0.11, 0.11);
  },
  bad: () => {
    tone(196, 0.16, 0.1, 0, "triangle");
    tone(147, 0.26, 0.1, 0.12, "triangle");
  },
  done: () => {
    [523, 659, 784].forEach((frequency, index) => tone(frequency, 0.3, 0.09, index * 0.1));
  },
};
