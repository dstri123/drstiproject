import { createRef } from "react";
import { render } from "@testing-library/react";
import MarqueeOverlay from "./MarqueeOverlay";

test("forwards its ref to the overlay div", () => {
  const ref = createRef();
  const { container } = render(<MarqueeOverlay ref={ref} />);
  expect(ref.current).toBeInstanceOf(HTMLDivElement);
  expect(ref.current).toBe(container.firstChild);
});

test("starts hidden and non-interactive", () => {
  const { container } = render(<MarqueeOverlay />);
  const el = container.firstChild;
  expect(el).toHaveStyle({ display: "none", position: "absolute", pointerEvents: "none", zIndex: 150 });
  expect(el).not.toBeVisible();
  expect(el).toBeEmptyDOMElement();
});

test("ignores props and renders a single element", () => {
  const { container } = render(<MarqueeOverlay className="x" data-foo="bar" />);
  expect(container.childNodes).toHaveLength(1);
  expect(container.firstChild).not.toHaveAttribute("class");
  expect(container.firstChild).not.toHaveAttribute("data-foo");
});

test("can be shown by imperatively changing style through the ref", () => {
  const ref = createRef();
  render(<MarqueeOverlay ref={ref} />);
  Object.assign(ref.current.style, { display: "block", left: "10px", top: "20px", width: "30px", height: "40px" });
  expect(ref.current).toBeVisible();
  expect(ref.current).toHaveStyle({ left: "10px", width: "30px" });
});
