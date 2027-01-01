(function (PP) {
  "use strict";

  const STORAGE_KEY = "i6-match3-sound";
  const MASTER_LEVEL = .36;
  const cues = {
    swap: { tone: ["triangle", 440, 270, .065, .095] },
    reject: { tone: ["sine", 235, 125, .09, .09] },
    clear: { tone: ["sine", 680, 355, .115, .16], noise: [1740, .065, .048] },
    combo: { tone: ["triangle", 475, 938, .17, .13], noise: [2700, .12, .035] },
    ice: { noise: [3100, .19, .11], tone: ["sine", 890, 620, .16, .067] },
    thaw: { noise: [4600, .13, .15], tone: ["triangle", 790, 390, .12, .084] },
    shuffle: { noise: [1280, .2, .065] },
    start: { tone: ["triangle", 360, 590, .15, .13] },
    finish: { tone: ["sine", 620, 305, .25, .15] },
  };

  function createAudio(button, label) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    let enabled = true;
    let context;
    let master;
    let texture;

    try {
      enabled = localStorage.getItem(STORAGE_KEY) !== "off";
    } catch {}

    function syncButton() {
      button.hidden = !AudioContext;
      button.setAttribute("aria-pressed", String(enabled));
      button.setAttribute("aria-label", enabled ? "关闭音效" : "开启音效");
      label.textContent = enabled ? "音效 开" : "音效 关";
    }

    function unlock() {
      if (!AudioContext || !enabled) return;
      try {
        if (!context) {
          context = new AudioContext();
          master = context.createGain();
          master.gain.value = MASTER_LEVEL;
          master.connect(context.destination);
          texture = context.createBuffer(1, Math.ceil(context.sampleRate * .22), context.sampleRate);
          const samples = texture.getChannelData(0);
          for (let index = 0; index < samples.length; index++) samples[index] = 2 * Math.random() - 1;
        }
        if (context.state !== "running") context.resume().catch(() => {});
      } catch {}
    }

    function playCue(source, duration, strength, start) {
      const volume = context.createGain();
      volume.gain.setValueAtTime(.0001, start);
      volume.gain.exponentialRampToValueAtTime(strength, start + .012);
      volume.gain.exponentialRampToValueAtTime(.0001, start + duration);
      source.connect(volume).connect(master);
      source.start(start);
      source.stop(start + duration);
    }

    function play(name) {
      if (!enabled || !context || !master || !texture) return;
      const cue = cues[name];
      const start = context.currentTime + .005;
      if (cue.tone) {
        const [type, from, to, duration, strength] = cue.tone;
        const oscillator = context.createOscillator();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(from, start);
        oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
        playCue(oscillator, duration, strength, start);
      }
      if (cue.noise) {
        const [frequency, duration, strength] = cue.noise;
        const source = context.createBufferSource();
        source.buffer = texture;
        const filter = context.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = frequency;
        filter.Q.value = .85;
        source.connect(filter);
        const volume = context.createGain();
        volume.gain.setValueAtTime(strength, start);
        volume.gain.exponentialRampToValueAtTime(.0001, start + duration);
        filter.connect(volume).connect(master);
        source.start(start);
        source.stop(start + duration);
      }
    }

    button.addEventListener("click", () => {
      enabled = !enabled;
      if (enabled) unlock();
      if (master) master.gain.setTargetAtTime(enabled ? MASTER_LEVEL : 0, context.currentTime, .012);
      try {
        localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
      } catch {}
      syncButton();
      if (enabled) play("swap");
    });

    syncButton();
    return { unlock, play };
  }

  PP.createMatch3Audio = createAudio;
})(window.PP);
