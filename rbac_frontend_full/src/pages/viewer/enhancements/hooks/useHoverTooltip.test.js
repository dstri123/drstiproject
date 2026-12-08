import { renderHook, act } from "@testing-library/react";
import * as THREE from "three";
import { useHoverTooltip } from "./useHoverTooltip";

const CENTER = { clientX: 500, clientY: 500 };
const CORNER = { clientX: 2, clientY: 2 };

function makeScene() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const canvas = document.createElement("canvas");
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 1000, right: 1000, bottom: 1000 });
  return { scene, camera, canvas, sceneData: { scene, camera, renderer: { domElement: canvas } } };
}

function std(color = 0x123456, opacity = 1) {
  return new THREE.MeshStandardMaterial({ color, emissive: 0x000000, opacity, transparent: opacity < 1 });
}

function box(material = std(), size = 2) {
  return new THREE.Mesh(new THREE.BoxGeometry(size, size, size), material);
}

function move(canvas, coords) {
  act(() => {
    canvas.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, ...coords }));
  });
}

function leave(canvas) {
  act(() => {
    canvas.dispatchEvent(new MouseEvent("pointerleave"));
  });
}

function setup(build, extra = {}) {
  const t = makeScene();
  const built = build(t.scene) || {};
  t.scene.updateMatrixWorld(true);
  const onHover = jest.fn();
  const onClear = jest.fn();
  // Stable options object (the hook lists `options` as a dependency).
  const options = { onHover, onClear, ...extra };
  const hook = renderHook(() => useHoverTooltip(t.sceneData, options));
  return { ...t, ...built, onHover, onClear, hook, options };
}

describe("useHoverTooltip", () => {
  test("hovering a mesh highlights it gold and reports its data and cursor position", () => {
    const { canvas, mesh, onHover } = setup((scene) => {
      const mesh = box(std(0x123456, 0.5));
      mesh.name = "Slab";
      mesh.userData = { type: "IfcSlab", globalId: "G-1", ifcType: "IFCSLAB" };
      scene.add(mesh);
      return { mesh };
    });
    move(canvas, CENTER);
    expect(mesh.material.color.getHex()).toBe(0xffd166);
    expect(mesh.material.emissive.getHex()).toBe(0x332000);
    expect(mesh.material.opacity).toBe(0.9);
    expect(mesh.material.transparent).toBe(true);
    expect(onHover).toHaveBeenCalledWith(
      { name: "Slab", type: "IfcSlab", id: "G-1", ifcType: "IFCSLAB" },
      500,
      500
    );
  });

  test("moving off restores the original material and calls onClear", () => {
    const { canvas, mesh, onClear } = setup((scene) => {
      const mesh = box(std(0x123456, 0.5));
      scene.add(mesh);
      return { mesh };
    });
    move(canvas, CENTER);
    move(canvas, CORNER);
    expect(mesh.material.color.getHex()).toBe(0x123456);
    expect(mesh.material.emissive.getHex()).toBe(0x000000);
    expect(mesh.material.opacity).toBe(0.5);
    expect(mesh.material.transparent).toBe(true);
    expect(onClear).toHaveBeenCalled();
  });

  test("repeated moves over the same mesh keep the true original colour", () => {
    const { canvas, mesh } = setup((scene) => {
      const mesh = box(std(0xabcdef));
      scene.add(mesh);
      return { mesh };
    });
    move(canvas, CENTER);
    move(canvas, { clientX: 510, clientY: 505 });
    move(canvas, CORNER);
    expect(mesh.material.color.getHex()).toBe(0xabcdef);
    expect(mesh.material.opacity).toBe(1);
    expect(mesh.material.transparent).toBe(false);
  });

  test("switching between meshes swaps the highlight", () => {
    const { canvas, a, b, onHover } = setup((scene) => {
      const a = box(std(0x111111), 1);
      a.position.set(-2, 0, 0);
      a.name = "A";
      const b = box(std(0x222222), 1);
      b.position.set(2, 0, 0);
      b.name = "B";
      scene.add(a, b);
      return { a, b };
    });
    const screenOf = (p) => {
      const v = p.clone().project(makeScene().camera);
      return { clientX: Math.round(((v.x + 1) / 2) * 1000), clientY: Math.round(((1 - v.y) / 2) * 1000) };
    };
    move(canvas, screenOf(a.position));
    expect(a.material.color.getHex()).toBe(0xffd166);
    move(canvas, screenOf(b.position));
    expect(a.material.color.getHex()).toBe(0x111111);
    expect(b.material.color.getHex()).toBe(0xffd166);
    expect(onHover.mock.calls.map((c) => c[0].name)).toEqual(["A", "B"]);
  });

  test("highlights the outermost mesh ancestor below the scene and handles material arrays", () => {
    const { canvas, parent, child, onHover } = setup((scene) => {
      const parent = box([std(0x010101), std(0x020202)], 0.1);
      parent.position.set(0, 5, 0); // parent itself is off-screen
      const child = box(std(0x030303));
      child.position.set(0, -5, 0); // child sits at the origin in world space
      child.name = "child";
      parent.add(child);
      scene.add(parent);
      return { parent, child };
    });
    move(canvas, CENTER);
    // Hover data comes from the object actually hit…
    expect(onHover.mock.calls[0][0].name).toBe("child");
    // …but the highlight is applied to the whole root subtree.
    parent.material.forEach((m) => expect(m.color.getHex()).toBe(0xffd166));
    expect(child.material.color.getHex()).toBe(0xffd166);
    move(canvas, CORNER);
    expect(parent.material.map((m) => m.color.getHex())).toEqual([0x010101, 0x020202]);
    expect(child.material.color.getHex()).toBe(0x030303);
  });

  test("a group with userData.type becomes the highlight root", () => {
    const { canvas, sibling, onHover } = setup((scene) => {
      const group = new THREE.Group();
      group.userData.type = "IfcWall";
      const hit = box(std(0x444444));
      const sibling = box(std(0x555555), 0.1);
      sibling.position.set(0, 50, 0);
      group.add(hit, sibling);
      scene.add(group);
      return { sibling };
    });
    move(canvas, CENTER);
    expect(sibling.material.color.getHex()).toBe(0xffd166);
    // Falls back to object name/type when userData has none
    expect(onHover.mock.calls[0][0]).toEqual({ name: "Object", type: "Mesh", id: null, ifcType: null });
  });

  test("materials without color/emissive only get their opacity bumped", () => {
    const { canvas, mesh } = setup((scene) => {
      const mat = new THREE.ShaderMaterial();
      mat.opacity = 0.2;
      const mesh = box(mat);
      scene.add(mesh);
      return { mesh };
    });
    move(canvas, CENTER);
    expect(mesh.material.opacity).toBe(0.9);
    move(canvas, CORNER);
    expect(mesh.material.opacity).toBe(0.2);
    expect(mesh.material.transparent).toBe(true);
  });

  test.each([
    ["hidden", (m) => { m.visible = false; }],
    ["helper-named", (m) => { m.name = "axes-helper"; }],
    ["gizmo-named", (m) => { m.name = "gizmo"; }],
  ])("ignores %s meshes", (_label, tweak) => {
    const { canvas, mesh, onHover, onClear } = setup((scene) => {
      const mesh = box(std(0x777777));
      tweak(mesh);
      scene.add(mesh);
      return { mesh };
    });
    move(canvas, CENTER);
    expect(onHover).not.toHaveBeenCalled();
    expect(onClear).toHaveBeenCalled();
    expect(mesh.material.color.getHex()).toBe(0x777777);
  });

  test("ignores meshes listed in options.exclude and hovers what is behind them", () => {
    let front;
    const { canvas, back, onHover } = setup(
      (scene) => {
        front = box(std(0x888888));
        front.position.z = 2;
        front.name = "front";
        const back = box(std(0x999999));
        back.name = "back";
        scene.add(front, back);
        return { back };
      },
      { get exclude() { return [front]; } }
    );
    move(canvas, CENTER);
    expect(onHover.mock.calls[0][0].name).toBe("back");
    expect(front.material.color.getHex()).toBe(0x888888);
    expect(back.material.color.getHex()).toBe(0xffd166);
  });

  test("pointerleave clears highlight and calls onClear", () => {
    const { canvas, mesh, onClear } = setup((scene) => {
      const mesh = box(std(0x123123));
      scene.add(mesh);
      return { mesh };
    });
    move(canvas, CENTER);
    onClear.mockClear();
    leave(canvas);
    expect(mesh.material.color.getHex()).toBe(0x123123);
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  test("clearHover returned by the hook can be called directly and is idempotent", () => {
    const { canvas, mesh, hook, onClear } = setup((scene) => {
      const mesh = box(std(0x321321));
      scene.add(mesh);
      return { mesh };
    });
    move(canvas, CENTER);
    act(() => hook.result.current.clearHover());
    act(() => hook.result.current.clearHover());
    expect(mesh.material.color.getHex()).toBe(0x321321);
    expect(onClear).toHaveBeenCalledTimes(2);
  });

  test("unmount restores the highlight and removes listeners", () => {
    const { canvas, mesh, hook, onHover } = setup((scene) => {
      const mesh = box(std(0x456456));
      scene.add(mesh);
      return { mesh };
    });
    move(canvas, CENTER);
    hook.unmount();
    expect(mesh.material.color.getHex()).toBe(0x456456);
    onHover.mockClear();
    move(canvas, CENTER);
    expect(onHover).not.toHaveBeenCalled();
  });

  test("missing scene parts are tolerated", () => {
    expect(() => renderHook(() => useHoverTooltip(null))).not.toThrow();
    const t = makeScene();
    const onHover = jest.fn();
    const options = { onHover };
    renderHook(() => useHoverTooltip({ renderer: t.sceneData.renderer }, options));
    move(t.canvas, CENTER);
    expect(onHover).not.toHaveBeenCalled();
  });

  // Documents current behaviour: with an inline options object (or the default
  // `{}`) the callbacks change identity every render, so the effect re-subscribes
  // and its cleanup calls clearHover() -> onClear() on every re-render.
  test("re-rendering with a new options object triggers onClear", () => {
    const t = makeScene();
    const onClear = jest.fn();
    const { rerender } = renderHook(() => useHoverTooltip(t.sceneData, { onClear }));
    expect(onClear).not.toHaveBeenCalled();
    rerender();
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
