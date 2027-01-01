/* 驻车游园会 · early theme bootstrap (runs before styles paint) */
(function () {
  var root = document.documentElement;
  var scheme = document.querySelector('meta[name="color-scheme"]');
  if (scheme && scheme.content.trim() === "dark") {
    root.dataset.theme = "dark";
    return;
  }
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
  function apply(e) {
    var light = e && typeof e.matches === "boolean" ? e.matches : !!(mq && mq.matches);
    var theme = light ? "light" : "dark";
    root.dataset.theme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#f3ede0" : "#07090c");
  }
  apply();
  if (mq) {
    if (mq.addEventListener) mq.addEventListener("change", apply);
    else if (mq.addListener) mq.addListener(apply);
  }
})();
