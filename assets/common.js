/* 驻车游园会 · shared helpers (no dependencies, works from file://) */
(function () {
  "use strict";

  var PP = (window.PP = window.PP || {});
  var docEl = document.documentElement;

  /* ---------- theme ---------- */
  var scheme = document.querySelector('meta[name="color-scheme"]');
  var followsSystemTheme = !scheme || scheme.content.trim() !== "dark";
  var themeMQ = followsSystemTheme && window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: light)")
    : null;

  function readTheme() {
    return themeMQ && themeMQ.matches ? "light" : "dark";
  }

  function syncTheme(e) {
    var theme = e && typeof e.matches === "boolean"
      ? (e.matches ? "light" : "dark")
      : readTheme();
    docEl.dataset.theme = theme;
    PP.theme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#f3ede0" : "#07090c");
    try {
      window.dispatchEvent(new CustomEvent("ppthemechange", { detail: { theme: theme } }));
    } catch (e) {}
  }

  PP.theme = readTheme();
  PP.isLight = function () {
    return PP.theme === "light";
  };
  PP.onThemeChange = function (fn) {
    window.addEventListener("ppthemechange", fn);
  };
  if (themeMQ) {
    if (themeMQ.addEventListener) themeMQ.addEventListener("change", syncTheme);
    else if (themeMQ.addListener) themeMQ.addListener(syncTheme);
    window.addEventListener("focus", syncTheme);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) syncTheme();
    });
  }

  /* ---------- media bridge ----------
   * 持续音频（环境音、伴奏）经由 <audio> 承载，方便浏览器识别并统一暂停/恢复。
   * 把最终的音频节点接到这个 bridge 上，而不是直接接 ctx.destination。
   */
  PP.createMediaBridge = function (ctx, sourceNode, opts) {
    opts = opts || {};
    var audio = document.createElement("audio");
    audio.className = "pp-audio-host";
    audio.setAttribute("playsinline", "");
    audio.setAttribute("aria-hidden", "true");
    audio.setAttribute("data-pp-audio", opts.id || "ambient");
    audio.preload = "auto";
    audio.style.cssText =
      "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;";
    document.body.appendChild(audio);

    var bridge = {
      audio: audio,
      dest: null,
      mode: "direct",
      _want: false,
      play: function () {
        bridge._want = true;
        if (bridge.mode !== "media") return;
        var p = audio.play();
        if (p && p.catch) p.catch(function () {});
      },
      pause: function () {
        bridge._want = false;
        if (bridge.mode === "media") audio.pause();
      },
      setEnabled: function (on) {
        if (on) bridge.play();
        else bridge.pause();
      }
    };

    try {
      if (
        typeof ctx.createMediaStreamDestination === "function" &&
        "srcObject" in audio
      ) {
        var dest = ctx.createMediaStreamDestination();
        sourceNode.connect(dest);
        audio.srcObject = dest.stream;
        bridge.dest = dest;
        bridge.mode = "media";
      }
    } catch (e) {
      bridge.mode = "direct";
    }

    if (bridge.mode !== "media") {
      try {
        sourceNode.connect(ctx.destination);
      } catch (e) {}
    }

    document.addEventListener("visibilitychange", function () {
      if (bridge.mode !== "media") return;
      if (document.hidden) {
        audio.pause();
      } else if (bridge._want) {
        var p = audio.play();
        if (p && p.catch) p.catch(function () {});
      }
    });

    return bridge;
  };

  PP.$ = function (sel, root) {
    return (root || document).querySelector(sel);
  };
  PP.$$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };
  PP.bindTap = function (control, activate) {
    if (!control) return;
    var handledTouch = false;
    control.addEventListener("pointerdown", function () { handledTouch = false; });
    // A touch drag can suppress the next synthetic click in Chromium.
    control.addEventListener("pointerup", function (event) {
      if (event.pointerType !== "touch" || control.disabled) return;
      var releaseTarget = document.elementFromPoint(event.clientX, event.clientY);
      if (!control.contains(releaseTarget)) return;
      handledTouch = true;
      activate(event);
    });
    control.addEventListener("click", function (event) {
      if (!handledTouch || event.detail === 0) activate(event);
      else event.preventDefault();
    });
  };
  PP.clamp = function (v, a, b) {
    return Math.min(b, Math.max(a, v));
  };
  PP.lerp = function (a, b, t) {
    return a + (b - a) * t;
  };
  PP.rem = function () {
    return parseFloat(getComputedStyle(docEl).fontSize) || 16;
  };
  PP.reduceMotion = !!(
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  PP.pad2 = function (n) {
    return String(n).padStart(2, "0");
  };

  PP.fmtTime = function (date) {
    date = date || new Date();
    return PP.pad2(date.getHours()) + ":" + PP.pad2(date.getMinutes());
  };
  PP.fmtTimeSeconds = function (date) {
    date = date || new Date();
    return (
      PP.pad2(date.getHours()) +
      ":" +
      PP.pad2(date.getMinutes()) +
      ":" +
      PP.pad2(date.getSeconds())
    );
  };
  PP.fmtDate = function (date) {
    date = date || new Date();
    var week = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    return (
      date.getMonth() + 1 + "月" + date.getDate() + "日 " + week[date.getDay()]
    );
  };
  PP.fmtYMD = function (date, sep) {
    date = date || new Date();
    sep = sep === undefined ? "." : sep;
    return (
      date.getFullYear() +
      sep +
      PP.pad2(date.getMonth() + 1) +
      sep +
      PP.pad2(date.getDate())
    );
  };
  PP.fmtMD = function (date) {
    date = date || new Date();
    return PP.pad2(date.getMonth() + 1) + "." + PP.pad2(date.getDate());
  };

  /* 可复现的伪随机数（画笔纹理等需要重绘一致） */
  PP.rng = function (seed) {
    var s = (seed || 1) >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  PP.hexToRgb = function (hex) {
    var h = String(hex || "").replace("#", "");
    if (h.length === 3) {
      h = h
        .split("")
        .map(function (c) {
          return c + c;
        })
        .join("");
    }
    var n = parseInt(h, 16);
    if (isNaN(n)) return [255, 255, 255];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  PP.rgba = function (hex, alpha) {
    var c = PP.hexToRgb(hex);
    return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + alpha + ")";
  };

  var feedbackAnimations = new WeakMap();

  PP.feedback = function (element) {
    if (PP.reduceMotion || !element || !element.animate) return;
    var previous = feedbackAnimations.get(element);
    if (previous) previous.cancel();
    var animation = element.animate(
      [{ opacity: 0.64, translate: "0 4px" }, { opacity: 1, translate: "0 0" }],
      { duration: 210, easing: "cubic-bezier(.22, 1, .36, 1)" }
    );
    feedbackAnimations.set(element, animation);
  };

  PP.toast = (function () {
    var timer = null;
    var node = null;
    return function (msg, ms) {
      if (!node) {
        node = document.createElement("div");
        node.className = "pp-toast";
        node.setAttribute("role", "status");
        node.setAttribute("aria-live", "polite");
        document.body.appendChild(node);
      }
      node.textContent = msg;
      node.classList.add("show");
      clearTimeout(timer);
      timer = setTimeout(function () {
        node.classList.remove("show");
      }, ms || 2400);
    };
  })();

  /* 画布按 CSS 像素绘制，内部分辨率有上限，避免 6K 屏上一次分配上亿像素 */
  PP.fitCanvas = function (canvas, maxDpr) {
    var dpr = Math.min(window.devicePixelRatio || 1, maxDpr || 1.5);
    var w = canvas.clientWidth || window.innerWidth;
    var h = canvas.clientHeight || window.innerHeight;
    var ww = Math.max(1, Math.round(w * dpr));
    var hh = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== ww || canvas.height !== hh) {
      canvas.width = ww;
      canvas.height = hh;
    }
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h, dpr: dpr };
  };

  /* ---------- fullscreen ----------
   * 页面只在点右上角「全屏」按钮时主动切换；浏览器也会在换页、系统返回、
   * 切成后台等时机自己收起全屏。这里兼容 webkit 前缀；如果是从全屏页面
   * 换页过来，浏览器收起后无法在没有手势时自动全屏，于是新页面会提示并
   * 等第一次点按钮 / 空白处时顺手恢复；点链接换页则把「想全屏」的意图
   * 带到下一页，直到恢复或用户主动退出。
   */
  var FS_REARM_KEY = "pp_fs_rearm_v2";
  var FS_OLD_HINT_KEY = "pp_fs_nav_hint_v1";
  var FS_REARM_MAX_AGE = 180000;
  var fsLastActive = false;
  var fsButtonExit = false;
  var fsLeavingLink = false;
  var fsBusy = false;
  var fsUnlockTimer = null;
  var fsHintTimer = null;
  var fsHiddenExit = false;
  var fsRearm = false;
  var fsAutoQuietUntil = 0;
  var fsRearmTapTimer = 0;

  function fsElement() {
    return (
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement ||
      null
    );
  }

  function syncFsLabels() {
    var active = !!fsElement();
    PP.$$("[data-fs]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.setAttribute(
        "aria-label",
        active ? "退出全屏" : "进入全屏"
      );
      var label = btn.querySelector("[data-fs-label]");
      if (label) label.textContent = active ? "退出全屏" : "全屏";
    });
    return active;
  }

  function fsHint(ms) {
    PP.$$("[data-fs]").forEach(function (btn) { btn.classList.add("is-fs-hint"); });
    clearTimeout(fsHintTimer);
    fsHintTimer = setTimeout(function () {
      PP.$$("[data-fs]").forEach(function (btn) { btn.classList.remove("is-fs-hint"); });
    }, ms || 6500);
  }

  function fsClearHint() {
    clearTimeout(fsHintTimer);
    PP.$$("[data-fs]").forEach(function (btn) { btn.classList.remove("is-fs-hint"); });
  }

  function fsNoticeError() {
    PP.toast("这台设备暂时不允许网页全屏，可用浏览器自带的全屏");
  }

  function fsRearmRead() {
    try {
      var raw = sessionStorage.getItem(FS_REARM_KEY);
      if (!raw) return 0;
      var stamp = Number(raw);
      if (!stamp || Date.now() - stamp > FS_REARM_MAX_AGE) {
        sessionStorage.removeItem(FS_REARM_KEY);
        return 0;
      }
      return stamp;
    } catch (e) { return 0; }
  }

  function fsRearmWrite() {
    try { sessionStorage.setItem(FS_REARM_KEY, String(Date.now())); } catch (e) {}
  }

  function fsRearmRemove() {
    try { sessionStorage.removeItem(FS_REARM_KEY); } catch (e) {}
  }

  function fsDisarmRearm() {
    fsRearm = false;
    clearTimeout(fsRearmTapTimer);
    fsRearmRemove();
  }

  function fsUnlock() {
    fsBusy = false;
    clearTimeout(fsUnlockTimer);
  }

  function fsRequestFailed() {
    var quiet = Date.now() < fsAutoQuietUntil;
    fsButtonExit = false;
    fsUnlock();
    if (quiet) {
      // 第一次轻触时可能还没拿到浏览器的手势资格；保持待恢复，下一次再试。
      fsRearm = !!fsRearmRead();
      if (fsRearm) fsHint(6500);
    } else {
      fsNoticeError();
    }
  }

  function fsRequest() {
    var el = docEl;
    var req =
      el.requestFullscreen ||
      el.webkitRequestFullscreen ||
      el.mozRequestFullScreen ||
      el.msRequestFullscreen;
    if (!req) { fsRequestFailed(); return; }
    try {
      var out = req.call(el);
      if (out && typeof out.catch === "function") {
        out.catch(function () { fsRequestFailed(); });
      }
    } catch (e) {
      fsRequestFailed();
    }
  }

  function fsExit() {
    fsButtonExit = true;
    var fn =
      document.exitFullscreen ||
      document.webkitExitFullscreen ||
      document.webkitCancelFullScreen ||
      document.mozCancelFullScreen ||
      document.msExitFullscreen;
    if (!fn) { fsButtonExit = false; fsUnlock(); return; }
    try {
      var out = fn.call(document);
      if (out && typeof out.catch === "function") {
        out.catch(function () { fsButtonExit = false; fsUnlock(); fsNoticeError(); });
      }
    } catch (e) {
      fsButtonExit = false;
      fsUnlock();
      fsNoticeError();
    }
  }

  function onFsChange() {
    var active = !!fsElement();
    if (active === fsLastActive) { syncFsLabels(); return; }
    var wasActive = fsLastActive;
    fsLastActive = active;
    syncFsLabels();
    fsUnlock();
    if (active) {
      var restored = fsRearm || !!fsRearmRead();
      fsAutoQuietUntil = 0;
      fsButtonExit = false;
      fsLeavingLink = false;
      fsHiddenExit = false;
      fsDisarmRearm();
      fsClearHint();
      if (restored) PP.toast("已恢复全屏", 1500);
      return;
    }
    var byButton = fsButtonExit;
    fsButtonExit = false;
    fsAutoQuietUntil = 0;
    if (byButton || fsLeavingLink) {
      if (byButton) fsDisarmRearm();
      fsLeavingLink = false;
      return;
    }
    fsDisarmRearm();
    if (wasActive) {
      // 没有经过页面里的全屏按钮：是浏览器 / 系统 / 车机手势收起的。
      if (document.visibilityState === "visible") {
        PP.toast("全屏已被浏览器退出（不是全屏按钮触发的）· 点右上角「全屏」可继续", 4600);
        fsHint(6500);
      } else {
        fsHiddenExit = true;
      }
    }
  }

  function onFsVisibility() {
    if (document.visibilityState !== "visible" || !fsHiddenExit) return;
    fsHiddenExit = false;
    if (fsElement()) return;
    PP.toast("切回页面时浏览器没有恢复全屏 · 点右上角「全屏」可继续", 4800);
    fsHint(6200);
  }

  function fsLinkInfo(a) {
    if (!a) return null;
    if (a.hasAttribute("download")) return { kind: "ignore" };
    if (a.target && a.target !== "_self") return { kind: "ignore" };
    var raw = a.getAttribute("href") || "";
    if (!raw || /^(#|javascript:|mailto:|tel:)/i.test(raw)) return { kind: "ignore" };
    var url;
    try { url = new URL(a.href, location.href); } catch (err) { return null; }
    if (url.origin !== location.origin) return { kind: "external" };
    return { kind: "internal", url: url };
  }

  function onFsDocClick(e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    var info = fsLinkInfo(a);
    if (!info || info.kind === "ignore") return;
    if (info.kind === "internal") {
      if (fsElement()) {
        fsLeavingLink = true;
        setTimeout(function () { fsLeavingLink = false; }, 1600);
        fsRearmWrite();
      } else if (fsRearm) {
        fsRearmWrite();
      }
      return;
    }
    if (info.kind === "external") {
      if (fsRearm) fsDisarmRearm();
      if (fsElement()) {
        fsLeavingLink = true;
        setTimeout(function () { fsLeavingLink = false; }, 1600);
      }
    }
  }

  function fsTryAutoResume() {
    if (!fsRearm || fsElement() || fsBusy) return;
    fsRearm = false;
    fsBusy = true;
    clearTimeout(fsUnlockTimer);
    fsUnlockTimer = setTimeout(fsUnlock, 1600);
    fsAutoQuietUntil = Date.now() + 1800;
    fsRequest();
  }

  function onRearmGesture(e) {
    if (!fsRearm || fsElement() || fsBusy) return;
    if (e.type === "keydown") {
      if (e.repeat) return;
      if (/^(Escape|Tab|Shift|Control|Alt|Meta|CapsLock|F\d+)$/.test(e.key)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var active = document.activeElement;
      if (active && active.closest && (active.closest("[data-fs]") || active.closest("a[href]"))) return;
    } else {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var target = e.target && e.target.closest ? e.target : null;
      if (!target) return;
      // 链接换页会把「想全屏」的意图带到下一页；只在本页的按钮 / 空白处尝试恢复。
      if (target.closest("[data-fs]") || target.closest("a[href]")) return;
    }
    fsTryAutoResume();
  }

  function onRearmPointerUp(e) {
    if (!fsRearm || fsElement() || fsBusy) return;
    var target = e.target && e.target.closest ? e.target : null;
    if (!target) return;
    if (target.closest("[data-fs]") || target.closest("a[href]")) return;
    clearTimeout(fsRearmTapTimer);
    // 拖动（画板、球桌、滑杆）不会产生 click：松开手指后补一次恢复。
    fsRearmTapTimer = setTimeout(function () {
      fsTryAutoResume();
    }, 35);
  }

  function initFsNavigationHint() {
    try { sessionStorage.removeItem(FS_OLD_HINT_KEY); } catch (e) {}
    document.addEventListener("click", onFsDocClick, true);
    document.addEventListener("click", onRearmGesture, true);
    document.addEventListener("keydown", onRearmGesture, true);
    document.addEventListener("pointerup", onRearmPointerUp, true);
    window.addEventListener("pagehide", function () {
      if (fsLastActive && !fsButtonExit) fsRearmWrite();
    });
    if (fsElement()) {
      fsDisarmRearm();
      return;
    }
    if (!fsRearmRead()) return;
    fsRearm = true;
    setTimeout(function () {
      if (!fsRearm || fsElement()) return;
      PP.toast("换页后浏览器收起了全屏 · 点任意按钮或空白处即可恢复", 5600);
      fsHint(6800);
    }, 420);
  }

  function initFullscreen() {
    var buttons = PP.$$("[data-fs]");
    var supported = !!(
      docEl.requestFullscreen ||
      docEl.webkitRequestFullscreen ||
      docEl.mozRequestFullScreen ||
      docEl.msRequestFullscreen
    );
    if (!supported) {
      buttons.forEach(function (btn) { btn.hidden = true; });
      return;
    }
    buttons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (fsBusy) return;
        fsBusy = true;
        fsClearHint();
        clearTimeout(fsUnlockTimer);
        fsUnlockTimer = setTimeout(fsUnlock, 1400);
        fsAutoQuietUntil = 0;
        if (fsElement()) {
          fsDisarmRearm();
          fsExit();
        } else {
          fsRequest();
        }
      });
    });
    ["fullscreenchange", "webkitfullscreenchange", "mozfullscreenchange", "MSFullscreenChange"].forEach(
      function (name) {
        document.addEventListener(name, onFsChange);
      }
    );
    ["fullscreenerror", "webkitfullscreenerror", "mozfullscreenerror", "MSFullscreenError"].forEach(
      function (name) {
        document.addEventListener(name, function () {
          fsRequestFailed();
        });
      }
    );
    document.addEventListener("visibilitychange", onFsVisibility);
    fsLastActive = !!fsElement();
    syncFsLabels();
    initFsNavigationHint();
  }

  /* ---------- screen wake lock (optional; silently ignored) ---------- */
  var wakeLock = null;
  var wantAwake = false;
  function requestWake() {
    if (!wantAwake || document.visibilityState !== "visible") return;
    if (!("wakeLock" in navigator) || wakeLock) return;
    navigator.wakeLock
      .request("screen")
      .then(function (lock) {
        wakeLock = lock;
        lock.addEventListener("release", function () {
          wakeLock = null;
        });
      })
      .catch(function () {});
  }
  function initWakeLock() {
    function arm() {
      if (wantAwake) return;
      wantAwake = true;
      requestWake();
    }
    window.addEventListener("pointerdown", arm, { passive: true });
    window.addEventListener("keydown", arm);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") requestWake();
    });
  }

  /* ---------- idle-dimming chrome ---------- */
  function initQuietUI() {
    if (!("quiet" in document.body.dataset)) return;
    var delay = parseInt(document.body.dataset.quiet, 10) || 6500;
    var timer = null;
    function wake() {
      document.body.classList.remove("is-quiet");
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (!document.hidden) document.body.classList.add("is-quiet");
      }, delay);
    }
    ["pointerdown", "pointermove", "keydown", "focusin"].forEach(function (ev) {
      window.addEventListener(ev, wake, { passive: true });
    });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) clearTimeout(timer);
      else wake();
    });
    wake();
  }

  /* ---------- generic clock slots ---------- */
  function initClocks() {
    var clocks = PP.$$("[data-clock]");
    var dates = PP.$$("[data-date]");
    if (!clocks.length && !dates.length) return;
    function tick() {
      var now = new Date();
      clocks.forEach(function (el) {
        el.textContent = el.dataset.clock === "seconds"
          ? PP.fmtTimeSeconds(now)
          : PP.fmtTime(now);
      });
      dates.forEach(function (el) {
        el.textContent = PP.fmtDate(now);
      });
    }
    tick();
    setInterval(tick, 1000);
  }

  function boot() {
    initFullscreen();
    initWakeLock();
    initQuietUI();
    initClocks();
    PP.$$("a[data-touch-nav]").forEach(function (link) {
      PP.bindTap(link, function (event) {
        if (event.type === "pointerup") link.click();
      });
    });
    PP.$$("[data-year]").forEach(function (el) {
      el.textContent = new Date().getFullYear();
    });
    document.documentElement.classList.add("pp-ready");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
