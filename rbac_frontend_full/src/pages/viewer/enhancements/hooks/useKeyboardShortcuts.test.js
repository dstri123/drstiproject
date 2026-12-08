import { renderHook, act } from "@testing-library/react";
import * as THREE from "three";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";

function makeScene({ withMesh = true } = {}) {
  const scene = new THREE.Scene();
  if (withMesh) {
    // 2 x 4 x 6 box centred at (10, 0, 0) -> dist = 6 * 1.6 = 9.6
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 6), new THREE.MeshBasicMaterial());
    mesh.position.set(10, 0, 0);
    scene.add(mesh);
    // hidden meshes are ignored when computing the scene box
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    hidden.position.set(1000, 1000, 1000);
    hidden.visible = false;
    scene.add(hidden);
  }
  scene.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  camera.position.set(0, 0, 10);
  const controls = { target: new THREE.Vector3(), update: jest.fn() };
  return { scene, camera, controls };
}

const press = (init, target = window) => {
  const ev = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(ev);
  });
  return ev;
};

const expectVec = (v, arr) => arr.forEach((n, i) => expect(v.toArray()[i]).toBeCloseTo(n, 5));

describe("useKeyboardShortcuts – view snapping", () => {
  const D = 9.6;
  test.each([
    ["1", "front", [10, 0, D]],
    ["2", "back", [10, 0, -D]],
    ["3", "left", [10 - D, 0, 0]],
    ["4", "right", [10 + D, 0, 0]],
    ["5", "top", [10, D, 0]],
    ["6", "bottom", [10, -D, 0]],
    ["0", "iso", [10 + D * 0.7, D * 0.55, D * 0.7]],
  ])("key %s snaps to %s", (key, view, expected) => {
    const sd = makeScene();
    const onViewChange = jest.fn();
    renderHook(() => useKeyboardShortcuts(sd, { onViewChange }));
    const ev = press({ key });
    expect(ev.defaultPrevented).toBe(true);
    expectVec(sd.controls.target, [10, 0, 0]);
    expectVec(sd.camera.position, expected);
    expect(sd.camera.near).toBeCloseTo(Math.max(D / 500, 0.02));
    expect(sd.camera.far).toBeCloseTo(D * 50);
    expect(sd.controls.update).toHaveBeenCalled();
    expect(onViewChange).toHaveBeenCalledWith(view);
  });

  test("numpad codes map to views regardless of e.key", () => {
    const sd = makeScene();
    const onViewChange = jest.fn();
    renderHook(() => useKeyboardShortcuts(sd, { onViewChange }));
    press({ key: "End", code: "Numpad1" });
    expect(onViewChange).toHaveBeenLastCalledWith("front");
    press({ key: "Insert", code: "Numpad0" });
    expect(onViewChange).toHaveBeenLastCalledWith("iso");
  });

  test("setView with an unknown direction falls back to iso", () => {
    const sd = makeScene();
    const onViewChange = jest.fn();
    const { result } = renderHook(() => useKeyboardShortcuts(sd, { onViewChange }));
    act(() => result.current.setView("diagonal"));
    expectVec(sd.camera.position, [10 + 9.6 * 0.7, 9.6 * 0.55, 9.6 * 0.7]);
    expect(onViewChange).toHaveBeenCalledWith("diagonal");
  });

  test("tiny scenes use a minimum distance of 1.6 and near of 0.02", () => {
    const sd = makeScene({ withMesh: false });
    sd.scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()));
    sd.scene.updateMatrixWorld(true);
    const { result } = renderHook(() => useKeyboardShortcuts(sd));
    act(() => result.current.setView("top"));
    expectVec(sd.camera.position, [0, 1.6, 0]);
    expect(sd.camera.near).toBe(0.02);
  });

  test("does nothing when the scene has no visible meshes", () => {
    const sd = makeScene({ withMesh: false });
    const onViewChange = jest.fn();
    renderHook(() => useKeyboardShortcuts(sd, { onViewChange }));
    press({ key: "1" });
    expectVec(sd.camera.position, [0, 0, 10]);
    expect(onViewChange).not.toHaveBeenCalled();
  });

  test("does nothing without camera/controls or scene", () => {
    const onViewChange = jest.fn();
    const { result } = renderHook(() => useKeyboardShortcuts(null, { onViewChange }));
    expect(() => act(() => result.current.setView("front"))).not.toThrow();
    expect(() => act(() => result.current.orbitByKey("left", false))).not.toThrow();
    const sd = makeScene();
    renderHook(() => useKeyboardShortcuts({ camera: sd.camera, controls: sd.controls }, { onViewChange }));
    press({ key: "1" });
    expect(onViewChange).not.toHaveBeenCalled();
  });
});

describe("useKeyboardShortcuts – guards", () => {
  function setup(options) {
    const sd = makeScene();
    const onViewChange = jest.fn();
    const hook = renderHook(() => useKeyboardShortcuts(sd, { onViewChange, ...options }));
    return { sd, onViewChange, ...hook };
  }

  test("disabled option ignores keys", () => {
    const { onViewChange, sd } = setup({ enabled: false });
    expect(press({ key: "1" }).defaultPrevented).toBe(false);
    press({ key: "ArrowLeft" });
    expect(onViewChange).not.toHaveBeenCalled();
    expectVec(sd.camera.position, [0, 0, 10]);
  });

  test("modifier keys (ctrl/meta/alt) and shift+digit are ignored", () => {
    const { onViewChange } = setup();
    press({ key: "1", ctrlKey: true });
    press({ key: "1", metaKey: true });
    press({ key: "1", altKey: true });
    press({ key: "1", shiftKey: true });
    expect(onViewChange).not.toHaveBeenCalled();
  });

  test.each(["input", "textarea", "select"])("typing in <%s> is ignored", (tag) => {
    const { onViewChange } = setup();
    const el = document.createElement(tag);
    document.body.appendChild(el);
    press({ key: "1" }, el);
    el.remove();
    expect(onViewChange).not.toHaveBeenCalled();
  });

  test("unrelated keys are not prevented", () => {
    setup();
    expect(press({ key: "q" }).defaultPrevented).toBe(false);
  });

  test("listener is removed on unmount", () => {
    const { onViewChange, unmount } = setup();
    unmount();
    press({ key: "1" });
    expect(onViewChange).not.toHaveBeenCalled();
  });
});

describe("useKeyboardShortcuts – arrow orbit", () => {
  function setup() {
    const sd = makeScene();
    sd.camera.position.set(0, 0, 10);
    sd.camera.lookAt(0, 0, 0);
    renderHook(() => useKeyboardShortcuts(sd));
    return sd;
  }
  const STEP = Math.PI / 36;

  test("left/right yaw by 5° around the target at constant distance", () => {
    const sd = setup();
    const ev = press({ key: "ArrowRight" });
    expect(ev.defaultPrevented).toBe(true);
    expectVec(sd.camera.position, [10 * Math.sin(STEP), 0, 10 * Math.cos(STEP)]);
    press({ key: "ArrowLeft" });
    press({ key: "ArrowLeft" });
    expectVec(sd.camera.position, [-10 * Math.sin(STEP), 0, 10 * Math.cos(STEP)]);
    expect(sd.camera.position.length()).toBeCloseTo(10);
    expect(sd.controls.update).toHaveBeenCalled();
  });

  test("up/down pitch by 5°", () => {
    const sd = setup();
    press({ key: "ArrowUp" });
    expect(sd.camera.position.y).toBeCloseTo(10 * Math.sin(STEP));
    press({ key: "ArrowDown" });
    press({ key: "ArrowDown" });
    expect(sd.camera.position.y).toBeCloseTo(-10 * Math.sin(STEP));
  });

  test("pitch is clamped near the poles", () => {
    const sd = setup();
    for (let i = 0; i < 40; i++) press({ key: "ArrowUp" });
    const phiTop = new THREE.Spherical().setFromVector3(sd.camera.position).phi;
    expect(phiTop).toBeCloseTo(0.05);
    for (let i = 0; i < 80; i++) press({ key: "ArrowDown" });
    const phiBottom = new THREE.Spherical().setFromVector3(sd.camera.position).phi;
    expect(phiBottom).toBeCloseTo(Math.PI - 0.05);
  });

  test("shift+up/down dollies in and out", () => {
    const sd = setup();
    press({ key: "ArrowUp", shiftKey: true });
    expectVec(sd.camera.position, [0, 0, 10 / 1.12]);
    press({ key: "ArrowDown", shiftKey: true });
    expectVec(sd.camera.position, [0, 0, 10]);
  });

  test("shift+left/right strafes both camera and target", () => {
    const sd = setup();
    press({ key: "ArrowRight", shiftKey: true });
    // looking down -Z, right is +X; pan = 5% of distance
    expectVec(sd.camera.position, [0.5, 0, 10]);
    expectVec(sd.controls.target, [0.5, 0, 0]);
    press({ key: "ArrowLeft", shiftKey: true });
    expectVec(sd.camera.position, [0, 0, 10]);
    expectVec(sd.controls.target, [0, 0, 0]);
  });
});
