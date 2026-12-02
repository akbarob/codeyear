// The built-in soundtrack. Everything is synthesised in the browser with the Web Audio API:
// no audio files, nothing to license. It is an original afrobeats-style groove (syncopated
// kick, rim clave, shakers, a gliding log drum, plucked chords) that builds layer by layer
// as the story advances. The lead melody is written by the listener's own year: each of
// the twelve months becomes one note, pitched by how busy that month was.

const BPM = 104;
const STEP = 60 / BPM / 4; // one sixteenth note
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// i – VI – III – VII in A minor, one bar each.
const CHORDS = [
  { keys: [57, 60, 64, 67], bass: 33 }, // Am7
  { keys: [53, 57, 60, 64], bass: 29 }, // Fmaj7
  { keys: [55, 60, 64, 67], bass: 36 }, // C/G
  { keys: [55, 59, 62, 64], bass: 31 }, // G6
];
const SCALE = [69, 72, 74, 76, 79, 81, 84, 86]; // A minor pentatonic, two octaves
const KEYS_STEPS = [0, 3, 6, 10, 12];
const LOG_STEPS = [0, 3, 6, 10, 13];
const KICK_STEPS = [0, 6, 10];
const RIM_STEPS = [3, 6, 11, 14];
const LEAD_STEPS = [2, 7, 12]; // three melody notes per bar: twelve per loop

export function createMusic(months = []) {
  let ctx = null;
  let master = null;
  let bus = null;
  let lead = null;
  let noise = null;
  let timer = null;
  let step = 0;
  let nextTime = 0;
  let progress = 0;
  let muted = false;
  let beatCb = null;

  const peak = Math.max(1, ...months);
  const melody = Array.from({ length: 12 }, (_, i) => SCALE[Math.round(((months[i] || 0) / peak) * (SCALE.length - 1))]);

  function env(node, t, peakGain, attack, release) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peakGain, t + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
  }

  function tone(t, freq, type, peakGain, attack, release, dest = bus) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    env(g, t, peakGain, attack, release);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + attack + release + 0.05);
    return osc;
  }

  function hit(t, filterType, freq, peakGain, release) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    const g = ctx.createGain();
    env(g, t, peakGain, 0.002, release);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random());
    src.stop(t + release + 0.05);
  }

  function schedule(s, t) {
    const bar = Math.floor(s / 16) % 4;
    const beat = s % 16;
    const chord = CHORDS[bar];
    const swing = beat % 2 ? STEP * 0.18 : 0;

    // Plucked chords, short and syncopated.
    if (KEYS_STEPS.includes(beat)) {
      chord.keys.forEach((n, i) => {
        tone(t + swing + i * 0.008, hz(n), 'triangle', 0.05, 0.006, 0.32);
        tone(t + swing + i * 0.008, hz(n) * 2, 'sine', 0.012, 0.004, 0.18);
      });
    }
    // Shaker on every sixteenth, off-beats louder.
    hit(t + swing, 'highpass', 8200, beat % 4 === 2 ? 0.05 : beat % 2 ? 0.016 : 0.028, 0.035);

    // Log drum: a low note that slides down into pitch.
    if (progress >= 0.1 && LOG_STEPS.includes(beat)) {
      const note = hz(chord.bass + (beat === 10 ? 7 : beat === 13 ? 12 : 0));
      const o = tone(t + swing, note * 1.6, 'sine', 0.3, 0.006, 0.3);
      o.frequency.exponentialRampToValueAtTime(note, t + swing + 0.07);
      tone(t + swing, note * 2, 'triangle', 0.03, 0.004, 0.12);
    }
    if (progress >= 0.22 && RIM_STEPS.includes(beat)) {
      tone(t + swing, 820, 'triangle', 0.07, 0.001, 0.05);
      hit(t + swing, 'bandpass', 2600, 0.05, 0.04);
    }
    if (progress >= 0.36) {
      if (KICK_STEPS.includes(beat)) {
        const k = tone(t, 120, 'sine', 0.55, 0.004, 0.22);
        k.frequency.exponentialRampToValueAtTime(44, t + 0.12);
        if (beatCb) setTimeout(beatCb, Math.max(0, (t - ctx.currentTime) * 1000));
      }
      if (beat === 4 || beat === 12) hit(t, 'bandpass', 1500, 0.12, 0.11); // clap
    }
    if (progress >= 0.6 && LEAD_STEPS.includes(beat)) {
      const note = melody[bar * 3 + LEAD_STEPS.indexOf(beat)];
      tone(t + swing, hz(note), 'triangle', 0.075, 0.008, 0.5, lead);
      tone(t + swing, hz(note) * 2, 'sine', 0.014, 0.006, 0.3, lead);
    }
  }

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    const warm = ctx.createBiquadFilter();
    warm.type = 'lowpass';
    warm.frequency.value = 9000;
    bus = ctx.createGain();
    bus.connect(warm).connect(comp).connect(master).connect(ctx.destination);

    // Lead goes through a short echo.
    lead = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = STEP * 3;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.3;
    lead.connect(bus);
    lead.connect(delay).connect(feedback).connect(delay);
    delay.connect(bus);

    // Two seconds of noise for the percussion; a second buffer carries faint vinyl crackle.
    const len = ctx.sampleRate * 2;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const crackleBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const n = noise.getChannelData(0);
    const c = crackleBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      n[i] = Math.random() * 2 - 1;
      c[i] = (Math.random() * 2 - 1) * 0.015 + (Math.random() < 0.0006 ? (Math.random() * 2 - 1) * 0.8 : 0);
    }
    const crackle = ctx.createBufferSource();
    crackle.buffer = crackleBuf;
    crackle.loop = true;
    const cg = ctx.createGain();
    cg.gain.value = 0.07;
    crackle.connect(cg).connect(master);
    crackle.start();
  }

  function tick() {
    while (nextTime < ctx.currentTime + 0.12) {
      schedule(step, nextTime);
      nextTime += STEP;
      step = (step + 1) % 64;
    }
  }

  const setGain = (v, time = 0.4) => master?.gain.setTargetAtTime(v, ctx.currentTime, time);

  return {
    /** Must be called from a click or key press: browsers block sound otherwise. */
    start() {
      if (!ctx) build();
      ctx.resume();
      if (timer) return;
      step = 0;
      nextTime = ctx.currentTime + 0.5; // leave room for the needle drop
      timer = setInterval(tick, 25);
      setGain(muted ? 0 : 0.9, 0.3);
    },
    /** One-off sound effects: 'drop' (needle), 'flip' (record turns over), 'cert' (certification). */
    sfx(name) {
      if (!ctx) return;
      const t = ctx.currentTime + 0.02;
      if (name === 'drop') {
        hit(t, 'lowpass', 900, 0.5, 0.12);
        tone(t, 70, 'sine', 0.4, 0.004, 0.2);
      } else if (name === 'flip') {
        hit(t, 'bandpass', 500, 0.3, 0.25);
        tone(t + 0.42, 90, 'sine', 0.45, 0.004, 0.22);
      } else if (name === 'cert') {
        [81, 84, 88, 93].forEach((n, i) => tone(t + i * 0.09, hz(n), 'sine', 0.09, 0.006, 0.9, lead));
      }
    },
    /** Called on every kick drum, in time with what is heard. */
    onBeat(cb) { beatCb = cb; },
    pause() { ctx?.suspend(); },
    resume() { ctx?.resume(); },
    /** 0 at the first track, 1 at the last: brings instruments in one by one. */
    setProgress(p) { progress = p; },
    setMuted(m) { muted = m; if (ctx) setGain(m ? 0 : 0.9, 0.15); },
    stop() {
      clearInterval(timer);
      timer = null;
      beatCb = null;
      if (!ctx) return;
      setGain(0, 0.1);
      const old = ctx;
      ctx = null;
      setTimeout(() => old.close(), 500);
    },
  };
}
