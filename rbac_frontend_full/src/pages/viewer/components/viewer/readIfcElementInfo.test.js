import * as THREE from "three";
import { readIfcElementInfo } from "./usePicking";

jest.mock("./useModelLoader", () => ({
  categorizeIfcType: jest.fn(),
  categorizeElementName: jest.fn(),
  getSafeIfcType: jest.fn(),
}));

const ref = (id) => ({ type: 5, value: id });
const num = (v) => ({ type: 4, value: v });

function makeModel(entities) {
  return {
    modelID: 0,
    ifcManager: { getItemProperties: jest.fn(async (_m, id) => entities[id]) },
  };
}

describe("readIfcElementInfo", () => {
  it("reads the IFC Name and the placement rotation in three.js space", async () => {
    const model = makeModel({
      1: { expressID: 1, Name: { type: 1, value: "Basic Wall:200mm" }, ObjectPlacement: ref(2) },
      2: { expressID: 2, RelativePlacement: ref(3), PlacementRelTo: null },
      3: { expressID: 3, Axis: ref(4), RefDirection: ref(5) },
      4: { expressID: 4, DirectionRatios: [num(0), num(0), num(1)] },
      // local X points along IFC +Y: a 90° turn about the vertical axis
      5: { expressID: 5, DirectionRatios: [num(0), num(1), num(0)] },
    });
    const info = await readIfcElementInfo(model, 1);
    expect(info.name).toBe("Basic Wall:200mm");
    const e = new THREE.Euler().setFromRotationMatrix(info.rotation, "XYZ");
    expect(e.x).toBeCloseTo(0);
    expect(e.y).toBeCloseTo(Math.PI / 2);
    expect(e.z).toBeCloseTo(0);
  });

  it("returns null without an ifcManager", async () => {
    expect(await readIfcElementInfo({}, 1)).toBeNull();
  });
});
