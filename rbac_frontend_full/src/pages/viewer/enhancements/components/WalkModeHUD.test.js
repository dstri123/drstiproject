import { render, screen } from "@testing-library/react";
import WalkModeHUD from "./WalkModeHUD";

const HINT = "W/A/S/D · Arrow keys · Space=Jump · Shift=Run · Esc=Exit";

test("renders nothing when not visible", () => {
  const { container } = render(<WalkModeHUD visible={false} status="Walking" />);
  expect(container).toBeEmptyDOMElement();
});

test("shows the given status and the control hints", () => {
  render(<WalkModeHUD visible status="Running — 2.4 m/s" />);
  expect(screen.getByText("Running — 2.4 m/s")).toBeInTheDocument();
  expect(screen.getByText(HINT)).toBeInTheDocument();
  expect(screen.getByText("🚶")).toBeInTheDocument();
});

test("falls back to 'Walk Mode' when status is empty or missing", () => {
  const { rerender } = render(<WalkModeHUD visible />);
  expect(screen.getByText("Walk Mode")).toBeInTheDocument();
  rerender(<WalkModeHUD visible status="" />);
  expect(screen.getByText("Walk Mode")).toBeInTheDocument();
});

test("does not intercept pointer events", () => {
  const { container } = render(<WalkModeHUD visible status="x" />);
  expect(container.firstChild).toHaveStyle({ pointerEvents: "none", position: "absolute" });
});

test("hides again when visible flips to false", () => {
  const { container, rerender } = render(<WalkModeHUD visible status="x" />);
  expect(container).not.toBeEmptyDOMElement();
  rerender(<WalkModeHUD visible={false} status="x" />);
  expect(container).toBeEmptyDOMElement();
});
