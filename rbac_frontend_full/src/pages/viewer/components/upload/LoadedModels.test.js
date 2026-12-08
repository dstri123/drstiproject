import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoadedModels from "./LoadedModels";

const bimFile = new File(["ifc"], "building_model_with_a_long_name.ifc");
const pointFile = new File(["ply"], "scan.ply");

function setup(props = {}) {
  const handlers = {
    onToggleBim: jest.fn(),
    onTogglePc: jest.fn(),
    onDeleteBim: jest.fn(),
    onDeletePc: jest.fn(),
  };
  const utils = render(
    <LoadedModels bimFile={bimFile} pointFile={pointFile} bimVisible pcVisible {...handlers} {...props} />,
  );
  return { ...utils, ...handlers };
}

// Each ModelRow renders [visibility icon, trash icon] as SVGs.
const rowIcons = (name) => screen.getByText(name).parentElement.parentElement.querySelectorAll("svg");

describe("LoadedModels", () => {
  test("renders only the heading when nothing is loaded", () => {
    const { container } = render(<LoadedModels bimFile={null} pointFile={null} />);
    expect(screen.getByRole("heading", { name: /Loaded Models/ })).toBeInTheDocument();
    expect(container.querySelectorAll("svg")).toHaveLength(0);
  });

  test("renders a row per loaded file with its name and type", () => {
    setup();
    expect(screen.getByText("building_model_with_a_long_name.ifc")).toBeInTheDocument();
    expect(screen.getByText("BIM")).toBeInTheDocument();
    expect(screen.getByText("scan.ply")).toBeInTheDocument();
    expect(screen.getByText("PointCloud")).toBeInTheDocument();
  });

  test("only the point cloud row shows when there is no BIM file", () => {
    setup({ bimFile: null });
    expect(screen.queryByText("BIM")).not.toBeInTheDocument();
    expect(screen.getByText("PointCloud")).toBeInTheDocument();
  });

  test("shows an eye icon when visible and eye-off when hidden", () => {
    setup({ bimVisible: true, pcVisible: false });
    const [bimToggle] = rowIcons("BIM");
    const [pcToggle] = rowIcons("PointCloud");
    expect(bimToggle.getAttribute("class")).toMatch(/lucide-eye(?!-off)/);
    expect(pcToggle.getAttribute("class")).toMatch(/lucide-eye-off/);
  });

  test("toggle and delete icons call the matching handlers", async () => {
    const user = userEvent.setup();
    const h = setup({ pcVisible: false });
    const [bimToggle, bimDelete] = rowIcons("BIM");
    const [pcToggle, pcDelete] = rowIcons("PointCloud");

    await user.click(bimToggle);
    expect(h.onToggleBim).toHaveBeenCalledTimes(1);
    await user.click(pcToggle);
    expect(h.onTogglePc).toHaveBeenCalledTimes(1);
    await user.click(bimDelete);
    expect(h.onDeleteBim).toHaveBeenCalledTimes(1);
    await user.click(pcDelete);
    expect(h.onDeletePc).toHaveBeenCalledTimes(1);

    expect(h.onTogglePc).toHaveBeenCalledTimes(1);
    expect(h.onDeleteBim).toHaveBeenCalledTimes(1);
  });

  test("clicking icons without handlers does not throw", async () => {
    const user = userEvent.setup();
    render(<LoadedModels bimFile={bimFile} bimVisible />);
    const [toggle, del] = rowIcons("BIM");
    await user.click(toggle);
    await user.click(del);
  });
});
