import { render, screen, fireEvent } from "@testing-library/react";
import DualOpacitySliders from "./DualOpacitySliders";

test("renders nothing when both sliders are hidden", () => {
  const { container } = render(<DualOpacitySliders showBim={false} showPc={false} />);
  expect(container).toBeEmptyDOMElement();
});

test("defaults to both sliders at 100%", () => {
  render(<DualOpacitySliders />);
  expect(screen.getByText("Opacity")).toBeInTheDocument();
  expect(screen.getByText("BIM Model")).toBeInTheDocument();
  expect(screen.getByText("Point Cloud")).toBeInTheDocument();
  expect(screen.getAllByText("100%")).toHaveLength(2);
  const sliders = screen.getAllByRole("slider");
  expect(sliders).toHaveLength(2);
  sliders.forEach((s) => {
    expect(s).toHaveValue("1");
    expect(s).toHaveAttribute("min", "0");
    expect(s).toHaveAttribute("max", "1");
    expect(s).toHaveAttribute("step", "0.02");
  });
});

test("shows rounded percentages for the given opacities", () => {
  render(<DualOpacitySliders bimOpacity={0.333} pcOpacity={0} />);
  expect(screen.getByText("33%")).toBeInTheDocument();
  expect(screen.getByText("0%")).toBeInTheDocument();
  const [bim, pc] = screen.getAllByRole("slider");
  expect(pc).toHaveValue("0");
  expect(bim).toBeInTheDocument();
});

test("only the BIM slider is rendered when showPc is false", () => {
  render(<DualOpacitySliders showPc={false} bimOpacity={0.5} />);
  expect(screen.getByText("BIM Model")).toBeInTheDocument();
  expect(screen.queryByText("Point Cloud")).not.toBeInTheDocument();
  expect(screen.getAllByRole("slider")).toHaveLength(1);
  expect(screen.getByText("50%")).toBeInTheDocument();
});

test("only the point cloud slider is rendered when showBim is false", () => {
  render(<DualOpacitySliders showBim={false} pcOpacity={0.25} />);
  expect(screen.queryByText("BIM Model")).not.toBeInTheDocument();
  expect(screen.getByText("Point Cloud")).toBeInTheDocument();
  expect(screen.getAllByRole("slider")).toHaveLength(1);
  expect(screen.getByText("25%")).toBeInTheDocument();
});

test("each slider reports a parsed float to its own callback", () => {
  const onBimOpacity = jest.fn();
  const onPcOpacity = jest.fn();
  render(
    <DualOpacitySliders
      bimOpacity={1}
      pcOpacity={1}
      onBimOpacity={onBimOpacity}
      onPcOpacity={onPcOpacity}
    />,
  );
  const [bim, pc] = screen.getAllByRole("slider");

  fireEvent.change(bim, { target: { value: "0.5" } });
  expect(onBimOpacity).toHaveBeenCalledWith(0.5);
  expect(typeof onBimOpacity.mock.calls[0][0]).toBe("number");
  expect(onPcOpacity).not.toHaveBeenCalled();

  fireEvent.change(pc, { target: { value: "0" } });
  expect(onPcOpacity).toHaveBeenCalledWith(0);
  expect(onBimOpacity).toHaveBeenCalledTimes(1);
});

test("is controlled: displayed value follows props, not input", () => {
  const { rerender } = render(<DualOpacitySliders bimOpacity={0.4} showPc={false} />);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "0.8" } });
  expect(screen.getByText("40%")).toBeInTheDocument();
  rerender(<DualOpacitySliders bimOpacity={0.8} showPc={false} />);
  expect(screen.getByText("80%")).toBeInTheDocument();
  expect(screen.getByRole("slider")).toHaveValue("0.8");
});

test("does not crash when callbacks are omitted", () => {
  render(<DualOpacitySliders />);
  const [bim, pc] = screen.getAllByRole("slider");
  expect(() => {
    fireEvent.change(bim, { target: { value: "0.5" } });
    fireEvent.change(pc, { target: { value: "0.5" } });
  }).not.toThrow();
});
