import { render } from "@testing-library/react";
import * as THREE from "three";
import CompassRing from "./CompassRing";

let ctx;
let textStyles;
beforeEach(() => {
  textStyles = [];
  ctx = {
    clearRect: jest.fn(),
    beginPath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    closePath: jest.fn(),
    arc: jest.fn(),
    fill: jest.fn(),
    stroke: jest.fn(),
    fillText: jest.fn((text) => textStyles.push([text, ctx.fillStyle])),
  };
  HTMLCanvasElement.prototype.getContext = jest.fn(() => ctx);
});

function cameraLooking(dir) {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.lookAt(dir);
  camera.updateMatrixWorld(true);
  return camera;
}

// Position of each cardinal label from the first frame.
function labels() {
  const out = {};
  ctx.fillText.mock.calls.slice(0, 4).forEach(([text, x, y]) => {
    out[text] = [x, y];
  });
  return out;
}

const expectAt = (p, x, y) => {
  expect(p[0]).toBeCloseTo(x, 6);
  expect(p[1]).toBeCloseTo(y, 6);
};

describe("CompassRing", () => {
  test("renders a non-interactive 84px canvas", () => {
    const { container } = render(<CompassRing cameraRef={{ current: null }} />);
    const canvas = container.querySelector("canvas");
    expect(canvas.width).toBe(84);
    expect(canvas.height).toBe(84);
    expect(canvas).toHaveStyle({ position: "absolute", pointerEvents: "none" });
    expect(canvas.getContext).toHaveBeenCalledWith("2d");
  });

  test("draws the full rose in one frame", () => {
    render(<CompassRing cameraRef={{ current: null }} />);
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 84, 84);
    // backing disc + 8 secondary + 4 ordinal + 4 cardinal points (2 triangles each) + hub
    expect(ctx.fill.mock.calls.length).toBeGreaterThanOrEqual(1 + 16 + 8 + 8 + 1);
    expect(ctx.fillText.mock.calls.slice(0, 4).map((c) => c[0])).toEqual(["N", "E", "S", "W"]);
  });

  test("without a camera, North is at the top and East on the right", () => {
    render(<CompassRing cameraRef={{ current: null }} />);
    const l = labels();
    expectAt(l.N, 42, 7);
    expectAt(l.E, 77, 42);
    expectAt(l.S, 42, 77);
    expectAt(l.W, 7, 42);
  });

  test("looking north (+Z) matches the default orientation", () => {
    render(<CompassRing cameraRef={{ current: cameraLooking(new THREE.Vector3(0, 0, 1)) }} />);
    const l = labels();
    expectAt(l.N, 42, 7);
    expectAt(l.E, 77, 42);
  });

  test("looking south (-Z) puts North at the bottom", () => {
    render(<CompassRing cameraRef={{ current: cameraLooking(new THREE.Vector3(0, 0, -1)) }} />);
    const l = labels();
    expectAt(l.N, 42, 77);
    expectAt(l.S, 42, 7);
    expectAt(l.E, 7, 42);
  });

  test("looking east (+X) puts East at the top and North on the left", () => {
    render(<CompassRing cameraRef={{ current: cameraLooking(new THREE.Vector3(1, 0, 0)) }} />);
    const l = labels();
    expectAt(l.E, 42, 7);
    expectAt(l.N, 7, 42);
  });

  test("the N label is red and the others are dark", () => {
    render(<CompassRing cameraRef={{ current: null }} />);
    expect(textStyles.slice(0, 4)).toEqual([
      ["N", "#e5433b"],
      ["E", "#1f2937"],
      ["S", "#1f2937"],
      ["W", "#1f2937"],
    ]);
  });

  test("keeps redrawing each animation frame and stops on unmount", async () => {
    const cancelSpy = jest.spyOn(window, "cancelAnimationFrame");
    const { unmount } = render(<CompassRing cameraRef={{ current: null }} />);
    await new Promise((r) => setTimeout(r, 60));
    expect(ctx.clearRect.mock.calls.length).toBeGreaterThan(1);
    unmount();
    expect(cancelSpy).toHaveBeenCalled();
    const frames = ctx.clearRect.mock.calls.length;
    await new Promise((r) => setTimeout(r, 60));
    expect(ctx.clearRect.mock.calls.length).toBe(frames);
    cancelSpy.mockRestore();
  });
});
