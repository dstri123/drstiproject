import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import BimOutliner from "./BimOutliner";
import {
  prettyIfcType,
  buildIfcSpatialTree,
} from "../components/viewer/useModelLoader";

jest.mock("three/examples/jsm/loaders/FBXLoader", () => ({ FBXLoader: jest.fn() }));
jest.mock("three/examples/jsm/loaders/PLYLoader", () => ({ PLYLoader: jest.fn() }));
jest.mock("three/examples/jsm/loaders/GLTFLoader", () => ({ GLTFLoader: jest.fn() }));
jest.mock("web-ifc-three/IFCLoader", () => ({ IFCLoader: jest.fn() }));
jest.mock("../../../api/axios", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

const rawStructure = {
  expressID: 1,
  type: "IFCPROJECT",
  Name: { value: "My Project" },
  children: [
    {
      expressID: 2,
      type: "IFCSITE",
      Name: { value: "My Site" },
      children: [
        {
          expressID: 3,
          type: "IFCBUILDING",
          Name: { value: "My Building" },
          children: [
            {
              expressID: 5,
              type: "IFCBUILDINGSTOREY",
              Name: { value: "01" },
              Elevation: { value: 2.7 },
              children: [
                { expressID: 11, type: "IFCWALL", Name: { value: "W1" }, children: [] },
              ],
            },
            {
              expressID: 4,
              type: "IFCBUILDINGSTOREY",
              Name: { value: "00" },
              Elevation: { value: 0 },
              children: [
                { expressID: 10, type: "IFCDOOR", Name: { value: "D1" }, children: [] },
                // no geometry, no children -> dropped
                { expressID: 12, type: "IFCOPENINGELEMENT", children: [] },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const types = { 10: "IFCDOOR", 11: "IFCWALL", 99: "IFCSLAB" };
const fakeModel = {
  modelID: 0,
  userData: { ifcTypeById: new Map(Object.entries(types).map(([k, v]) => [Number(k), v])) },
  ifcManager: { getSpatialStructure: async () => rawStructure },
};

test("prettyIfcType restores IFC class casing", () => {
  expect(prettyIfcType("IFCBUILDINGSTOREY")).toBe("IfcBuildingStorey");
  expect(prettyIfcType("IFCWALLSTANDARDCASE")).toBe("IfcWallStandardCase");
  expect(prettyIfcType("IFCFURNISHINGELEMENT")).toBe("IfcFurnishingElement");
  expect(prettyIfcType("IFCSTAIRFLIGHT")).toBe("IfcStairFlight");
});

test("buildIfcSpatialTree nests, sorts storeys and collects orphans", async () => {
  const tree = await buildIfcSpatialTree(fakeModel, new Set([10, 11, 99]));
  const building = tree.children[0].children[0];
  expect(building.children.map((s) => s.name)).toEqual(["00", "01"]);
  expect(building.children[0].children.map((e) => e.label)).toEqual(["IFCDOOR #10"]);
  const unassigned = tree.children.find((c) => c.id === "__unassigned");
  expect(unassigned.elementLabels).toEqual(["IFCSLAB #99"]);
  expect(tree.elementLabels.sort()).toEqual(["IFCDOOR #10", "IFCSLAB #99", "IFCWALL #11"]);
});

test("outliner hides a storey, selects an element and searches", async () => {
  const tree = await buildIfcSpatialTree(fakeModel, new Set([10, 11]));
  const onSetVisibility = jest.fn();
  const onSelect = jest.fn();
  render(
    <BimOutliner
      tree={tree}
      hiddenNames={new Set()}
      onSetVisibility={onSetVisibility}
      selectedExpressID={null}
      onSelect={onSelect}
    />,
  );
  // Storeys start collapsed, with their elevation shown.
  expect(screen.getByText("/00")).toBeInTheDocument();
  expect(screen.getByText("2.7")).toBeInTheDocument();
  expect(screen.queryByText("/D1")).toBeNull();

  const storeyRow = screen.getByText("/00").closest('[role="treeitem"]');
  fireEvent.click(storeyRow.querySelector('button[title="Hide"]'));
  expect(onSetVisibility).toHaveBeenCalledWith(["IFCDOOR #10"], false);

  fireEvent.click(storeyRow); // expand
  fireEvent.click(screen.getByText("/D1"));
  expect(onSelect).toHaveBeenCalledWith(10);

  fireEvent.change(screen.getByLabelText("Search elements"), {
    target: { value: "w1" },
  });
  expect(screen.getByText("/W1")).toBeInTheDocument();
  expect(screen.queryByText("/D1")).toBeNull();
});

test("scrolls to a new selection once, not on every expand/collapse", async () => {
  const scroll = jest.fn();
  Element.prototype.scrollIntoView = scroll;
  const tree = await buildIfcSpatialTree(fakeModel, new Set([10, 11]));
  render(<BimOutliner tree={tree} hiddenNames={new Set()} selectedExpressID={11} />);
  expect(screen.getByText("/W1")).toBeInTheDocument(); // branch opened
  expect(scroll).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("/00")); // expand another storey
  expect(screen.getByText("/D1")).toBeInTheDocument();
  expect(scroll).toHaveBeenCalledTimes(1);
  delete Element.prototype.scrollIntoView;
});

test("the list is 13 rows tall, with or without a selection", async () => {
  const tree = await buildIfcSpatialTree(fakeModel, new Set([10, 11]));
  const { rerender } = render(<BimOutliner tree={tree} hiddenNames={new Set()} selectedExpressID={null} />);
  const height = `${13 * 22 + 4}px`;
  expect(screen.getByRole("tree")).toHaveStyle({ maxHeight: height, overflowY: "auto" });
  Element.prototype.scrollIntoView = jest.fn();
  rerender(<BimOutliner tree={tree} hiddenNames={new Set()} selectedExpressID={11} />);
  expect(screen.getByRole("tree")).toHaveStyle({ maxHeight: height });
  expect(screen.getByText("/W1").closest('[role="treeitem"]')).toHaveAttribute("aria-selected", "true");
  delete Element.prototype.scrollIntoView;
});
