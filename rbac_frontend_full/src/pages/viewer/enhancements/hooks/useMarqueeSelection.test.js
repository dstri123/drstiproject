import { renderHook } from "@testing-library/react";
import * as THREE from "three";
import { useMarqueeSelection } from "./useMarqueeSelection";

// jsdom has no PointerEvent, so build MouseEvents and attach a pointerId.
function pointer(target, type, { pointerId = 1, ...init } = {}) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init });
  Object.defineProperty(ev, "pointerId", { value: pointerId });
  target.dispatchEvent(ev);
  return ev;
}

// Camera at z=10 looking at the origin; 1000x1000 canvas offset by (100, 50) on the page.
function makeScene() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const canvas = document.createElement("canvas");
  canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 1000, height: 1000, right: 1100, bottom: 1050 });
  Object.defineProperty(canvas, "clientWidth", { value: 1000 });
  Object.defineProperty(canvas, "clientHeight", { value: 1000 });
  canvas.setPointerCapture = jest.fn();
  canvas.releasePointerCapture = jest.fn();
  const controls = { enabled: true };
  return { scene, camera, canvas, controls, sceneData: { scene, camera, renderer: { domElement: canvas }, controls } };
}

function addBox(scene, x, y, name = "") {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial());
  m.position.set(x, y, 0);
  m.name = name;
  scene.add(m);
  scene.updateMatrixWorld(true);
  return m;
}

// Screen (page) coordinates of a world point.
function pageOf(camera, p) {
  const v = p.clone().project(camera);
  return { clientX: Math.round(100 + ((v.x + 1) / 2) * 1000), clientY: Math.round(50 + ((1 - v.y) / 2) * 1000) };
}

function setup() {
  const t = makeScene();
  const overlay = document.createElement("div");
  const overlayRef = { current: overlay };
  const onSelect = jest.fn();
  const hook = renderHook(() => useMarqueeSelection(t.sceneData, { onSelect, overlayRef }));
  return { ...t, overlay, onSelect, hook };
}

describe("useMarqueeSelection", () => {
  test("shift+drag selects visible meshes whose centre falls in the rectangle", () => {
    const { scene, camera, canvas, controls, overlay, onSelect } = setup();
    const left = addBox(scene, -2, 0, "left");
    const right = addBox(scene, 2, 0, "right");
    const hidden = addBox(scene, -2, 0.1);
    hidden.visible = false;
    addBox(scene, -2, -0.1, "my-helper");
    addBox(scene, -2, 0.05, "gizmo-x");
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-2, 0, 0), new THREE.Vector3(-1.9, 0, 0)]));
    scene.add(line);

    const p = pageOf(camera, left.position);
    const down = pointer(canvas, "pointerdown", { clientX: p.clientX - 50, clientY: p.clientY - 50, shiftKey: true, pointerId: 7 });
    expect(down.defaultPrevented).toBe(true);
    expect(controls.enabled).toBe(false);
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(7);

    pointer(canvas, "pointermove", { clientX: p.clientX + 50, clientY: p.clientY + 60, pointerId: 7 });
    expect(overlay.style.display).toBe("block");
    expect(overlay.style.left).toBe(`${p.clientX - 50}px`);
    expect(overlay.style.top).toBe(`${p.clientY - 50}px`);
    expect(overlay.style.width).toBe("100px");
    expect(overlay.style.height).toBe("110px");

    pointer(canvas, "pointerup", { clientX: p.clientX + 50, clientY: p.clientY + 60, pointerId: 7 });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toEqual([left]);
    expect(onSelect.mock.calls[0][0]).not.toContain(right);
    expect(controls.enabled).toBe(true);
    expect(overlay.style.display).toBe("none");
    expect(canvas.releasePointerCapture).toHaveBeenCalledWith(7);
  });

  test("dragging up-left (reversed rectangle) works the same", () => {
    const { scene, camera, canvas, overlay, onSelect } = setup();
    const a = addBox(scene, 0, 0);
    const b = addBox(scene, 1, 1);
    const pa = pageOf(camera, a.position);
    const pb = pageOf(camera, b.position);
    pointer(canvas, "pointerdown", { clientX: pb.clientX + 20, clientY: pb.clientY - 20, shiftKey: true });
    pointer(canvas, "pointermove", { clientX: pa.clientX - 20, clientY: pa.clientY + 20 });
    expect(overlay.style.left).toBe(`${pa.clientX - 20}px`);
    pointer(canvas, "pointerup", { clientX: pa.clientX - 20, clientY: pa.clientY + 20 });
    expect(new Set(onSelect.mock.calls[0][0])).toEqual(new Set([a, b]));
  });

  test("an empty rectangle selects nothing", () => {
    const { scene, canvas, onSelect } = setup();
    addBox(scene, 0, 0);
    pointer(canvas, "pointerdown", { clientX: 110, clientY: 60, shiftKey: true });
    pointer(canvas, "pointermove", { clientX: 150, clientY: 100 });
    pointer(canvas, "pointerup", { clientX: 150, clientY: 100 });
    expect(onSelect).toHaveBeenCalledWith([]);
  });

  test("meshes behind the camera are not selected", () => {
    const { scene, canvas, onSelect } = setup();
    const behind = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial());
    behind.position.set(0, 0, 20);
    scene.add(behind);
    scene.updateMatrixWorld(true);
    pointer(canvas, "pointerdown", { clientX: 100, clientY: 50, shiftKey: true });
    pointer(canvas, "pointermove", { clientX: 1100, clientY: 1050 });
    pointer(canvas, "pointerup", { clientX: 1100, clientY: 1050 });
    expect(onSelect).toHaveBeenCalledWith([]);
  });

  test("a click below the drag threshold restores controls but selects nothing", () => {
    const { scene, canvas, controls, overlay, onSelect } = setup();
    addBox(scene, 0, 0);
    pointer(canvas, "pointerdown", { clientX: 600, clientY: 550, shiftKey: true });
    pointer(canvas, "pointermove", { clientX: 602, clientY: 551 }); // |dx|+|dy| = 3 < 4
    expect(overlay.style.display).toBe("");
    pointer(canvas, "pointerup", { clientX: 602, clientY: 551 });
    expect(onSelect).not.toHaveBeenCalled();
    expect(controls.enabled).toBe(true);
    expect(overlay.style.display).toBe("none");
  });

  test("once dragged, moving back inside the threshold still updates the overlay", () => {
    const { canvas, overlay } = setup();
    pointer(canvas, "pointerdown", { clientX: 600, clientY: 550, shiftKey: true });
    pointer(canvas, "pointermove", { clientX: 620, clientY: 550 });
    pointer(canvas, "pointermove", { clientX: 601, clientY: 550 });
    expect(overlay.style.width).toBe("1px");
  });

  test("ignores pointerdown without shift or with a non-primary button", () => {
    const { canvas, controls, overlay, onSelect } = setup();
    pointer(canvas, "pointerdown", { clientX: 600, clientY: 550 });
    pointer(canvas, "pointerdown", { clientX: 600, clientY: 550, shiftKey: true, button: 2 });
    expect(controls.enabled).toBe(true);
    pointer(canvas, "pointermove", { clientX: 800, clientY: 800 });
    pointer(canvas, "pointerup", { clientX: 800, clientY: 800 });
    expect(overlay.style.display).toBe("");
    expect(onSelect).not.toHaveBeenCalled();
  });

  test("pointerup from a different pointer is ignored", () => {
    const { canvas, controls, onSelect } = setup();
    pointer(canvas, "pointerdown", { clientX: 600, clientY: 550, shiftKey: true, pointerId: 1 });
    pointer(canvas, "pointermove", { clientX: 700, clientY: 650, pointerId: 1 });
    pointer(canvas, "pointerup", { clientX: 700, clientY: 650, pointerId: 2 });
    expect(controls.enabled).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
    pointer(canvas, "pointerup", { clientX: 700, clientY: 650, pointerId: 1 });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  test("works without an overlay ref and survives pointer-capture errors", () => {
    const t = makeScene();
    t.canvas.setPointerCapture = () => { throw new Error("no capture"); };
    t.canvas.releasePointerCapture = () => { throw new Error("no capture"); };
    const onSelect = jest.fn();
    renderHook(() => useMarqueeSelection(t.sceneData, { onSelect }));
    pointer(t.canvas, "pointerdown", { clientX: 100, clientY: 50, shiftKey: true });
    pointer(t.canvas, "pointermove", { clientX: 1100, clientY: 1050 });
    pointer(t.canvas, "pointerup", { clientX: 1100, clientY: 1050 });
    expect(onSelect).toHaveBeenCalledWith([]);
  });

  test("no renderer means no listeners and no crash", () => {
    expect(() => renderHook(() => useMarqueeSelection(null))).not.toThrow();
    expect(() => renderHook(() => useMarqueeSelection({}))).not.toThrow();
  });

  test("listeners are removed on unmount", () => {
    const { canvas, controls, hook } = setup();
    hook.unmount();
    pointer(canvas, "pointerdown", { clientX: 600, clientY: 550, shiftKey: true });
    expect(controls.enabled).toBe(true);
  });
});
