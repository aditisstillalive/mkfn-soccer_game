// Every sound is synthesised with Web Audio, no files: a crowd bed of filtered noise that swells
// with the match's excitement, a roar and chant on goals, the "ooh" of a near miss, the thud of
// a kick scaled by its power, bounces, the swish of the net and the referee's whistle.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let crowdFilter = null;
  let noise = null;
  let muted = false;

  function makeNoise(seconds) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < data.length; i += 1) {
      brown = (brown + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = brown * 3.5;
    }
    return buffer;
  }

  /** Start audio on the first user gesture (browsers require one). */
  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    ctx = new Context();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    master.connect(ctx.destination);
    noise = makeNoise(4);
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    crowdFilter = ctx.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.value = 600;
    crowdFilter.Q.value = 0.6;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.1;
    source.connect(crowdFilter).connect(crowdGain).connect(master);
    source.start();
  }

  function burst(duration, freq, gain, type = 'lowpass', q = 1) {
    if (!ctx) return;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const env = ctx.createGain();
    const t = ctx.currentTime;
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter).connect(env).connect(master);
    source.start(t, Math.random() * 3);
    source.stop(t + duration + 0.05);
  }

  function tone(freq, duration, gain, type = 'sine', slide = 0) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    const t = ctx.currentTime;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + duration);
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env).connect(master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  function whistle(long) {
    if (!ctx) return;
    const blasts = long ? [0, 0.35, 0.7] : [0];
    for (const delay of blasts) {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 38;
      lfoGain.gain.value = 90;
      lfo.connect(lfoGain).connect(osc.frequency);
      osc.frequency.value = 2900;
      const env = ctx.createGain();
      const t = ctx.currentTime + delay;
      const len = long && delay === 0.7 ? 0.7 : 0.26;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      env.gain.setValueAtTime(0.12, t + len - 0.05);
      env.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.connect(env).connect(master);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + len + 0.05);
      lfo.stop(t + len + 0.05);
    }
  }

  return {
    unlock,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.8;
      return muted;
    },
    /** Follow the crowd's excitement 0..1 every frame. */
    setExcitement(level) {
      if (!ctx) return;
      const t = ctx.currentTime;
      crowdGain.gain.setTargetAtTime(0.08 + level * 0.42, t, 0.25);
      crowdFilter.frequency.setTargetAtTime(450 + level * 700, t, 0.3);
    },
    /** React to the match events of a frame. */
    play(events) {
      if (!ctx) return;
      for (const event of events) {
        switch (event.type) {
          case 'pass':
            burst(0.08, 900, 0.5);
            tone(110, 0.09, 0.25, 'sine', 0.5);
            break;
          case 'shot':
            burst(0.12, 1400, 0.8);
            tone(90, 0.14, 0.45, 'sine', 0.45);
            break;
          case 'tackle':
          case 'slide':
            burst(0.15, 500, 0.4);
            break;
          case 'bounce':
            if (event.speed > 2) tone(140, 0.06, Math.min(0.2, event.speed * 0.03), 'sine', 0.6);
            break;
          case 'net':
            burst(0.35, 3000, 0.35, 'highpass');
            break;
          case 'woodwork':
            tone(620, 0.5, 0.25, 'triangle', 0.98);
            tone(940, 0.35, 0.12, 'triangle');
            burst(0.9, 700, 0.5, 'bandpass', 0.8);
            break;
          case 'save':
          case 'miss':
            burst(1.0, 500, 0.55, 'bandpass', 0.7);
            break;
          case 'goal':
            burst(3.2, 800, 1.1, 'bandpass', 0.5);
            burst(2.4, 1600, 0.4, 'bandpass', 1.2);
            break;
          case 'whistle':
            if (!event.quiet) whistle(!!event.long);
            break;
          default:
            break;
        }
      }
    },
  };
}
