// All sound is synthesised with WebAudio — no audio files, no network. A tiny crowd
// murmur loops under play; kicks thump, whistles tweet, goals erupt.
export function createSound() {
  let ctx = null, master = null, muted = false, crowd = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch { return false; }
    return true;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  function noise(dur, vol, filterFreq) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = filterFreq || 1200; filter.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter); filter.connect(g); g.connect(master);
    src.start(t);
  }

  return {
    unlock() { if (ensure() && ctx.state === 'suspended') ctx.resume(); },
    toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; },
    get muted() { return muted; },
    kick(power) { if (!ensure()) return; tone(150 + power * 60, 0.12, 'sine', 0.5, 55); noise(0.06, 0.25, 900); },
    pass() { if (!ensure()) return; tone(320, 0.07, 'triangle', 0.22, 240); },
    tackle() { if (!ensure()) return; noise(0.12, 0.35, 500); },
    post() { if (!ensure()) return; tone(740, 0.35, 'square', 0.16, 690); },
    save() { if (!ensure()) return; noise(0.25, 0.4, 1600); tone(220, 0.2, 'sine', 0.3, 110); },
    whistle(times) {
      if (!ensure()) return;
      for (let i = 0; i < (times || 1); i += 1) {
        setTimeout(() => tone(2350, 0.28, 'square', 0.12, 2250), i * 340);
      }
    },
    goal() {
      if (!ensure()) return;
      noise(1.6, 0.5, 900);
      tone(523, 0.5, 'triangle', 0.25); tone(659, 0.5, 'triangle', 0.25); tone(784, 0.7, 'triangle', 0.3);
    },
    crowdStart() {
      if (!ensure() || crowd) return;
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * 0.5;
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 420;
      const g = ctx.createGain(); g.gain.value = 0.045;
      src.connect(filter); filter.connect(g); g.connect(master);
      src.start();
      crowd = { src, g };
    },
    crowdSwell() { if (crowd && !muted) crowd.g.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 0.4); },
    crowdCalm() { if (crowd) crowd.g.gain.linearRampToValueAtTime(0.045, ctx.currentTime + 1.2); },
  };
}
