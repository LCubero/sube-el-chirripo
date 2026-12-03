import { preference, remember } from './i18n.ts';
import type { Cue } from './cards.ts';
const key = 'chirripo-sound';

export function createSound() {
  let enabled = preference(key, 'off', 'on') === 'on';
  let audio: AudioContext | undefined;
  let volume: GainNode | undefined;

  return {
    get enabled() { return enabled; },
    toggle() {
      enabled = !enabled;
      remember(key, enabled ? 'on' : 'off');
      if (volume) volume.gain.value = enabled ? .13 : 0;
    },
    // Call only from an explicit user action, never from a network callback.
    unlock() {
      if (!enabled) return;
      try {
        if (!audio) {
          const context = new AudioContext();
          volume = context.createGain();
          volume.gain.value = .13;
          volume.connect(context.destination);
          audio = context;
        }
        if (audio.state === 'suspended') void audio.resume().catch(() => {});
      } catch { /* Audio is optional and must not interrupt the game. */ }
    },
    play(cue: Cue) {
      if (!enabled || !audio || !volume) return;
      const context = audio, output = volume, now = context.currentTime;
      try {
        const envelope = (start: number, duration: number, level: number) => {
          const gain = context.createGain();
          gain.gain.setValueAtTime(.001, start);
          gain.gain.exponentialRampToValueAtTime(level, start + .007);
          gain.gain.exponentialRampToValueAtTime(.001, start + duration);
          gain.connect(output);
          return gain;
        };
        const note = (hz: number, delay: number, duration: number, level: number, end = hz) => {
          const start = now + delay, osc = context.createOscillator();
          const gain = envelope(start, duration, level);
          osc.frequency.setValueAtTime(hz, start);
          osc.frequency.exponentialRampToValueAtTime(end, start + duration);
          osc.connect(gain);
          osc.onended = () => { osc.disconnect(); gain.disconnect(); };
          osc.start(start);
          osc.stop(start + duration);
        };
        if (cue === 'click') note(520, 0, .045, .36, 320);
        if (cue === 'dice') [0, .09, .2, .33].forEach((delay, i) => note(420 + i * 35, delay, .045, .32, 230));
        if (cue === 'summit') [392, 494, 587].forEach((hz, i) => note(hz, i * .045, .43, .22));
        if (cue === 'bird') { note(1140, 0, .14, .35, 1570); note(1440, .17, .19, .32, 950); }
        // Footsteps going up: two short rising taps.
        if (cue === 'step') [0, .11].forEach((delay, i) => note(330 + i * 110, delay, .09, .3, 420 + i * 120));
        // Camp: a soft, low settling tone.
        if (cue === 'rest') { note(262, 0, .32, .2, 220); note(330, .08, .3, .14, 262); }
        // Bonus card: a quick bright sparkle.
        if (cue === 'bonus') [784, 988, 1319].forEach((hz, i) => note(hz, i * .06, .16, .2));
        if (cue === 'shiny') {
          note(1140, 0, .14, .35, 1570); note(1440, .17, .19, .32, 950);
          [1568, 1976, 2349, 3136].forEach((hz, i) => note(hz, .4 + i * .06, .2, .16));
        }
        // Abandon: a slow descending pair.
        if (cue === 'abandon') { note(392, 0, .2, .22, 330); note(294, .2, .32, .2, 220); }
        if (cue === 'error') note(180, 0, .22, .3, 140);
        if (cue === 'slide') {
          const noise = context.createBuffer(1, Math.floor(context.sampleRate * .4), context.sampleRate);
          const samples = noise.getChannelData(0);
          for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
          const source = context.createBufferSource();
          const filter = context.createBiquadFilter();
          const gain = envelope(now, .4, .8);
          filter.type = 'lowpass';
          filter.frequency.value = 135;
          source.buffer = noise;
          source.connect(filter).connect(gain);
          source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
          source.start(now);
        }
      } catch { /* Audio failure is not a game failure. */ }
    },
  };
}
