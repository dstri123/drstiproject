import { renderHook, act, waitFor } from "@testing-library/react";
import * as THREE from "three";
import useDisplaySettings, {
  DEFAULT_SETTINGS,
  fitCover,
  flattenColor,
  loadSettings,
} from "./useDisplaySettings";
import { applyHiddenElements } from "./elementVisibility";
import { setViewerTheme } from "../../styles/viewerTheme";

const KEY = "viewer.displaySettings";
const RealImage = global.Image;
let imageSize;

beforeEach(() => {
  localStorage.clear();
  imageSize = [2000, 1000];
  global.Image = class {
    set src(url) {
      [this.width, this.height] = imageSize || [0, 0];
      Promise.resolve().then(() => (imageSize ? this.onload() : this.onerror()));
    }
  };
  URL.createObjectURL = jest.fn(() => "blob:x");
  URL.revokeObjectURL = jest.fn();
});
afterEach(() => {
  global.Image = RealImage;
  jest.useRealTimers();
});

function bim() {
  const g = new THREE.BoxGeometry(2, 2, 2);
  g.setAttribute("expressID", new THREE.BufferAttribute(new Uint32Array(24).fill(7), 1));
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(g, 30),
    new THREE.LineBasicMaterial({ transparent: true, opacity: 0.35 }),
  );
  edges.name = "__bim_edges";
  m.add(edges);
  return { m, edges };
}

function setup(bimModel) {
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight(0xffffff, 1);
  scene.add(light);
  if (bimModel) scene.add(bimModel);
  const canvas = document.createElement("canvas");
  const renderer = { domElement: canvas, shadowMap: { enabled: false, autoUpdate: true }, capabilities: {} };
  const onError = jest.fn();
  const data = { sceneRef: { current: scene }, rendererRef: { current: renderer }, sceneReady: true };
  const hook = renderHook((p) => useDisplaySettings(data, { bimModel, onError, ...p }), { initialProps: {} });
  return { scene, light, renderer, onError, hook, update: (p) => act(() => hook.result.current.update(p)) };
}

test("colours: opacity mixes with white, saved settings are restored and validated", () => {
  expect(flattenColor("#000000")).toBe("#000000");
  expect(flattenColor("#00000080")).toBe("#7f7f7f");
  localStorage.setItem(KEY, JSON.stringify({ shadow: true, backgroundColor: "nope", edgeAngle: 500, backgroundImage: "upload" }));
  expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, shadow: true });
  localStorage.setItem(KEY, "{broken");
  expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
});

test("background: panorama, own flat photo, back to colour, and persistence", async () => {
  const { scene, update, hook } = setup();
  update({ backgroundImage: "sky" });
  await waitFor(() => expect(scene.background.isTexture).toBe(true));
  expect(scene.background.mapping).toBe(THREE.EquirectangularReflectionMapping);
  expect(JSON.parse(localStorage.getItem(KEY)).backgroundImage).toBe("sky");

  imageSize = [1600, 1200];
  const panorama = scene.background;
  act(() => hook.result.current.uploadBackground(new File(["x"], "a.png", { type: "image/png" })));
  await waitFor(() => expect(scene.background?.mapping).toBe(THREE.UVMapping));
  expect(scene.background).not.toBe(panorama);

  update({ backgroundImage: null, backgroundColor: "#112233" });
  expect(scene.background.getHexString()).toBe("112233");
});

test("background: failures are reported and fall back to the colour", async () => {
  const { scene, update, hook, onError } = setup();
  imageSize = null;
  update({ backgroundImage: "city" });
  await waitFor(() => expect(onError).toHaveBeenCalled());
  await waitFor(() => expect(scene.background.isColor).toBe(true));
  onError.mockClear();
  act(() => hook.result.current.uploadBackground(new File(["x"], "a.pdf", { type: "application/pdf" })));
  expect(onError).toHaveBeenCalled();
});

test("the default background follows the theme; a picked colour stays; reset returns to light", () => {
  const { scene, update, hook } = setup();
  const bg = () => scene.background.getHexString();
  expect(bg()).toBe("f3f4f6");
  act(() => setViewerTheme("dark"));
  expect(bg()).toBe("1e1f22");
  expect(hook.result.current.settings.backgroundColor).toBe("#1E1F22");
  update({ backgroundColor: "#112233" });
  act(() => setViewerTheme("light"));
  expect(bg()).toBe("112233");
  act(() => setViewerTheme("dark"));
  act(() => hook.result.current.reset());
  expect(bg()).toBe("f3f4f6");
  // saved by the version before themes existed
  localStorage.setItem(KEY, JSON.stringify({ backgroundColor: "#F3F4F6" }));
  expect(loadSettings().backgroundColor).toBeNull();
});

test("fitCover crops the longer side", () => {
  const t = new THREE.Texture({ width: 200, height: 100 });
  fitCover(t, 1);
  expect([t.repeat.x, t.repeat.y, t.offset.x]).toEqual([0.5, 1, 0.25]);
  fitCover(t, 4);
  expect([t.repeat.x, t.repeat.y, t.offset.y]).toEqual([1, 0.5, 0.25]);
});

test("edges: toggle, colour, model opacity and angle", () => {
  const { m, edges } = bim();
  const { update, hook } = setup(m);
  expect(edges.material.opacity).toBeCloseTo(0.35);
  update({ edges: false });
  expect(edges.visible).toBe(false);
  update({ edges: true, edgeColor: "#32B16F" });
  expect(edges.visible).toBe(true);
  expect(edges.material.color.getHexString()).toBe("32b16f");
  expect(edges.material.opacity).toBe(1);
  hook.rerender({ bimOpacity: 0.5 });
  expect(edges.material.opacity).toBe(0.5);
  expect(edges.geometry.attributes.position.count).toBe(24);
  update({ edgeAngle: 90 }); // a box only has 90° creases
  expect(edges.geometry.userData.edgeAngle).toBe(90);
});

test("edges rebuilt while an element is hidden stay hidden, and come back complete", () => {
  const { m, edges } = bim();
  const { update } = setup(m);
  applyHiddenElements(m, new Set(["IFCWALL #7"]));
  update({ edgeAngle: 45 });
  expect(edges.geometry.attributes.position.count).toBe(24);
  expect(edges.geometry.drawRange.count).toBe(0);
  applyHiddenElements(m, new Set());
  expect(edges.geometry.drawRange.count).toBe(24);
});

test("shadow: adds sun + ground, refreshes only on change, and cleans up", () => {
  jest.useFakeTimers();
  const { m } = bim();
  const { scene, light, renderer, update } = setup(m);
  update({ shadow: true });
  const group = scene.getObjectByName("__display_shadows");
  const ground = group.children.find((c) => c.isMesh);
  expect(renderer.shadowMap).toMatchObject({ enabled: true, autoUpdate: false, needsUpdate: true });
  expect(m.castShadow && m.receiveShadow).toBe(true);
  expect(light.visible).toBe(false);
  expect(ground.position.y).toBeCloseTo(-1, 2);

  renderer.shadowMap.needsUpdate = false;
  jest.advanceTimersByTime(700);
  expect(renderer.shadowMap.needsUpdate).toBe(false);
  m.position.y = 5;
  jest.advanceTimersByTime(700);
  expect(renderer.shadowMap.needsUpdate).toBe(true);
  expect(ground.position.y).toBeCloseTo(4, 2);
  renderer.shadowMap.needsUpdate = false;
  applyHiddenElements(m, new Set(["IFCWALL #7"]));
  jest.advanceTimersByTime(700);
  expect(renderer.shadowMap.needsUpdate).toBe(true);

  update({ shadow: false });
  expect(scene.getObjectByName("__display_shadows")).toBeUndefined();
  expect(light.visible).toBe(true);
  expect(m.castShadow).toBe(false);
  expect(renderer.shadowMap.enabled).toBe(false);
});
