import { renderHook, act } from "@testing-library/react";
import * as THREE from "three";
import { useWalkMode } from "./useWalkMode";

// jsdom cannot do pointer lock: replace PointerLockControls with a recorder.
// (A plain class rather than jest.fn(), because CRA's resetMocks would wipe a
// mockImplementation before every test.)
const mockPlcInstances = [];
jest.mock("three/examples/jsm/controls/PointerLockControls", () => ({
  PointerLockControls: class {
    constructor(camera, domElement) {
      this.camera = camera;
      this.domElement = domElement;
      this.isLocked = false;
      this.listeners = {};
      this.lock = jest.fn(() => { this.isLocked = true; });
      this.unlock = jest.fn(() => { this.isLocked = false; });
      this.disconnect = jest.fn();
      this.addEventListener = (type, fn) => { this.listeners[type] = fn; };
      mockPlcInstances.push(this);
    }
  },
}));

// Manual requestAnimationFrame queue.
let rafQueue;
let rafId;
function frame(time) {
  const cbs = [...rafQueue.values()];
  rafQueue = new Map();
  act(() => cbs.forEach((cb) => cb(time)));
}
// Run frames 100 ms apart (delta is capped at 0.1 s).
function runFrames(n, start = 1000) {
  for (let i = 0; i < n; i++) frame(start + i * 100);
}

beforeEach(() => {
  mockPlcInstances.length = 0;
  rafQueue = new Map();
  rafId = 1;
  window.requestAnimationFrame = jest.fn((cb) => { const id = rafId++; rafQueue.set(id, cb); return id; });
  window.cancelAnimationFrame = jest.fn((id) => rafQueue.delete(id));
});

function floorMesh(y = 0, size = 100) {
  const g = new THREE.PlaneGeometry(size, size);
  g.rotateX(-Math.PI / 2); // normal +Y
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  m.position.y = y;
  return m;
}

function boxMesh(w, h, d, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
  m.position.set(x, y, z);
  return m;
}

function makeWorld(build = () => {}) {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  camera.position.set(0, 10, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const canvas = document.createElement("canvas");
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 1000, right: 1000, bottom: 1000 });
  const controls = { enabled: true, target: new THREE.Vector3(1, 2, 3), update: jest.fn() };
  const bimModel = new THREE.Group();
  build(bimModel);
  bimModel.updateMatrixWorld(true);
  return {
    camera,
    canvas,
    controls,
    bimModel,
    sceneData: { camera, controls, renderer: { domElement: canvas } },
    modelData: { bimModel, pcModel: null },
  };
}

function setup(build = (g) => g.add(floorMesh(0)), { modelData } = {}) {
  const w = makeWorld(build);
  const hook = renderHook(() => useWalkMode(w.sceneData, modelData === undefined ? w.modelData : modelData));
  const onStatus = jest.fn();
  const onEnter = jest.fn();
  const onExit = jest.fn();
  hook.result.current.onStatus(onStatus);
  hook.result.current.onEnter(onEnter);
  hook.result.current.onExit(onExit);
  return { ...w, hook, onStatus, onEnter, onExit, api: () => hook.result.current };
}

const click = (canvas, coords = { clientX: 500, clientY: 500 }) =>
  act(() => { canvas.dispatchEvent(new MouseEvent("click", { bubbles: true, ...coords })); });

const key = (type, k) => {
  const ev = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true });
  act(() => { window.dispatchEvent(ev); });
  return ev;
};

// Enter walk mode and place the walker on the floor at the origin.
function enterAndPlace(t) {
  act(() => t.api().enterWalk());
  click(t.canvas);
  return t;
}

describe("useWalkMode – enter / exit", () => {
  test("enterWalk disables orbit controls, creates pointer-lock controls and starts the loop", () => {
    const t = setup();
    act(() => t.api().enterWalk());
    expect(t.controls.enabled).toBe(false);
    expect(mockPlcInstances).toHaveLength(1);
    expect(mockPlcInstances[0].camera).toBe(t.camera);
    expect(mockPlcInstances[0].domElement).toBe(t.canvas);
    expect(t.onStatus).toHaveBeenLastCalledWith("Click on a floor surface to place yourself");
    expect(t.onEnter).toHaveBeenCalledTimes(1);
    expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);

    // entering twice is a no-op
    act(() => t.api().enterWalk());
    expect(mockPlcInstances).toHaveLength(1);
    expect(t.onEnter).toHaveBeenCalledTimes(1);
  });

  test("enterWalk is a no-op without camera, controls or renderer", () => {
    for (const sd of [null, {}, { camera: new THREE.PerspectiveCamera() }]) {
      const { result } = renderHook(() => useWalkMode(sd, null));
      act(() => result.current.enterWalk());
      act(() => result.current.toggle());
    }
    expect(mockPlcInstances).toHaveLength(0);
  });

  test("exitWalk restores the saved camera and controls", () => {
    const t = setup();
    const pos = t.camera.position.clone();
    const quat = t.camera.quaternion.clone();
    enterAndPlace(t);
    expect(t.camera.position.equals(pos)).toBe(false);
    t.controls.target.set(9, 9, 9);
    const plc = mockPlcInstances[0];
    expect(plc.isLocked).toBe(true);

    act(() => t.api().exitWalk());
    expect(plc.unlock).toHaveBeenCalled();
    expect(plc.disconnect).toHaveBeenCalled();
    expect(t.controls.enabled).toBe(true);
    expect(t.camera.position.equals(pos)).toBe(true);
    expect(t.camera.quaternion.equals(quat)).toBe(true);
    expect(t.controls.target.toArray()).toEqual([1, 2, 3]);
    expect(t.controls.update).toHaveBeenCalled();
    expect(t.onStatus).toHaveBeenLastCalledWith("");
    expect(t.onExit).toHaveBeenCalledTimes(1);
    expect(rafQueue.size).toBe(0);

    // exiting again is a no-op
    act(() => t.api().exitWalk());
    expect(t.onExit).toHaveBeenCalledTimes(1);
  });

  test("toggle alternates between entering and exiting", () => {
    const t = setup();
    act(() => t.api().toggle());
    expect(t.onEnter).toHaveBeenCalledTimes(1);
    act(() => t.api().toggle());
    expect(t.onExit).toHaveBeenCalledTimes(1);
    expect(t.controls.enabled).toBe(true);
  });

  // Documents current behaviour: isWalking is read from a ref and no state is
  // set, so it only reflects the change after some unrelated re-render.
  test("isWalking is not reactive (stale until the next render)", () => {
    const t = setup();
    expect(t.api().isWalking).toBe(false);
    act(() => t.api().toggle());
    expect(t.api().isWalking).toBe(false);
    t.hook.rerender();
    expect(t.api().isWalking).toBe(true);
  });

  test("Escape exits walk mode; unmount also exits", () => {
    const t = setup();
    act(() => t.api().enterWalk());
    key("keydown", "Escape");
    expect(t.onExit).toHaveBeenCalledTimes(1);
    expect(t.controls.enabled).toBe(true);

    act(() => t.api().enterWalk());
    t.hook.unmount();
    expect(t.onExit).toHaveBeenCalledTimes(2);
    expect(t.controls.enabled).toBe(true);
  });

  test("pointer-lock 'unlock' asks the user to click to re-lock only once placed", () => {
    const t = setup();
    act(() => t.api().enterWalk());
    const plc = mockPlcInstances[0];
    t.onStatus.mockClear();
    act(() => plc.listeners.unlock());
    expect(t.onStatus).not.toHaveBeenCalled();
    click(t.canvas);
    act(() => plc.listeners.unlock());
    expect(t.onStatus).toHaveBeenLastCalledWith("Click viewport to re-lock cursor");
  });
});

describe("useWalkMode – placement by click", () => {
  test("clicking the floor places the eye 1.65 above it, looking horizontally, and locks the pointer", () => {
    const t = setup();
    enterAndPlace(t);
    expect(t.camera.position.x).toBeCloseTo(0);
    expect(t.camera.position.y).toBeCloseTo(1.65);
    expect(t.camera.position.z).toBeCloseTo(0);
    const dir = t.camera.getWorldDirection(new THREE.Vector3());
    expect(dir.y).toBeCloseTo(0);
    expect(dir.z).toBeCloseTo(-1);
    expect(mockPlcInstances[0].lock).toHaveBeenCalledTimes(1);
    expect(t.onStatus).toHaveBeenLastCalledWith("Walking — WASD to move, Space to jump, Shift to run, Esc to exit");
  });

  test("clicking again once placed only re-locks the pointer", () => {
    const t = setup();
    enterAndPlace(t);
    const plc = mockPlcInstances[0];
    plc.isLocked = false;
    const before = t.camera.position.clone();
    click(t.canvas, { clientX: 100, clientY: 900 });
    expect(plc.lock).toHaveBeenCalledTimes(2);
    expect(t.camera.position.equals(before)).toBe(true);
    // already locked -> no extra lock call
    click(t.canvas);
    expect(plc.lock).toHaveBeenCalledTimes(2);
  });

  test("clicking empty space asks for a surface", () => {
    const t = setup((g) => g.add(floorMesh(0, 10)));
    act(() => t.api().enterWalk());
    click(t.canvas, { clientX: 500, clientY: 1 }); // sky
    expect(t.onStatus).toHaveBeenLastCalledWith("Click a floor or surface to start walking");
    expect(mockPlcInstances[0].lock).not.toHaveBeenCalled();
  });

  test("clicks are ignored when walk mode is not active", () => {
    const t = setup();
    const before = t.camera.position.clone();
    click(t.canvas);
    expect(t.camera.position.equals(before)).toBe(true);
    expect(t.onStatus).not.toHaveBeenCalled();
  });

  test("downward-facing surfaces are skipped when searching for the floor", () => {
    const t = setup((g) => {
      g.add(floorMesh(0));
      const ceiling = floorMesh(3);
      ceiling.geometry.rotateX(Math.PI); // normal now -Y
      g.add(ceiling);
    });
    enterAndPlace(t);
    // the click ray hits the ceiling first, but we land on the floor below it
    expect(t.camera.position.y).toBeCloseTo(1.65);
  });

  test("clicking a wall with no floor below falls back to the last floor height", () => {
    const t = setup((g) => {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshBasicMaterial());
      wall.position.z = -5; // vertical plane facing +Z
      g.add(wall);
    });
    enterAndPlace(t);
    expect(t.camera.position.y).toBeCloseTo(1.65);
    expect(t.camera.position.z).toBeCloseTo(-5);
  });

  test("hidden BIM meshes are not collision targets; a point-cloud mesh is", () => {
    const t = setup((g) => {
      g.add(floorMesh(0));
      const hiddenFloor = floorMesh(2);
      hiddenFloor.visible = false;
      g.add(hiddenFloor);
    });
    enterAndPlace(t);
    expect(t.camera.position.y).toBeCloseTo(1.65);

    const w = makeWorld();
    const pc = floorMesh(1);
    pc.updateMatrixWorld(true);
    const { result } = renderHook(() => useWalkMode(w.sceneData, { bimModel: null, pcModel: pc }));
    act(() => result.current.enterWalk());
    click(w.canvas);
    expect(w.camera.position.y).toBeCloseTo(2.65);
  });

  test("without model data there is nothing to click on", () => {
    const t = setup(undefined, { modelData: null });
    const onStatus = t.onStatus;
    act(() => t.api().enterWalk());
    click(t.canvas);
    expect(onStatus).toHaveBeenLastCalledWith("Click a floor or surface to start walking");
  });
});

describe("useWalkMode – movement loop", () => {
  test("keys are ignored (not prevented) while not walking", () => {
    setup();
    expect(key("keydown", "w").defaultPrevented).toBe(false);
  });

  test("W walks forward at 2 m/s; keyup stops", () => {
    const t = setup();
    enterAndPlace(t);
    expect(key("keydown", "w").defaultPrevented).toBe(true);
    runFrames(6); // first frame has delta 0, then 5 x 0.1 s
    expect(t.camera.position.z).toBeCloseTo(-1.0);
    expect(t.camera.position.y).toBeCloseTo(1.65);
    key("keyup", "w");
    runFrames(3, 2000);
    expect(t.camera.position.z).toBeCloseTo(-1.0);
  });

  test.each([
    ["s", [0, 0, 0.2]],
    ["ArrowDown", [0, 0, 0.2]],
    ["ArrowUp", [0, 0, -0.2]],
    ["d", [0.2, 0, 0]],
    ["ArrowRight", [0.2, 0, 0]],
    ["a", [-0.2, 0, 0]],
    ["ArrowLeft", [-0.2, 0, 0]],
  ])("%s moves in the expected direction", (k, [x, , z]) => {
    const t = setup();
    enterAndPlace(t);
    const ev = key("keydown", k);
    expect(ev.defaultPrevented).toBe(true);
    runFrames(2);
    expect(t.camera.position.x).toBeCloseTo(x);
    expect(t.camera.position.z).toBeCloseTo(z);
  });

  test("Shift runs 2.5x faster and diagonal movement is normalised", () => {
    const t = setup();
    enterAndPlace(t);
    key("keydown", "w");
    key("keydown", "Shift");
    runFrames(2);
    expect(t.camera.position.z).toBeCloseTo(-0.5);
    key("keyup", "Shift");
    key("keydown", "d");
    frame(2000); // one 0.1 s step
    const moved = Math.hypot(t.camera.position.x, t.camera.position.z + 0.5);
    expect(moved).toBeCloseTo(0.2);
    expect(t.camera.position.x).toBeCloseTo(0.2 / Math.SQRT2);
  });

  test("large frame gaps are capped at 0.1 s", () => {
    const t = setup();
    enterAndPlace(t);
    key("keydown", "w");
    frame(1000);
    frame(6000);
    expect(t.camera.position.z).toBeCloseTo(-0.2);
  });

  test("walls stop the walker at the collision radius", () => {
    const t = setup((g) => {
      g.add(floorMesh(0));
      g.add(boxMesh(10, 3, 0.2, 0, 1.5, -2)); // front face at z = -1.9
    });
    enterAndPlace(t);
    key("keydown", "w");
    runFrames(30);
    expect(t.camera.position.z).toBeCloseTo(-1.6);
  });

  test("doors (surf_id IFC_DOOR) do not block movement", () => {
    const t = setup((g) => {
      g.add(floorMesh(0));
      const door = boxMesh(10, 3, 0.2, 0, 1.5, -2);
      door.userData.surf_id = "IFC_DOOR";
      g.add(door);
    });
    enterAndPlace(t);
    key("keydown", "w");
    runFrames(21);
    expect(t.camera.position.z).toBeCloseTo(-4);
  });

  test("small steps are climbed automatically", () => {
    const t = setup((g) => {
      g.add(floorMesh(0));
      g.add(boxMesh(10, 0.3, 10, 0, 0.15, -6)); // step top at y = 0.3 from z = -1
    });
    enterAndPlace(t);
    key("keydown", "w");
    runFrames(11);
    expect(t.camera.position.z).toBeCloseTo(-2);
    expect(t.camera.position.y).toBeCloseTo(1.95);
  });

  test("Space jumps and gravity brings the walker back down", () => {
    const t = setup();
    enterAndPlace(t);
    expect(key("keydown", " ").defaultPrevented).toBe(true);
    // Launch (4.5 m/s) happens on the first frame that finds the walker grounded;
    // depending on float rounding of the floor hit that is frame 1 or 2.
    frame(1000);
    frame(1100);
    frame(1200);
    expect(t.camera.position.y).toBeGreaterThan(1.9);
    key("keyup", " ");
    let peak = 0;
    for (let i = 3; i < 30; i++) {
      frame(1000 + i * 100);
      peak = Math.max(peak, t.camera.position.y);
    }
    expect(peak).toBeGreaterThan(2.4);
    expect(t.camera.position.y).toBeCloseTo(1.65);
  });

  test("gravity pulls a raised walker down to eye height", () => {
    const t = setup();
    enterAndPlace(t);
    t.camera.position.y = 6;
    runFrames(3);
    const mid = t.camera.position.y;
    expect(mid).toBeLessThan(6);
    expect(mid).toBeGreaterThan(1.65);
    runFrames(40, 2000);
    expect(t.camera.position.y).toBeCloseTo(1.65);
  });

  test("exiting stops the animation loop", () => {
    const t = setup();
    enterAndPlace(t);
    frame(1000);
    expect(rafQueue.size).toBe(1);
    act(() => t.api().exitWalk());
    expect(window.cancelAnimationFrame).toHaveBeenCalled();
    expect(rafQueue.size).toBe(0);
  });

  // Documents current behaviour: animate() returns without re-scheduling while
  // the walker is not yet placed, and placeWalker() never restarts the loop.
  // So if a frame elapses before the user clicks the floor, movement never runs.
  test("loop keeps waiting through frames before placement, then moves", () => {
    const t = setup();
    act(() => t.api().enterWalk());
    frame(500); // before placement
    expect(rafQueue.size).toBe(1);
    click(t.canvas);
    key("keydown", "w");
    runFrames(6);
    expect(t.camera.position.z).toBeLessThan(-0.5);
  });
});
