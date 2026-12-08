import { act, render, screen } from "@testing-library/react";
import Toast from "./Toast";

// ToastContainer.test.js covers rendering, the close button, explicit-duration
// auto-close, duration 0 and unmount cleanup. These cover the remaining props.
beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

test("defaults to a success toast that closes after 3 seconds", () => {
  const onClose = jest.fn();
  render(<Toast message="Saved" onClose={onClose} />);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveClass("bg-green-50", "border-green-300");
  expect(screen.getByText("Saved")).toHaveClass("text-green-900");
  expect(alert.querySelector("svg.text-green-600")).toBeInTheDocument();
  act(() => jest.advanceTimersByTime(2999));
  expect(onClose).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test.each([
  ["error", "bg-red-50", "text-red-900", "text-red-600"],
  ["info", "bg-blue-50", "text-blue-900", "text-blue-600"],
])("%s toast uses its own colours and icon", (type, bg, text, icon) => {
  render(<Toast message="m" type={type} duration={0} />);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveClass(bg);
  expect(screen.getByText("m")).toHaveClass(text);
  expect(alert.querySelectorAll("svg." + icon)).toHaveLength(1);
});

test("a new onClose prop does not restart the timer, and the latest one is called", () => {
  const first = jest.fn();
  const second = jest.fn();
  const { rerender } = render(<Toast message="x" onClose={first} duration={1000} />);
  act(() => jest.advanceTimersByTime(600));
  rerender(<Toast message="x" onClose={second} duration={1000} />);
  act(() => jest.advanceTimersByTime(400));
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
});

test("changing the duration restarts the timer", () => {
  const onClose = jest.fn();
  const { rerender } = render(<Toast message="x" onClose={onClose} duration={1000} />);
  act(() => jest.advanceTimersByTime(900));
  rerender(<Toast message="x" onClose={onClose} duration={500} />);
  act(() => jest.advanceTimersByTime(499));
  expect(onClose).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("auto-close without an onClose handler does not throw", () => {
  render(<Toast message="orphan" duration={100} />);
  expect(() => act(() => jest.advanceTimersByTime(100))).not.toThrow();
  expect(screen.getByRole("alert")).toHaveTextContent("orphan");
});
