import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ClippingPanel from "./ClippingPanel";

const BOUNDS = { xmin: 0, xmax: 100, ymin: 0, ymax: 1, zmin: 5, zmax: 5 };

// Row order: xmin, xmax, ymin, ymax, zmin, zmax
const ROW = { xmin: 0, xmax: 1, ymin: 2, ymax: 3, zmin: 4, zmax: 5 };

function renderPanel(props = {}) {
  const onClipChange = jest.fn();
  const onReset = jest.fn();
  const utils = render(
    <ClippingPanel bounds={BOUNDS} onClipChange={onClipChange} onReset={onReset} {...props} />,
  );
  return { ...utils, onClipChange, onReset };
}

const sliders = () => screen.getAllByRole("slider");
const numbers = () => screen.getAllByRole("spinbutton");
const minusButtons = () => screen.getAllByRole("button", { name: "−" });
const plusButtons = () => screen.getAllByRole("button", { name: "+" });

test("renders nothing without bounds", () => {
  const { container } = render(<ClippingPanel bounds={null} />);
  expect(container).toBeEmptyDOMElement();
});

test("renders header, three axes and min/max controls per axis", () => {
  renderPanel();
  expect(screen.getByText("Section Clip")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /reset/i })).toHaveAttribute(
    "title",
    "Reset all clip planes",
  );
  ["X axis", "Y axis", "Z axis"].forEach((t) => expect(screen.getByText(t)).toBeInTheDocument());
  expect(sliders()).toHaveLength(6);
  expect(numbers()).toHaveLength(6);
  expect(minusButtons()).toHaveLength(6);
  expect(plusButtons()).toHaveLength(6);
});

test("initialises sliders and numeric inputs from bounds", () => {
  renderPanel();
  const s = sliders();
  expect(s[ROW.xmin]).toHaveAttribute("min", "0");
  expect(s[ROW.xmin]).toHaveAttribute("max", "100");
  expect(s[ROW.xmin]).toHaveAttribute("step", "0.5");
  expect(s[ROW.xmin]).toHaveValue("0");
  expect(s[ROW.xmax]).toHaveValue("100");

  const n = numbers();
  expect(n[ROW.xmin]).toHaveValue(0);
  expect(n[ROW.xmax]).toHaveValue(100);
  expect(n[ROW.ymax]).toHaveValue(1);
  expect(n[ROW.zmin]).toHaveValue(5);
  // numeric step has a 0.01 floor (y span 1 / 200 = 0.005)
  expect(n[ROW.xmin]).toHaveAttribute("step", "0.500");
  expect(n[ROW.ymin]).toHaveAttribute("step", "0.010");
  expect(n[ROW.zmin]).toHaveAttribute("step", "0.010");
});

test("moving a slider reports axis, side and the parsed value", () => {
  const { onClipChange } = renderPanel();
  fireEvent.change(sliders()[ROW.xmin], { target: { value: "25" } });
  expect(onClipChange).toHaveBeenLastCalledWith("x", "min", 25);
  expect(numbers()[ROW.xmin]).toHaveValue(25);

  fireEvent.change(sliders()[ROW.ymax], { target: { value: "0.5" } });
  expect(onClipChange).toHaveBeenLastCalledWith("y", "max", 0.5);
});

test("numeric input clamps values to the axis bounds", () => {
  const { onClipChange } = renderPanel();
  const n = numbers();
  fireEvent.change(n[ROW.xmax], { target: { value: "42.5" } });
  expect(onClipChange).toHaveBeenLastCalledWith("x", "max", 42.5);
  expect(numbers()[ROW.xmax]).toHaveValue(42.5);

  fireEvent.change(n[ROW.xmax], { target: { value: "500" } });
  expect(onClipChange).toHaveBeenLastCalledWith("x", "max", 100);

  fireEvent.change(n[ROW.xmin], { target: { value: "-50" } });
  expect(onClipChange).toHaveBeenLastCalledWith("x", "min", 0);
});

test("empty numeric input falls back to that side's own limit", () => {
  const { onClipChange } = renderPanel();
  fireEvent.change(numbers()[ROW.xmax], { target: { value: "" } });
  expect(onClipChange).toHaveBeenLastCalledWith("x", "max", 100);
  fireEvent.change(numbers()[ROW.xmin], { target: { value: "abc" } });
  expect(onClipChange).toHaveBeenLastCalledWith("x", "min", 0);
});

test("min cannot pass max and max cannot pass min", () => {
  const { onClipChange } = renderPanel();
  fireEvent.change(numbers()[ROW.xmax], { target: { value: "40" } });
  fireEvent.change(numbers()[ROW.xmin], { target: { value: "70" } });
  expect(onClipChange).toHaveBeenLastCalledWith("x", "min", 40);
  fireEvent.change(numbers()[ROW.xmin], { target: { value: "30" } });
  fireEvent.change(numbers()[ROW.xmax], { target: { value: "10" } });
  expect(onClipChange).toHaveBeenLastCalledWith("x", "max", 30);
});

test("entering 0 is kept as 0", () => {
  const onClipChange = jest.fn();
  render(
    <ClippingPanel
      bounds={{ xmin: -10, xmax: 10, ymin: 0, ymax: 1, zmin: 0, zmax: 1 }}
      onClipChange={onClipChange}
    />,
  );
  fireEvent.change(screen.getAllByRole("spinbutton")[ROW.xmax], { target: { value: "0" } });
  expect(onClipChange).toHaveBeenLastCalledWith("x", "max", 0);
});

test("stepper buttons move by span/200 and clamp at the bounds", async () => {
  const user = userEvent.setup();
  const { onClipChange } = renderPanel();

  await user.click(plusButtons()[ROW.xmin]);
  expect(onClipChange).toHaveBeenLastCalledWith("x", "min", 0.5);
  await user.click(plusButtons()[ROW.xmin]);
  expect(onClipChange).toHaveBeenLastCalledWith("x", "min", 1);
  expect(numbers()[ROW.xmin]).toHaveValue(1);

  await user.click(minusButtons()[ROW.xmax]);
  expect(onClipChange).toHaveBeenLastCalledWith("x", "max", 99.5);

  // already at upper bound
  await user.click(plusButtons()[ROW.ymax]);
  expect(onClipChange).toHaveBeenLastCalledWith("y", "max", 1);
});

test("stepper uses a 0.01 minimum step for small spans", async () => {
  const user = userEvent.setup();
  const { onClipChange } = renderPanel();
  await user.click(plusButtons()[ROW.ymin]);
  expect(onClipChange).toHaveBeenLastCalledWith("y", "min", 0.01);
});

test("stepper on a zero-width axis stays clamped to the single value", async () => {
  const user = userEvent.setup();
  const { onClipChange } = renderPanel();
  await user.click(plusButtons()[ROW.zmin]);
  expect(onClipChange).toHaveBeenLastCalledWith("z", "min", 5);
  await user.click(minusButtons()[ROW.zmax]);
  expect(onClipChange).toHaveBeenLastCalledWith("z", "max", 5);
});

test("reset restores the bounds and calls onReset", async () => {
  const user = userEvent.setup();
  const { onReset } = renderPanel();
  fireEvent.change(numbers()[ROW.xmin], { target: { value: "30" } });
  expect(numbers()[ROW.xmin]).toHaveValue(30);

  await user.click(screen.getByRole("button", { name: /reset/i }));
  expect(onReset).toHaveBeenCalledTimes(1);
  expect(numbers()[ROW.xmin]).toHaveValue(0);
  expect(sliders()[ROW.xmin]).toHaveValue("0");
});

test("works without optional callbacks", async () => {
  const user = userEvent.setup();
  render(<ClippingPanel bounds={BOUNDS} />);
  fireEvent.change(screen.getAllByRole("spinbutton")[ROW.xmin], { target: { value: "10" } });
  await user.click(screen.getAllByRole("button", { name: "+" })[ROW.xmin]);
  await user.click(screen.getByRole("button", { name: /reset/i }));
  expect(screen.getAllByRole("spinbutton")[ROW.xmin]).toHaveValue(0);
});

test("re-initialises values when new bounds arrive", () => {
  const { rerender, onClipChange } = renderPanel();
  fireEvent.change(numbers()[ROW.xmin], { target: { value: "30" } });
  expect(numbers()[ROW.xmin]).toHaveValue(30);

  const next = { xmin: -20, xmax: 20, ymin: 0, ymax: 2, zmin: 1, zmax: 3 };
  rerender(<ClippingPanel bounds={next} onClipChange={onClipChange} />);
  expect(numbers()[ROW.xmin]).toHaveValue(-20);
  expect(numbers()[ROW.xmax]).toHaveValue(20);
  expect(sliders()[ROW.xmin]).toHaveAttribute("min", "-20");
});

test("renders nothing after bounds become null", () => {
  const { container, rerender } = renderPanel();
  rerender(<ClippingPanel bounds={null} />);
  expect(container).toBeEmptyDOMElement();
});
