import { act, fireEvent, render, screen } from "@testing-library/react";
import * as THREE from "three";
import BIMLayers3D from "./BIMLayers3D";

// jsdom has no WebGL. Replace three with lightweight stand-ins that keep the
// scene graph, positions and rotations so the component's logic can be checked.
jest.mock("three", () => {
  const vec = () => ({
    x: 0,
    y: 0,
    z: 0,
    set(x, y, z) {
      this.x = x;
      this.y = y;
      this.z = z;
    },
  });
  class Object3D {
    constructor(...args) {
      this.args = args;
      this.children = [];
      this.position = vec();
      this.rotation = vec();
      this.name = "";
    }
    add(child) {
      this.children.push(child);
    }
  }
  class PerspectiveCamera extends Object3D {
    constructor(fov, aspect, near, far) {
      super(fov, aspect, near, far);
      this.aspect = aspect;
      this.updateProjectionMatrix = jest.fn();
      mockState.camera = this;
    }
  }
  class WebGLRenderer {
    constructor(opts) {
      this.opts = opts;
      this.domElement = global.document.createElement("canvas");
      this.shadowMap = {};
      this.setSize = jest.fn();
      this.setPixelRatio = jest.fn();
      this.render = jest.fn();
      this.dispose = jest.fn();
      mockState.renderer = this;
    }
  }
  class DirectionalLight extends Object3D {
    constructor(...a) {
      super(...a);
      this.shadow = { camera: {} };
    }
  }
  class Scene extends Object3D {
    constructor() {
      super();
      mockState.scene = this;
    }
  }
  class BufferGeometry {
    constructor() {
      this.attributes = {};
    }
    setAttribute(name, attr) {
      this.attributes[name] = attr;
    }
  }
  class Plain {
    constructor(...args) {
      this.args = args;
    }
  }
  const mockState = {};
  return {
    __esModule: true,
    __state: mockState,
    Scene,
    Color: Plain,
    PerspectiveCamera,
    WebGLRenderer,
    AmbientLight: Object3D,
    DirectionalLight,
    Group: Object3D,
    Mesh: Object3D,
    Points: Object3D,
    BoxGeometry: Plain,
    CylinderGeometry: Plain,
    MeshPhongMaterial: Plain,
    PointsMaterial: Plain,
    BufferAttribute: Plain,
    BufferGeometry,
  };
});

const state = THREE.__state;
let frames;
let size;
beforeEach(() => {
  frames = [];
  size = { w: 400, h: 200 };
  jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
  jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  jest.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => size.w);
  jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => size.h);
});
afterEach(() => {
  jest.restoreAllMocks();
});

const layerGroup = () => state.scene.children.find((c) => c.children.length === 6);
function step(n = 1) {
  for (let i = 0; i < n; i++) {
    const cb = frames.shift();
    act(() => cb());
  }
}

test("mounts a WebGL canvas sized to its container and shows the controls hint", () => {
  const { container } = render(<BIMLayers3D />);
  const canvas = container.querySelector("canvas");
  expect(canvas).toBe(state.renderer.domElement);
  expect(state.renderer.opts).toEqual({ antialias: true, alpha: true });
  expect(state.renderer.setSize).toHaveBeenCalledWith(400, 200);
  expect(state.renderer.shadowMap.enabled).toBe(true);
  expect(state.camera.aspect).toBe(2);
  expect(state.camera.position).toMatchObject({ x: 0, y: 12, z: 8 });
  expect(screen.getByText(/Drag to rotate/)).toBeInTheDocument();
});

test("builds the six BIM layers stacked bottom to top", () => {
  render(<BIMLayers3D />);
  const layers = layerGroup().children;
  expect(layers.map((l) => [l.name, l.position.y])).toEqual([
    ["Foundation Layer", 0],
    ["Architectural Layer", 3.5],
    ["MEP Systems Layer", 7],
    ["Structural Layer", 10.5],
    ["BIM Model", 14],
    ["Point Cloud", 17.5],
  ]);
  const cloud = layers[5].children.find((c) => c.args[0]?.attributes);
  expect(cloud.args[0].attributes.position.args[0]).toHaveLength(900);
  expect(cloud.args[0].attributes.color.args[1]).toBe(3);
});

test("renders every frame and slowly auto-rotates", () => {
  render(<BIMLayers3D />);
  expect(state.renderer.render).toHaveBeenCalledWith(state.scene, state.camera);
  const group = layerGroup();
  const before = group.rotation.y;
  step(50);
  expect(state.renderer.render).toHaveBeenCalledTimes(51);
  expect(frames).toHaveLength(1);
  // eased from the initial 0.5 toward the slowly growing target
  expect(group.rotation.y).not.toBe(before);
  expect(group.rotation.x).toBeGreaterThan(0);
  expect(group.rotation.x).toBeLessThan(0.3);
});

test("dragging rotates the model; moving without a press does nothing", () => {
  render(<BIMLayers3D />);
  const canvas = state.renderer.domElement;
  const group = layerGroup();
  fireEvent.mouseMove(canvas, { clientX: 500, clientY: 500 });
  step(200);
  expect(group.rotation.y).toBeCloseTo(0.2, 1); // auto-rotate target 200 * 0.001

  fireEvent.mouseDown(canvas, { clientX: 0, clientY: 0 });
  fireEvent.mouseMove(canvas, { clientX: 100, clientY: 50 });
  step(200);
  // +1 rad around Y from the drag, -0.5 around X; auto-rotate paused
  expect(group.rotation.y).toBeCloseTo(0.2 + 1, 1);
  expect(group.rotation.x).toBeCloseTo(-0.5, 3);
});

test("auto-rotate resumes 3 seconds after releasing the mouse", () => {
  // Capture the resume timer directly (fake timers would also replace the rAF spy).
  const timeouts = [];
  jest.spyOn(window, "setTimeout").mockImplementation((cb, ms) => timeouts.push([cb, ms]));
  render(<BIMLayers3D />);
  const canvas = state.renderer.domElement;
  const group = layerGroup();
  fireEvent.mouseDown(canvas, { clientX: 0, clientY: 0 });
  fireEvent.mouseUp(canvas);
  step(300);
  const paused = group.rotation.y;
  step(10);
  expect(group.rotation.y).toBeCloseTo(paused, 6);
  expect(timeouts.map(([, ms]) => ms)).toEqual([3000]);
  act(() => timeouts[0][0]());
  step(10);
  expect(group.rotation.y).toBeGreaterThan(paused + 0.001);
});

test("wheel zooms the camera within 6..25 and blocks page scroll", () => {
  render(<BIMLayers3D />);
  const canvas = state.renderer.domElement;
  expect(fireEvent.wheel(canvas, { deltaY: 1 })).toBe(false); // preventDefault called
  expect(state.camera.position.z).toBeCloseTo(8.8);
  fireEvent.wheel(canvas, { deltaY: -1 });
  expect(state.camera.position.z).toBeCloseTo(8);
  for (let i = 0; i < 40; i++) fireEvent.wheel(canvas, { deltaY: 1 });
  expect(state.camera.position.z).toBe(25);
  for (let i = 0; i < 40; i++) fireEvent.wheel(canvas, { deltaY: -1 });
  expect(state.camera.position.z).toBe(6);
});

test("window resize updates the camera aspect and renderer size", () => {
  render(<BIMLayers3D />);
  size = { w: 300, h: 300 };
  act(() => window.dispatchEvent(new Event("resize")));
  expect(state.camera.aspect).toBe(1);
  expect(state.camera.updateProjectionMatrix).toHaveBeenCalled();
  expect(state.renderer.setSize).toHaveBeenLastCalledWith(300, 300);
});

test("resize falls back to the initial size when the container reports 0", () => {
  render(<BIMLayers3D />);
  size = { w: 0, h: 0 };
  act(() => window.dispatchEvent(new Event("resize")));
  expect(state.renderer.setSize).toHaveBeenLastCalledWith(400, 200);
});

test("unmount removes the canvas, disposes the renderer and detaches listeners", () => {
  const winRemove = jest.spyOn(window, "removeEventListener");
  const { container, unmount } = render(<BIMLayers3D />);
  const renderer = state.renderer;
  const canvasRemove = jest.spyOn(renderer.domElement, "removeEventListener");
  unmount();
  expect(container.querySelector("canvas")).toBeNull();
  expect(renderer.dispose).toHaveBeenCalledTimes(1);
  expect(winRemove).toHaveBeenCalledWith("resize", expect.any(Function));
  expect(canvasRemove.mock.calls.map((c) => c[0]).sort()).toEqual(["mousedown", "mousemove", "mouseup", "wheel"]);
});

test("unmount cancels the latest animation frame and the resume timer", () => {
  jest.spyOn(window, "clearTimeout");
  const { unmount } = render(<BIMLayers3D />);
  step(2);
  const ids = window.requestAnimationFrame.mock.results.map((r) => r.value);
  unmount();
  expect(window.cancelAnimationFrame).toHaveBeenCalledWith(ids[ids.length - 1]);
  expect(window.clearTimeout).toHaveBeenCalled();
});
