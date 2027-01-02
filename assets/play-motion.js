/* 驻车游园会 · 选项过渡与触屏光效 */
(() => {
  "use strict";

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const selectedButton = ':scope > button:is([aria-pressed="true"], [aria-selected="true"])';

  function followSelection(group) {
    let selected = null;
    let frame = 0;

    function update() {
      frame = 0;
      const current = group.querySelector(selectedButton);
      if (!current || !current.offsetWidth || !current.offsetHeight) {
        selected = null;
        group.removeAttribute("data-play-selection");
        group.removeAttribute("data-play-slide");
        return;
      }

      if (current !== selected) group.toggleAttribute("data-play-slide", selected !== null);
      group.style.setProperty("--play-choice-x", current.offsetLeft + "px");
      group.style.setProperty("--play-choice-y", current.offsetTop + "px");
      group.style.setProperty("--play-choice-width", current.offsetWidth + "px");
      group.style.setProperty("--play-choice-height", current.offsetHeight + "px");
      group.style.setProperty("--play-choice-radius", getComputedStyle(current).borderRadius);
      group.setAttribute("data-play-selection", "");
      selected = current;
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    new MutationObserver(schedule).observe(group, {
      attributes: true,
      attributeFilter: ["aria-pressed", "aria-selected", "hidden"],
      childList: true,
      subtree: true,
    });
    if (typeof ResizeObserver === "function") new ResizeObserver(schedule).observe(group);
    else window.addEventListener("resize", schedule, { passive: true });
    update();
  }

  function softenValueChange(element) {
    let value = element.textContent;
    let animation = null;
    new MutationObserver(() => {
      const next = element.textContent;
      if (next === value) return;
      value = next;
      if (reducedMotion.matches || !element.animate) return;
      animation?.cancel();
      animation = element.animate(
        [{ opacity: .65, translate: "0 2px" }, { opacity: 1, translate: "0 0" }],
        { duration: 155, easing: "ease-out" }
      );
    }).observe(element, { childList: true, subtree: true, characterData: true });
  }

  const glassControls = [
    ".topbar .pill", ".pk-hud .pill", ".pk-controls button", ".pk-actions .pill",
    ".puzzle-toolbar .tool-btn", ".rain .dock button", ".hockey .game-dock button",
    "[data-play-segment] > button", "[data-play-cards] > button",
  ].join(", ");

  document.addEventListener("pointerdown", event => {
    if (event.button !== 0 || reducedMotion.matches || !(event.target instanceof Element)) return;
    const control = event.target.closest(glassControls);
    if (!control || control.disabled || !control.animate) return;
    const bounds = control.getBoundingClientRect();
    const light = document.createElement("span");
    light.className = "play-contact-light";
    light.setAttribute("aria-hidden", "true");
    light.style.setProperty("--play-contact-x", event.clientX - bounds.left + "px");
    light.style.setProperty("--play-contact-y", event.clientY - bounds.top + "px");
    control.querySelector(":scope > .play-contact-light")?.remove();
    control.setAttribute("data-play-contact", "");
    control.append(light);
    light.animate([{ opacity: 0 }, { opacity: .82, offset: .24 }, { opacity: 0 }], {
      duration: 220,
      easing: "ease-out",
    }).onfinish = () => light.remove();
  }, { passive: true });

  document.querySelectorAll("[data-play-segment]").forEach(followSelection);
  document.querySelectorAll("[data-play-value]").forEach(softenValueChange);
})();
