import * as THREE from "three";
import { makeTestScene, screenOf, clickAt } from "./testScene";

// testScene.js is a shared helper for the viewer hook tests; these checks
// pin down the geometry those tests rely on.
describe("testScene helper", () => {
  test("makeTestScene builds a camera at z=10 looking at the origin", () => {
    const { scene, camera, canvas, sceneData } = makeTestScene();
    expect(scene).toBeInstanceOf(THREE.Scene);
    expect(camera.position.toArray()).toEqual([0, 0, 10]);
    const dir = camera.getWorldDirection(new THREE.Vector3());
    expect(dir.z).toBeCloseTo(-1, 6);
    expect(canvas.getBoundingClientRect()).toMatchObject({ left: 0, top: 0, width: 1000, height: 1000 });

    expect(sceneData.sceneRef.current).toBe(scene);
    expect(sceneData.cameraRef.current).toBe(camera);
    expect(sceneData.rendererRef.current.domElement).toBe(canvas);
    expect(sceneData.controlsRef.current.enabled).toBe(true);
    expect(sceneData.controlsRef.current.target).toBeInstanceOf(THREE.Vector3);
    expect(() => sceneData.controlsRef.current.update()).not.toThrow();
    expect(sceneData.sceneReady).toBe(true);
  });

  test("each call returns a fresh scene", () => {
    expect(makeTestScene().scene).not.toBe(makeTestScene().scene);
  });

  test("screenOf maps the origin to the canvas centre and +X/+Y to right/up", () => {
    const { camera } = makeTestScene();
    expect(screenOf(camera, new THREE.Vector3(0, 0, 0))).toEqual({ clientX: 500, clientY: 500 });
    const right = screenOf(camera, new THREE.Vector3(1, 0, 0));
    const up = screenOf(camera, new THREE.Vector3(0, 1, 0));
    expect(right.clientX).toBeGreaterThan(500);
    expect(right.clientY).toBe(500);
    expect(up.clientY).toBeLessThan(500);
    expect(up.clientX).toBe(500);
  });

  test("screenOf does not mutate the input vector", () => {
    const { camera } = makeTestScene();
    const p = new THREE.Vector3(1, 2, 3);
    screenOf(camera, p);
    expect(p.toArray()).toEqual([1, 2, 3]);
  });

  test("clickAt dispatches a bubbling left-button mouse event", () => {
    const { canvas } = makeTestScene();
    document.body.appendChild(canvas);
    const onBody = jest.fn();
    document.body.addEventListener("mousedown", onBody);
    const ev = clickAt(canvas, { clientX: 12, clientY: 34 }, "mousedown");
    expect(ev).toBeInstanceOf(MouseEvent);
    expect(ev.type).toBe("mousedown");
    expect(onBody).toHaveBeenCalledTimes(1);
    expect(onBody.mock.calls[0][0]).toMatchObject({ clientX: 12, clientY: 34, button: 0 });
    document.body.removeEventListener("mousedown", onBody);
    canvas.remove();
  });

  test("clickAt defaults to a click event", () => {
    const { canvas } = makeTestScene();
    const onClick = jest.fn();
    canvas.addEventListener("click", onClick);
    expect(clickAt(canvas, {}).type).toBe("click");
    expect(onClick).toHaveBeenCalled();
  });
});
