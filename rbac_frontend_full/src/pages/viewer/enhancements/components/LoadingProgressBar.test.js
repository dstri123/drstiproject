import { render, screen } from "@testing-library/react";
import LoadingProgressBar from "./LoadingProgressBar";

const CIRCUMFERENCE = 2 * Math.PI * 11;

function progressCircle(container) {
  return container.querySelector('circle[stroke="#3b82f6"]');
}

test("renders nothing when not visible", () => {
  const { container } = render(
    <LoadingProgressBar visible={false} title="Loading" stage="x" percent={50} />,
  );
  expect(container).toBeEmptyDOMElement();
});

test("shows title, stage and percentage in determinate mode", () => {
  const { container } = render(
    <LoadingProgressBar visible title="Loading model" stage="Parsing IFC" percent={42} />,
  );
  expect(screen.getByText("Loading model")).toBeInTheDocument();
  expect(screen.getByText("Parsing IFC")).toBeInTheDocument();
  expect(screen.getByText("42%")).toBeInTheDocument();
  expect(container.querySelector("svg")).toBeInTheDocument();
  expect(container.querySelector('[style*="width: 42%"]')).toBeInTheDocument();
  expect(Number(progressCircle(container).getAttribute("stroke-dashoffset"))).toBeCloseTo(
    CIRCUMFERENCE * 0.58,
  );
});

test("0% progress has an empty bar and a full dash offset", () => {
  const { container } = render(<LoadingProgressBar visible title="Start" percent={0} />);
  expect(screen.getByText("0%")).toBeInTheDocument();
  expect(container.querySelector('[style*="width: 0%"]')).toBeInTheDocument();
  expect(Number(progressCircle(container).getAttribute("stroke-dashoffset"))).toBeCloseTo(
    CIRCUMFERENCE,
  );
});

test("100% progress has a full bar and zero dash offset", () => {
  const { container } = render(<LoadingProgressBar visible title="Done" percent={100} />);
  expect(screen.getByText("100%")).toBeInTheDocument();
  expect(container.querySelector('[style*="width: 100%"]')).toBeInTheDocument();
  expect(Number(progressCircle(container).getAttribute("stroke-dashoffset"))).toBeCloseTo(0);
});

test("omits the stage line when stage is empty", () => {
  const { container } = render(<LoadingProgressBar visible title="Only title" stage="" percent={10} />);
  const card = container.firstChild.firstChild;
  // icon row, title, bar track
  expect(card.children).toHaveLength(3);
  expect(screen.getByText("Only title")).toBeInTheDocument();
});

test("indeterminate mode shows a spinner and shimmer instead of a percentage", () => {
  const { container } = render(
    <LoadingProgressBar visible indeterminate title="Working" stage="Please wait" percent={70} />,
  );
  expect(container.querySelector("svg")).not.toBeInTheDocument();
  expect(screen.queryByText("70%")).not.toBeInTheDocument();
  expect(container.querySelector('[style*="spin"]')).toBeInTheDocument();
  expect(container.querySelector('[style*="shimmer"]')).toBeInTheDocument();
  expect(screen.getByText("Working")).toBeInTheDocument();
  expect(screen.getByText("Please wait")).toBeInTheDocument();
});

test("injects the keyframes stylesheet exactly once", () => {
  render(<LoadingProgressBar visible title="a" percent={1} />);
  render(<LoadingProgressBar visible title="b" percent={2} />);
  const styles = document.head.querySelectorAll("#__lp_keyframes");
  expect(styles).toHaveLength(1);
  expect(styles[0].textContent).toMatch(/@keyframes shimmer/);
  expect(styles[0].textContent).toMatch(/@keyframes spin/);
});
