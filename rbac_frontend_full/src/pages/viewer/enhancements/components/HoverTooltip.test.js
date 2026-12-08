import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import HoverTooltip from "./HoverTooltip";

function makeContainer({ left = 20, top = 10, width = 500, height = 300 } = {}) {
  const div = document.createElement("div");
  div.getBoundingClientRect = () => ({ left, top, right: left + width, bottom: top + height, width, height });
  Object.defineProperty(div, "clientWidth", { value: width, configurable: true });
  Object.defineProperty(div, "clientHeight", { value: height, configurable: true });
  const ref = createRef();
  ref.current = div;
  return ref;
}

const tooltipEl = (text) => screen.getByText(text).parentElement;

test("renders nothing when not visible", () => {
  const { container } = render(<HoverTooltip visible={false} data={{ type: "Mesh" }} x={0} y={0} />);
  expect(container).toBeEmptyDOMElement();
});

test("renders nothing when visible but without data", () => {
  const { container } = render(<HoverTooltip visible data={null} x={0} y={0} />);
  expect(container).toBeEmptyDOMElement();
});

test("strips the IFC prefix from ifcType and shows name and id", () => {
  render(<HoverTooltip visible data={{ ifcType: "IFCWALL", name: "Wall-01", id: 42 }} x={0} y={0} />);
  expect(screen.getByText("WALL")).toBeInTheDocument();
  expect(screen.getByText("Wall-01")).toBeInTheDocument();
  expect(screen.getByText("#42")).toBeInTheDocument();
});

test("falls back to type, then to 'Object'", () => {
  const { rerender } = render(<HoverTooltip visible data={{ type: "Mesh" }} x={0} y={0} />);
  expect(screen.getByText("Mesh")).toBeInTheDocument();
  rerender(<HoverTooltip visible data={{}} x={0} y={0} />);
  expect(screen.getByText("Object")).toBeInTheDocument();
});

test("hides the name when it equals the label, and hides a missing id", () => {
  render(<HoverTooltip visible data={{ ifcType: "IFCDOOR", name: "DOOR" }} x={0} y={0} />);
  expect(screen.getAllByText("DOOR")).toHaveLength(1);
  expect(screen.queryByText(/^#/)).not.toBeInTheDocument();
  expect(tooltipEl("DOOR").children).toHaveLength(1);
});

test("an id of 0 is treated as missing (current behaviour)", () => {
  render(<HoverTooltip visible data={{ type: "Mesh", id: 0 }} x={0} y={0} />);
  expect(screen.queryByText("#0")).not.toBeInTheDocument();
});

test("positions the tooltip relative to the container with a 14px offset", () => {
  const containerRef = makeContainer({ left: 20, top: 10 });
  render(<HoverTooltip visible data={{ type: "Mesh" }} x={100} y={50} containerRef={containerRef} />);
  const el = tooltipEl("Mesh");
  expect(el.style.left).toBe("94px");
  expect(el.style.top).toBe("54px");
});

test("clamps the tooltip inside the container edges", () => {
  const containerRef = makeContainer({ left: 0, top: 0, width: 200, height: 100 });
  const { rerender } = render(
    <HoverTooltip visible data={{ type: "Mesh" }} x={1000} y={1000} containerRef={containerRef} />,
  );
  const el = tooltipEl("Mesh");
  // jsdom offsetWidth/Height are 0, so max = client size - 10
  expect(el.style.left).toBe("190px");
  expect(el.style.top).toBe("90px");

  rerender(<HoverTooltip visible data={{ type: "Mesh" }} x={-500} y={-500} containerRef={containerRef} />);
  expect(el.style.left).toBe("10px");
  expect(el.style.top).toBe("10px");
});

test("updates position as the cursor moves", () => {
  const containerRef = makeContainer({ left: 0, top: 0 });
  const { rerender } = render(
    <HoverTooltip visible data={{ type: "Mesh" }} x={50} y={50} containerRef={containerRef} />,
  );
  const el = tooltipEl("Mesh");
  expect(el.style.left).toBe("64px");
  rerender(<HoverTooltip visible data={{ type: "Mesh" }} x={80} y={60} containerRef={containerRef} />);
  expect(el.style.left).toBe("94px");
  expect(el.style.top).toBe("74px");
});

test("does not position without a container ref", () => {
  render(<HoverTooltip visible data={{ type: "Mesh" }} x={100} y={50} />);
  const el = tooltipEl("Mesh");
  expect(el.style.left).toBe("");
  expect(el.style.top).toBe("");
  expect(el).toHaveStyle({ position: "absolute", pointerEvents: "none" });
});

test("is not positioned when data arrives after visible/x/y (data is not an effect dependency)", () => {
  const containerRef = makeContainer({ left: 0, top: 0 });
  const { rerender } = render(
    <HoverTooltip visible data={null} x={50} y={50} containerRef={containerRef} />,
  );
  rerender(<HoverTooltip visible data={{ type: "Mesh" }} x={50} y={50} containerRef={containerRef} />);
  // current behaviour: position stays unset until x/y change
  expect(tooltipEl("Mesh").style.left).toBe("");
});
