import { act, render } from "@testing-library/react";
import ParticleAnimation from "./ParticleAnimation";

// jsdom has no 2D canvas; give the component a recording context and capture
// requestAnimationFrame callbacks so frames can be stepped by hand.
let ctx;
let frames;
let nextId;
beforeEach(() => {
  ctx = {
    clearRect: jest.fn(),
    beginPath: jest.fn(),
    arc: jest.fn(),
    fill: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    stroke: jest.fn(),
  };
  frames = [];
  nextId = 0;
  jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ctx);
  jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    frames.push(cb);
    return ++nextId;
  });
  jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  // Every particle starts at (0,0) with life 100, so they overlap and die together.
  jest.spyOn(Math, "random").mockReturnValue(0);
  window.innerWidth = 800;
  window.innerHeight = 600;
});
afterEach(() => {
  jest.restoreAllMocks();
});

function step() {
  const cb = frames.shift();
  act(() => cb());
}
const resetCtx = () => Object.values(ctx).forEach((v) => typeof v === "function" && v.mockClear());

test("renders a full-window, click-through canvas", () => {
  const { container } = render(<ParticleAnimation />);
  const canvas = container.querySelector("canvas");
  expect(canvas).toHaveClass("fixed", "pointer-events-none");
  expect(canvas.style.zIndex).toBe("5");
  expect(canvas.width).toBe(800);
  expect(canvas.height).toBe(600);
  expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledWith("2d");
});

test("first frame clears, draws 30 particles, links close ones and schedules the next frame", () => {
  render(<ParticleAnimation />);
  expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 800, 600);
  expect(ctx.arc).toHaveBeenCalledTimes(30);
  expect(ctx.fill).toHaveBeenCalledTimes(30);
  // all 30 particles are within 100px of each other: 30*29/2 links
  expect(ctx.stroke).toHaveBeenCalledTimes(435);
  expect(ctx.strokeStyle).toBe("rgba(59, 130, 246, 0.2)");
  expect(frames).toHaveLength(1);
});

test("particles fade out, die together, and are replaced one per frame", () => {
  render(<ParticleAnimation />);
  // After frame 1 the life is 99/100 -> alpha 0.792
  expect(ctx.fillStyle).toBe("rgba(59, 130, 246, 0.792)");
  for (let i = 0; i < 98; i++) {
    resetCtx();
    step();
  }
  // Frame 100: all 30 are drawn fully faded, then removed; one replacement spawns.
  resetCtx();
  step();
  expect(ctx.arc).toHaveBeenCalledTimes(30);
  expect(ctx.fillStyle).toBe("rgba(59, 130, 246, 0)");
  expect(ctx.stroke).not.toHaveBeenCalled();
  // Frame 101: only the replacement is drawn; a second one spawns and links to it.
  resetCtx();
  step();
  expect(ctx.arc).toHaveBeenCalledTimes(1);
  expect(ctx.stroke).toHaveBeenCalledTimes(1);
  expect(frames).toHaveLength(1);
});

test("window resize resizes the canvas", () => {
  const { container } = render(<ParticleAnimation />);
  window.innerWidth = 1024;
  window.innerHeight = 300;
  act(() => window.dispatchEvent(new Event("resize")));
  const canvas = container.querySelector("canvas");
  expect(canvas.width).toBe(1024);
  expect(canvas.height).toBe(300);
});

test("unmount cancels the latest frame and removes the resize listener", () => {
  const removeSpy = jest.spyOn(window, "removeEventListener");
  const { container, unmount } = render(<ParticleAnimation />);
  step();
  step();
  const canvas = container.querySelector("canvas");
  unmount();
  expect(window.cancelAnimationFrame).toHaveBeenCalledWith(3);
  expect(removeSpy).toHaveBeenCalledWith("resize", expect.any(Function));
  window.innerWidth = 50;
  window.dispatchEvent(new Event("resize"));
  expect(canvas.width).toBe(800);
});
