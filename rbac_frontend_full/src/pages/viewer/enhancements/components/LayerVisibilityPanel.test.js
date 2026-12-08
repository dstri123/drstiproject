import { render, screen, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LayerVisibilityPanel, { buildDefaultLayers } from "./LayerVisibilityPanel";

const LAYERS = [
  { id: "doors", label: "Doors", visible: true, color: "#985d3f" },
  { id: "grid", label: "Ground Grid", visible: false },
];

function toggleFor(label) {
  return within(screen.getByText(label).closest("label")).getByRole("checkbox");
}

describe("LayerVisibilityPanel", () => {
  test("shows the empty message when there are no layers", () => {
    render(<LayerVisibilityPanel />);
    expect(screen.getByText("Layer Visibility")).toBeInTheDocument();
    expect(screen.getByText("Load a model to see layers")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  test("renders a toggle per layer reflecting its visibility", () => {
    render(<LayerVisibilityPanel layers={LAYERS} onToggle={jest.fn()} />);
    expect(screen.queryByText("Load a model to see layers")).not.toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(toggleFor("Doors")).toHaveAttribute("aria-checked", "true");
    expect(toggleFor("Ground Grid")).toHaveAttribute("aria-checked", "false");
    expect(toggleFor("Doors")).toHaveStyle({ background: "#3b82f6" });
  });

  test("renders a colour dot only for layers with a colour", () => {
    render(<LayerVisibilityPanel layers={LAYERS} />);
    const doorsLeft = screen.getByText("Doors").parentElement;
    const gridLeft = screen.getByText("Ground Grid").parentElement;
    expect(doorsLeft.children).toHaveLength(2);
    expect(doorsLeft.firstChild).toHaveStyle({ background: "#985d3f" });
    expect(gridLeft.children).toHaveLength(1);
  });

  test("clicking a toggle calls onToggle with the id and the inverted state", async () => {
    const user = userEvent.setup();
    const onToggle = jest.fn();
    render(<LayerVisibilityPanel layers={LAYERS} onToggle={onToggle} />);

    await user.click(toggleFor("Doors"));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenLastCalledWith("doors", false);

    await user.click(toggleFor("Ground Grid"));
    expect(onToggle).toHaveBeenCalledTimes(2);
    expect(onToggle).toHaveBeenLastCalledWith("grid", true);
  });

  test("toggles are focusable and respond to Space but not other keys", async () => {
    const user = userEvent.setup();
    const onToggle = jest.fn();
    render(<LayerVisibilityPanel layers={LAYERS} onToggle={onToggle} />);

    await user.tab();
    expect(toggleFor("Doors")).toHaveFocus();
    fireEvent.keyDown(toggleFor("Doors"), { key: "Enter" });
    expect(onToggle).not.toHaveBeenCalled();
    fireEvent.keyDown(toggleFor("Doors"), { key: " " });
    expect(onToggle).toHaveBeenCalledWith("doors", false);
  });

  test("does not crash without onToggle", async () => {
    const user = userEvent.setup();
    render(<LayerVisibilityPanel layers={LAYERS} />);
    await user.click(toggleFor("Doors"));
    fireEvent.keyDown(toggleFor("Doors"), { key: " " });
    expect(toggleFor("Doors")).toHaveAttribute("aria-checked", "true");
  });

  test("is controlled: state only changes when the layers prop changes", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<LayerVisibilityPanel layers={LAYERS} onToggle={jest.fn()} />);
    await user.click(toggleFor("Doors"));
    expect(toggleFor("Doors")).toHaveAttribute("aria-checked", "true");

    rerender(<LayerVisibilityPanel layers={[{ ...LAYERS[0], visible: false }]} />);
    expect(toggleFor("Doors")).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByText("Ground Grid")).not.toBeInTheDocument();
  });
});

describe("buildDefaultLayers", () => {
  const ids = (layers) => layers.map((l) => l.id);

  test("returns only grid and axes with no models", () => {
    expect(ids(buildDefaultLayers())).toEqual(["grid", "axes"]);
    expect(ids(buildDefaultLayers({}))).toEqual(["grid", "axes"]);
  });

  test("adds BIM layers when a BIM model is present", () => {
    expect(ids(buildDefaultLayers({ hasBim: true }))).toEqual([
      "bim_structure",
      "bim_doors",
      "bim_windows",
      "bim_other",
      "bim_edges",
      "grid",
      "axes",
    ]);
  });

  test("adds point cloud layers with RANSAC segments hidden by default", () => {
    const layers = buildDefaultLayers({ hasPointCloud: true });
    expect(ids(layers)).toEqual(["pc_all", "pc_segments", "grid", "axes"]);
    expect(layers.find((l) => l.id === "pc_segments").visible).toBe(false);
    expect(layers.find((l) => l.id === "pc_all").visible).toBe(true);
  });

  test("combines BIM and point cloud layers, each with label and colour", () => {
    const layers = buildDefaultLayers({ hasBim: true, hasPointCloud: true });
    expect(layers).toHaveLength(9);
    layers.forEach((l) => {
      expect(typeof l.label).toBe("string");
      expect(l.color).toMatch(/^#[0-9a-f]{6}$/i);
    });
    expect(new Set(ids(layers)).size).toBe(9);
  });

  test("output renders in the panel", () => {
    render(<LayerVisibilityPanel layers={buildDefaultLayers({ hasBim: true })} />);
    expect(screen.getAllByRole("checkbox")).toHaveLength(7);
    expect(screen.getByText("Structure & Shell")).toBeInTheDocument();
  });
});
