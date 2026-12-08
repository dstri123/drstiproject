import { useEffect } from "react";
// animejs v4 API: animate(targets, params), utils.set(targets, props), stagger().
// (v3's callable `anime({ targets, easing })` no longer exists.)
import { animate, stagger, utils } from "animejs";

// Entrance animations: start hidden (`from`), animate to `to`.
const ENTRANCES = [
  { target: ".auth-logo", from: { opacity: 0, scale: 0.8 }, to: { opacity: 1, scale: 1 }, duration: 800, ease: "outElastic(1, .6)", delay: 100 },
  { target: ".auth-heading", from: { opacity: 0, translateY: -20 }, to: { opacity: 1, translateY: 0 }, duration: 600, delay: 300 },
  { target: ".auth-subtitle", from: { opacity: 0, translateY: -10 }, to: { opacity: 1, translateY: 0 }, duration: 600, delay: 400 },
  { target: ".auth-form-card", from: { opacity: 0, translateY: 20, scale: 0.95 }, to: { opacity: 1, translateY: 0, scale: 1 }, duration: 700, delay: 500 },
  { target: ".auth-input", from: { opacity: 0, translateX: -20 }, to: { opacity: 1, translateX: 0 }, duration: 600, delay: () => stagger(100, { start: 700 }) },
  { target: ".auth-button", from: { opacity: 0, scale: 0.9 }, to: { opacity: 1, scale: 1 }, duration: 600, delay: 1000 },
  { target: ".auth-footer", from: { opacity: 0 }, to: { opacity: 1 }, duration: 600, delay: 1100 },
  { target: ".auth-bim-image", from: { opacity: 0, scale: 0.9, rotate: -5 }, to: { opacity: 1, scale: 1, rotate: 0 }, duration: 900, delay: 600 },
];

const AnimeAnimation = () => {
  useEffect(() => {
    const animations = [];
    const cleanups = [];
    const run = (target, params) => {
      animations.push(animate(target, params));
    };
    // Adds a listener and remembers how to remove it on unmount.
    const listen = (el, type, handler) => {
      el.addEventListener(type, handler);
      cleanups.push(() => el.removeEventListener(type, handler));
    };

    ENTRANCES.forEach(({ target, from, to, duration, ease = "outQuad", delay }) => {
      utils.set(target, from);
      run(target, { ...to, duration, ease, delay: typeof delay === "function" ? delay() : delay });
    });

    // Continuous subtle float on the BIM image
    run(".auth-bim-image", { translateY: [0, -10, 0], duration: 4000, ease: "inOutSine", loop: true });

    // Scale an element up on enter and back on leave.
    const hoverScale = (el, enterEvt, leaveEvt, target, scale, duration) => {
      listen(el, enterEvt, () => run(target, { scale, duration, ease: "outQuad" }));
      listen(el, leaveEvt, () => run(target, { scale: 1, duration, ease: "outQuad" }));
    };

    const logo = document.querySelector(".auth-logo");
    if (logo) hoverScale(logo, "mouseenter", "mouseleave", ".auth-logo", 1.1, 400);

    document.querySelectorAll(".auth-input input, .auth-input textarea").forEach((input) => {
      hoverScale(input, "focus", "blur", input.parentElement, 1.02, 300);
    });

    document.querySelectorAll(".auth-button button").forEach((button) => {
      hoverScale(button, "mouseenter", "mouseleave", button, 1.02, 300);
    });

    return () => {
      cleanups.forEach((fn) => fn());
      animations.forEach((a) => a?.pause?.());
    };
  }, []);

  return null;
};

export default AnimeAnimation;
