import { renderHook, act } from "@testing-library/react";
import * as THREE from "three";
import useBlenderTransformGizmo from "./useBlenderTransformGizmo";
import { makeTestScene, screenOf } from "../viewer/testScene";

const FOV_SCALE = Math.tan((50 * Math.PI) / 180 / 2) * 0.28; // camera fov is 50

function makeBox(x = 0, y = 0, z = 0) {
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  box.position.set(x, y, z);
  box.updateMatrixWorld(true);
  return box;
}

function setup(selected = makeBox()) {
  const t = makeTestScene();
  const hook = renderHook(({ sel }) => useBlenderTransformGizmo(t.sceneData, sel), {
    initialProps: { sel: selected },
  });
  const gizmo = () => t.scene.children.find((c) => c.renderOrder === 999);
  // The renderer would normally refresh world matrices before raycasting.
  t.scene.updateMatrixWorld(true);
  return { ...t, hook, gizmo, selected };
}

const meshesOf = (root, axis, type) => {
  const out = [];
  root.traverse((c) => {
    if (c.isMesh && c.userData.axis === axis && c.userData.gizmoType === type) out.push(c);
  });
  return out;
};

const mouse = (target, type, coords, extra = {}) =>
  act(() => {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...coords, ...extra }));
  });

describe("useBlenderTransformGizmo", () => {
  test("adds the gizmo to the scene only while an object is selected", () => {
    const { scene, hook, gizmo } = setup(null);
    expect(gizmo()).toBeUndefined();

    hook.rerender({ sel: makeBox() });
    const root = gizmo();
    expect(root).toBeInstanceOf(THREE.Group);
    // 3 arrows + 3 rings + centre sphere
    expect(root.children).toHaveLength(7);
    expect(root.children.filter((c) => c.userData.gizmoType === "translate")).toHaveLength(3);

    hook.rerender({ sel: null });
    expect(scene.children).not.toContain(root);
  });

  test("unmount removes the gizmo from the scene", () => {
    const { scene, hook, gizmo } = setup();
    const root = gizmo();
    hook.unmount();
    expect(scene.children).not.toContain(root);
  });

  test("builds coloured, axis-aligned arrows and rings", () => {
    const { gizmo } = setup();
    const root = gizmo();
    const [xShaft] = meshesOf(root, "x", "translate");
    expect(xShaft.material.color.getHex()).toBe(0xef4444);
    expect(meshesOf(root, "y", "translate")[0].material.color.getHex()).toBe(0x22c55e);
    expect(meshesOf(root, "z", "rotate")[0].material.color.getHex()).toBe(0x3b82f6);
    expect(xShaft.material.depthTest).toBe(false);

    // The x arrow group is rotated to point along +X.
    const tip = new THREE.Vector3(0, 1, 0).applyEuler(xShaft.parent.rotation);
    expect(tip.x).toBeCloseTo(1, 6);
    const zTip = new THREE.Vector3(0, 1, 0).applyEuler(meshesOf(root, "z", "translate")[0].parent.rotation);
    expect(zTip.z).toBeCloseTo(1, 6);
    // Each axis has a shaft, a cone and an invisible hit mesh.
    expect(meshesOf(root, "x", "translate")).toHaveLength(3);
    expect(meshesOf(root, "x", "translate")[2].material.opacity).toBeCloseTo(0.001);
  });

  test("follows the selected object's centre and scales with camera distance", () => {
    const { gizmo, camera } = setup(makeBox(5, 0, 0));
    const root = gizmo();
    expect(root.position.toArray()).toEqual([5, 0, 0]);
    const dist = camera.position.distanceTo(new THREE.Vector3(5, 0, 0));
    expect(root.scale.x).toBeCloseTo(dist * FOV_SCALE, 6);
    expect(root.scale.y).toBeCloseTo(root.scale.x, 9);
  });

  test("keeps tracking the object on later animation frames", async () => {
    const box = makeBox();
    const { gizmo } = setup(box);
    box.position.set(0, 3, 0);
    box.updateMatrixWorld(true);
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(gizmo().position.y).toBeCloseTo(3, 6);
  });

  test("hovering an arrow highlights it and shows a grab cursor; leaving resets", () => {
    const { gizmo, camera, canvas } = setup();
    const root = gizmo();
    const s = root.scale.x;
    // 1.1 along +X is on the X arrow but outside every ring.
    mouse(canvas, "mousemove", screenOf(camera, new THREE.Vector3(1.1 * s, 0, 0)));
    expect(canvas.style.cursor).toBe("grab");
    meshesOf(root, "x", "translate").forEach((m) => {
      expect(m.material.color.getHex()).toBe(0xff8a8a);
      expect(m.material.opacity).toBe(1);
    });
    expect(meshesOf(root, "y", "translate")[0].material.color.getHex()).toBe(0x22c55e);

    mouse(canvas, "mousemove", { clientX: 5, clientY: 5 });
    expect(canvas.style.cursor).toBe("");
    const [shaft, , hit] = meshesOf(root, "x", "translate");
    expect(shaft.material.color.getHex()).toBe(0xef4444);
    expect(shaft.material.opacity).toBe(0.92);
    // NOTE: the reset also applies 0.92 to the "invisible" hit mesh (see report).
    expect(hit.material.opacity).toBe(0.92);
  });

  test("hovering a ring highlights the rotate handle", () => {
    const { gizmo, camera, canvas } = setup();
    const root = gizmo();
    const s = root.scale.x;
    const onRing = new THREE.Vector3(Math.SQRT1_2, Math.SQRT1_2, 0).multiplyScalar(0.9 * s);
    mouse(canvas, "mousemove", screenOf(camera, onRing));
    expect(canvas.style.cursor).toBe("grab");
    expect(meshesOf(root, "z", "rotate")[0].material.color.getHex()).toBe(0x93c5fd);
    expect(meshesOf(root, "z", "translate")[0].material.color.getHex()).toBe(0x3b82f6);
  });

  test("dragging the X arrow moves the object along X and disables orbit controls", () => {
    const { gizmo, camera, canvas, sceneData, selected } = setup();
    const s = gizmo().scale.x;
    const start = screenOf(camera, new THREE.Vector3(1.1 * s, 0, 0));
    mouse(canvas, "mousedown", start);
    expect(sceneData.controlsRef.current.enabled).toBe(false);
    expect(canvas.style.cursor).toBe("grabbing");

    // 100px right on a 1000px canvas = 0.2 NDC; distance 10 → 0.2 * 10 * 1.6
    mouse(canvas, "mousemove", { clientX: start.clientX + 100, clientY: start.clientY });
    expect(selected.position.x).toBeCloseTo(3.2, 6);
    expect(selected.position.y).toBeCloseTo(0, 6);
    expect(selected.position.z).toBeCloseTo(0, 6);

    // Vertical mouse motion is perpendicular to the X axis on screen.
    mouse(canvas, "mousemove", { clientX: start.clientX + 100, clientY: start.clientY + 200 });
    expect(selected.position.x).toBeCloseTo(3.2, 6);

    mouse(window, "mouseup", {});
    expect(sceneData.controlsRef.current.enabled).toBe(true);
    expect(canvas.style.cursor).toBe("");

    // After release, further moves only hover.
    mouse(canvas, "mousemove", { clientX: start.clientX + 300, clientY: start.clientY });
    expect(selected.position.x).toBeCloseTo(3.2, 6);
  });

  test("dragging the Y arrow upward moves the object up", () => {
    const { gizmo, camera, canvas, selected } = setup();
    const s = gizmo().scale.x;
    const start = screenOf(camera, new THREE.Vector3(0, 1.1 * s, 0));
    mouse(canvas, "mousedown", start);
    mouse(canvas, "mousemove", { clientX: start.clientX, clientY: start.clientY - 50 });
    expect(selected.position.y).toBeCloseTo(0.1 * 10 * 1.6, 6);
    expect(selected.position.x).toBeCloseTo(0, 6);
    mouse(window, "mouseup", {});
  });

  test("dragging the Z ring rotates the object about Z", () => {
    const { gizmo, camera, canvas, selected } = setup();
    const s = gizmo().scale.x;
    const onRing = new THREE.Vector3(Math.SQRT1_2, Math.SQRT1_2, 0).multiplyScalar(0.9 * s);
    const start = screenOf(camera, onRing);
    mouse(canvas, "mousedown", start);
    // angle = (dx - 0.3 dy) * 0.025 = 40 * 0.025 = 1 rad
    mouse(canvas, "mousemove", { clientX: start.clientX + 40, clientY: start.clientY });
    const expected = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1);
    expect(selected.quaternion.angleTo(expected)).toBeLessThan(1e-6);
    expect(selected.position.toArray()).toEqual([0, 0, 0]);
    mouse(window, "mouseup", {});
  });

  test("mousedown on empty space or with a non-left button does not start a drag", () => {
    const { gizmo, camera, canvas, sceneData, selected } = setup();
    const s = gizmo().scale.x;
    mouse(canvas, "mousedown", { clientX: 5, clientY: 5 });
    expect(sceneData.controlsRef.current.enabled).toBe(true);

    const onArrow = screenOf(camera, new THREE.Vector3(1.1 * s, 0, 0));
    mouse(canvas, "mousedown", onArrow, { button: 2 });
    expect(sceneData.controlsRef.current.enabled).toBe(true);
    mouse(canvas, "mousemove", { clientX: onArrow.clientX + 100, clientY: onArrow.clientY });
    expect(selected.position.toArray()).toEqual([0, 0, 0]);
  });

  test("a gizmo hit stops the mousedown from reaching other listeners", () => {
    const { gizmo, camera, canvas } = setup();
    document.body.appendChild(canvas);
    const bodyDown = jest.fn();
    document.body.addEventListener("mousedown", bodyDown);
    const s = gizmo().scale.x;
    mouse(canvas, "mousedown", screenOf(camera, new THREE.Vector3(1.1 * s, 0, 0)));
    expect(bodyDown).not.toHaveBeenCalled();
    mouse(canvas, "mousedown", { clientX: 5, clientY: 5 });
    expect(bodyDown).toHaveBeenCalledTimes(1);
    document.body.removeEventListener("mousedown", bodyDown);
    canvas.remove();
    mouse(window, "mouseup", {});
  });

  test("mouse events are ignored when nothing is selected", () => {
    const { camera, canvas, sceneData } = setup(null);
    mouse(canvas, "mousemove", screenOf(camera, new THREE.Vector3(0, 0, 0)));
    mouse(canvas, "mousedown", screenOf(camera, new THREE.Vector3(0, 0, 0)));
    expect(canvas.style.cursor).toBe("");
    expect(sceneData.controlsRef.current.enabled).toBe(true);
  });

  test("listeners are removed on unmount", () => {
    const { gizmo, camera, canvas, hook } = setup();
    const s = gizmo().scale.x;
    const p = screenOf(camera, new THREE.Vector3(1.1 * s, 0, 0));
    hook.unmount();
    mouse(canvas, "mousemove", p);
    expect(canvas.style.cursor).toBe("");
  });

  test("tolerates missing scene, camera and renderer refs", () => {
    const sceneData = { sceneRef: { current: null }, cameraRef: { current: null }, rendererRef: { current: null } };
    const { rerender, unmount } = renderHook(({ sel }) => useBlenderTransformGizmo(sceneData, sel), {
      initialProps: { sel: makeBox() },
    });
    rerender({ sel: null });
    unmount();
  });

  test("works without orbit controls", () => {
    const t = makeTestScene();
    const sceneData = { ...t.sceneData, controlsRef: { current: null } };
    const box = makeBox();
    renderHook(() => useBlenderTransformGizmo(sceneData, box));
    t.scene.updateMatrixWorld(true);
    const root = t.scene.children.find((c) => c.renderOrder === 999);
    const start = screenOf(t.camera, new THREE.Vector3(1.1 * root.scale.x, 0, 0));
    mouse(t.canvas, "mousedown", start);
    mouse(t.canvas, "mousemove", { clientX: start.clientX + 100, clientY: start.clientY });
    expect(box.position.x).toBeCloseTo(3.2, 6);
    mouse(window, "mouseup", {});
    expect(t.canvas.style.cursor).toBe("");
  });
});
