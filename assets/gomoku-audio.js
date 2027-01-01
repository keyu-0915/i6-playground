(function (PP) {
  "use strict";

  const storageKey = "pp_gomoku_audio_v1";

  function createAudio(button, label) {
    const stone = new Audio("assets/gomoku-stone.wav");
    const winningMove = new Audio("assets/gomoku-win.wav");
    let playing = null;
    let enabled = true;
    try {
      enabled = localStorage.getItem(storageKey) !== "off";
    } catch {}

    function syncButton() {
      button.setAttribute("aria-pressed", String(enabled));
      button.setAttribute("aria-label", enabled ? "关闭音效" : "开启音效");
      label.textContent = enabled ? "音效 开" : "音效 关";
    }

    function stop() {
      playing?.pause();
      playing = null;
    }

    function playMove(won) {
      if (!enabled || document.hidden) return;
      stop();
      // The winning cue starts with the same board tap before the chime.
      playing = won ? winningMove : stone;
      try {
        playing.currentTime = 0;
        playing.play()?.catch(() => {});
      } catch {}
    }

    button.addEventListener("click", () => {
      enabled = !enabled;
      if (!enabled) stop();
      try { localStorage.setItem(storageKey, enabled ? "on" : "off"); } catch {}
      syncButton();
    });

    syncButton();
    return { playMove, stop };
  }

  PP.createGomokuAudio = createAudio;
})(window.PP);
