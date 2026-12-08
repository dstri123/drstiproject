import * as THREE from "three";
import { playReveal, fadeGroup } from "./revealAnimation";

// Manual requestAnimationFrame queue driven by a controllable clock.
let now = 0;
let queue = new Map();
let nextId = 1;

function frame(at) {
  now = at;
  const cbs = [...queue.values()];
  queue = new Map();
  cbs.forEach((cb) => cb(now));
}

beforeEach(() => {
  now = 1000;
  queue = new Map();
  nextId = 1;
  jest.spyOn(performance, "now").mockImplementation(() => now);
  window.requestAnimationFrame = jest.fn((cb) => {
    const id = nextId++;
    queue.set(id, cb);
    return id;
  });
  window.cancelAnimationFrame = jest.fn((id) => queue.delete(id));
});

afterEach(() => {
  jest.restoreAllMocks();
});

function box(height = 2, opacity = 1) {
  const mat = new THREE.MeshBasicMaterial({ opacity, transparent: opacity < 1 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, height, 1), mat);
  const group = new THREE.Group();
  group.add(mesh);
  return { group, mesh, mat };
}

describe("playReveal", () => {
  test("missing or empty revealGroup completes immediately", () => {
    const onComplete = jest.fn();
    const cancel = playReveal(null, { onComplete });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(typeof cancel).toBe("function");
    expect(() => cancel()).not.toThrow();

    const empty = new THREE.Group();
    playReveal(null, { revealGroup: empty, onComplete });
    expect(onComplete).toHaveBeenCalledTimes(2);
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
  });

  test("fades the old layer, then raises the clip plane bottom-up, then restores clipping", () => {
    const reveal = box(2); // y from -1 to 1 -> revealMs = max(1800, 600) = 1800
    const prevClips = [new THREE.Plane()];
    reveal.mat.clippingPlanes = prevClips;
    const fade = box(1, 0.8);
    const onComplete = jest.fn();

    playReveal(null, {
      revealGroup: reveal.group,
      fadeGroup: fade.group,
      finalFadeOpacity: 0.2,
      fadeMs: 1000,
      onComplete,
    });

    const plane = reveal.mat.clippingPlanes[0];
    expect(reveal.mat.clippingPlanes).toHaveLength(1);
    expect(plane).not.toBe(prevClips[0]);
    expect(plane.normal.toArray()).toEqual([0, -1, 0]);
    expect(plane.constant).toBeCloseTo(-1.01);

    // Phase 1: halfway through the fade, easeOutCubic(0.5) = 0.875
    frame(1500);
    expect(fade.mat.opacity).toBeCloseTo(0.8 - 0.6 * 0.875);
    expect(fade.mat.transparent).toBe(true);
    expect(plane.constant).toBeCloseTo(-1.01); // not moving yet

    // Phase 2 start: fade snaps to final value
    frame(2000);
    expect(fade.mat.opacity).toBeCloseTo(0.2);
    expect(plane.constant).toBeCloseTo(-1.01);

    // Halfway through the reveal
    frame(2000 + 900);
    expect(plane.constant).toBeCloseTo(0);
    expect(onComplete).not.toHaveBeenCalled();

    // Finished
    frame(2000 + 1800);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(reveal.mat.clippingPlanes).toBe(prevClips);
    expect(fade.mat.opacity).toBe(0.2);
    expect(queue.size).toBe(0);
  });

  test("tall models get a longer reveal, capped at 5s", () => {
    const reveal = box(100);
    const onComplete = jest.fn();
    playReveal(null, { revealGroup: reveal.group, fadeMs: 0, onComplete });
    frame(1000 + 4999);
    expect(onComplete).not.toHaveBeenCalled();
    frame(1000 + 5000);
    expect(onComplete).toHaveBeenCalled();
  });

  test("cancel restores clip planes, snaps the fade and stops the loop without completing", () => {
    const reveal = box(2);
    const fade = box(1, 1);
    const onComplete = jest.fn();
    const cancel = playReveal(null, {
      revealGroup: reveal.group,
      fadeGroup: fade.group,
      finalFadeOpacity: 0.3,
      onComplete,
    });
    frame(1100);
    cancel();
    expect(reveal.mat.clippingPlanes).toBeNull();
    expect(fade.mat.opacity).toBe(0.3);
    expect(fade.mat.transparent).toBe(true);
    expect(window.cancelAnimationFrame).toHaveBeenCalled();
    expect(queue.size).toBe(0);
    expect(onComplete).not.toHaveBeenCalled();

    // second cancel is a no-op
    fade.mat.opacity = 0.9;
    cancel();
    expect(fade.mat.opacity).toBe(0.9);
  });

  test("finalFadeOpacity of 1 leaves fade materials opaque", () => {
    const reveal = box(2);
    const fade = box(1, 0.5);
    playReveal(null, { revealGroup: reveal.group, fadeGroup: fade.group, finalFadeOpacity: 1, fadeMs: 100 });
    frame(1000 + 100 + 1800);
    expect(fade.mat.opacity).toBe(1);
    expect(fade.mat.transparent).toBe(false);
  });
});

describe("fadeGroup", () => {
  test("no group or no materials completes immediately", () => {
    const onComplete = jest.fn();
    fadeGroup(null, 0, 100, onComplete);
    fadeGroup(new THREE.Group(), 0, 100, onComplete);
    expect(onComplete).toHaveBeenCalledTimes(2);
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
  });

  test("linearly interpolates opacity and fires onComplete at the end", () => {
    const { group, mat } = box(1, 1);
    const onComplete = jest.fn();
    fadeGroup(group, 0, 600, onComplete);
    frame(1300);
    expect(mat.opacity).toBeCloseTo(0.5);
    expect(mat.transparent).toBe(true);
    expect(onComplete).not.toHaveBeenCalled();
    frame(1600);
    expect(mat.opacity).toBe(0);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
  });

  test("fading in to 1 clears the transparent flag; default duration is 600ms", () => {
    const { group, mat } = box(1, 0.2);
    fadeGroup(group, 1);
    frame(1599);
    expect(mat.opacity).toBeLessThan(1);
    frame(1600);
    expect(mat.opacity).toBe(1);
    expect(mat.transparent).toBe(false);
  });

  test("cancel stops the animation mid-way", () => {
    const { group, mat } = box(1, 1);
    const onComplete = jest.fn();
    const cancel = fadeGroup(group, 0, 600, onComplete);
    frame(1300);
    cancel();
    frame(1600);
    expect(mat.opacity).toBeCloseTo(0.5);
    expect(onComplete).not.toHaveBeenCalled();
  });

  test("cancel after completion does not cancel anything", () => {
    const { group } = box(1, 1);
    const cancel = fadeGroup(group, 0, 100);
    frame(1100);
    cancel();
    expect(window.cancelAnimationFrame).not.toHaveBeenCalled();
  });
});
