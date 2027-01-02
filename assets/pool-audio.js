(function (PP) {
  "use strict";

  const storageKey = "pp_pool_audio_v1";
  const effects = {
    cue: { duration: .092, modes: [[356, .26, .025], [946, .34, .012], [2480, .22, .005]], noise: .32, tail: .007 },
    ball: { duration: .104, modes: [[1170, .27, .026], [2280, .47, .011], [3570, .19, .006]], noise: .21, tail: .004 },
    rail: { duration: .102, modes: [[198, .48, .028], [395, .27, .016], [842, .18, .008]], noise: .24, tail: .016 },
    pocket: { duration: .224, modes: [[112, .49, .069], [226, .28, .039], [490, .15, .022]], noise: .35, tail: .022 },
  };

  function impulse(context, effect, kind) {
    const rate = context.sampleRate;
    const clip = context.createBuffer(1, Math.ceil(rate * effect.duration), rate);
    const samples = clip.getChannelData(0);
    let seed = 317282;
    let previous = 0;
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      previous += (noise - previous) * (kind === "rail" || kind === "pocket" ? .2 : .85);
      let signal = previous * effect.noise * Math.exp(-t / effect.tail);
      for (const [frequency, gain, decay] of effect.modes) {
        signal += Math.sin(2 * Math.PI * frequency * t) * gain * Math.exp(-t / decay);
      }
      if (kind === "pocket" && t >= .064) {
        const after = t - .064;
        signal += (Math.sin(2 * Math.PI * 162 * after) * .26 + previous * .12) * Math.exp(-after / .022);
      }
      samples[i] = signal * Math.min(1, t / .00075) * Math.min(1, (effect.duration - t) / .014);
      peak = Math.max(peak, Math.abs(samples[i]));
    }
    for (let i = 0; i < samples.length; i++) samples[i] *= .65 / Math.max(peak, .001);
    return clip;
  }

  function create(button, label) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    let enabled = true;
    let context = null;
    let master = null;
    let sounds = null;
    const voices = new Set();
    const last = new Map();
    try { enabled = localStorage.getItem(storageKey) !== "off"; } catch {}

    function sync() {
      button.hidden = !AudioContext;
      button.setAttribute("aria-pressed", String(enabled));
      button.setAttribute("aria-label", enabled ? "关闭音效" : "开启音效");
      label.textContent = enabled ? "音效" : "静音";
    }

    function unlock() {
      if (!AudioContext || !enabled || document.hidden) return;
      try {
        if (!context) {
          context = new AudioContext();
          master = context.createGain();
          master.gain.value = .62;
          master.connect(context.destination);
          sounds = Object.fromEntries(Object.entries(effects).map(([name, effect]) => [name, impulse(context, effect, name)]));
        }
        if (context.state === "suspended") context.resume().catch(() => {});
      } catch {}
    }

    function stop() {
      for (const voice of voices) {
        try { voice.stop(); } catch {}
      }
      voices.clear();
    }

    function play(kind, strength, x) {
      if (!enabled || document.hidden || context?.state !== "running" || voices.size >= 12) return;
      const now = performance.now();
      if (now - (last.get(kind) ?? -1000) < (kind === "ball" ? 20 : 31)) return;
      last.set(kind, now);
      const source = context.createBufferSource();
      source.buffer = sounds[kind];
      source.playbackRate.value = .94 + PP.clamp(strength / 1500, 0, 1) * .13;
      const gain = context.createGain();
      gain.gain.value = Math.min(.78, .12 + Math.sqrt(strength / 1500) * .57);
      source.connect(gain);
      if (context.createStereoPanner) {
        const pan = context.createStereoPanner();
        pan.pan.value = PP.clamp((x / PP.pool.WIDTH - .5) * .77, -.4, .4);
        gain.connect(pan).connect(master);
      } else {
        gain.connect(master);
      }
      voices.add(source);
      source.onended = () => voices.delete(source);
      source.start();
    }

    PP.bindTap(button, () => {
      enabled = !enabled;
      if (enabled) unlock();
      else stop();
      try { localStorage.setItem(storageKey, enabled ? "on" : "off"); } catch {}
      sync();
    });
    sync();
    return { unlock, play, stop };
  }

  PP.createPoolAudio = create;
})(window.PP);
