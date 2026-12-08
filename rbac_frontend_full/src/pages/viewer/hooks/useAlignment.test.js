import { renderHook } from "@testing-library/react";
import * as THREE from "three";
import useAlignment from "./useAlignment";

// Point cloud points and the BIM points they map to under
// dst = 2 * Rz(90deg) * src + (10, -5, 3).
const PC = [
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0, 2, 0),
  new THREE.Vector3(0, 0, 3),
];
const T = new THREE.Vector3(10, -5, 3);
const BIM = PC.map((p) =>
  p.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2).multiplyScalar(2).add(T),
);

function expectMatrixClose(actual, expected) {
  expect(actual).toHaveLength(4);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) expect(actual[i][j]).toBeCloseTo(expected[i][j], 5);
}

const EXPECTED = [
  [0, -2, 0, 10],
  [2, 0, 0, -5],
  [0, 0, 2, 3],
  [0, 0, 0, 1],
];

beforeEach(() => {
  window.alert = jest.fn();
});

describe("hooks/useAlignment", () => {
  test("alignGeometry warns and does nothing with fewer than 3 BIM points", () => {
    const setMatrix = jest.fn();
    const pcModel = new THREE.Object3D();
    const { result } = renderHook(() => useAlignment(BIM.slice(0, 2), PC, pcModel, setMatrix));
    result.current.alignGeometry();
    expect(window.alert).toHaveBeenCalledWith("Pick at least 3 matching point pairs!");
    expect(setMatrix).not.toHaveBeenCalled();
    expect(pcModel.position.toArray()).toEqual([0, 0, 0]);
  });

  test("mismatched point counts warn instead of throwing", () => {
    const setMatrix = jest.fn();
    const pcModel = new THREE.Object3D();
    const bim = [...BIM, new THREE.Vector3(9, 9, 9)];
    const { result } = renderHook(() => useAlignment(bim, PC, pcModel, setMatrix));
    expect(() => result.current.alignGeometry()).not.toThrow();
    expect(() => result.current.generateMatrix()).not.toThrow();
    expect(window.alert).toHaveBeenCalledTimes(2);
    expect(window.alert).toHaveBeenLastCalledWith(expect.stringMatching(/Point counts differ/));
    expect(setMatrix).not.toHaveBeenCalled();
    expect(pcModel.position.toArray()).toEqual([0, 0, 0]);
  });

  test("alignGeometry warns with fewer than 3 point cloud points", () => {
    const setMatrix = jest.fn();
    const { result } = renderHook(() => useAlignment(BIM, PC.slice(0, 2), null, setMatrix));
    result.current.alignGeometry();
    expect(window.alert).toHaveBeenCalledWith("Pick at least 3 matching point pairs!");
    expect(setMatrix).not.toHaveBeenCalled();
  });

  test("alignGeometry solves the similarity transform and applies it to the model", () => {
    const setMatrix = jest.fn();
    const pcModel = new THREE.Object3D();
    const { result } = renderHook(() => useAlignment(BIM, PC, pcModel, setMatrix));
    result.current.alignGeometry();

    expect(setMatrix).toHaveBeenCalledTimes(1);
    expectMatrixClose(setMatrix.mock.calls[0][0], EXPECTED);

    // The model now carries the transform: every PC point lands on its BIM point.
    pcModel.updateMatrixWorld(true);
    PC.forEach((p, i) => {
      const moved = p.clone().applyMatrix4(pcModel.matrixWorld);
      expect(moved.distanceTo(BIM[i])).toBeLessThan(1e-6);
    });
    expect(pcModel.scale.x).toBeCloseTo(2, 6);
    expect(pcModel.rotation.z).toBeCloseTo(Math.PI / 2, 6);
    expect(window.alert).toHaveBeenCalledWith("Geometry aligned successfully!");
  });

  test("alignGeometry works without a point cloud model", () => {
    const setMatrix = jest.fn();
    const { result } = renderHook(() => useAlignment(BIM, PC, null, setMatrix));
    expect(() => result.current.alignGeometry()).not.toThrow();
    expectMatrixClose(setMatrix.mock.calls[0][0], EXPECTED);
    expect(window.alert).toHaveBeenCalledWith("Geometry aligned successfully!");
  });

  test("accepts plain {x,y,z} objects, ignoring extra fields", () => {
    const setMatrix = jest.fn();
    const plain = (arr) => arr.map((p) => ({ x: p.x, y: p.y, z: p.z, id: "ignored" }));
    const { result } = renderHook(() => useAlignment(plain(BIM), plain(PC), null, setMatrix));
    result.current.generateMatrix();
    expectMatrixClose(setMatrix.mock.calls[0][0], EXPECTED);
  });

  test("generateMatrix warns with fewer than 3 pairs", () => {
    const setMatrix = jest.fn();
    const { result } = renderHook(() => useAlignment([], [], null, setMatrix));
    result.current.generateMatrix();
    expect(window.alert).toHaveBeenCalledWith("Pick at least 3 pairs!");
    expect(setMatrix).not.toHaveBeenCalled();
  });

  test("generateMatrix sets the matrix but never touches the model", () => {
    const setMatrix = jest.fn();
    const pcModel = new THREE.Object3D();
    const applySpy = jest.spyOn(pcModel, "applyMatrix4");
    const { result } = renderHook(() => useAlignment(BIM, PC, pcModel, setMatrix));
    result.current.generateMatrix();
    expectMatrixClose(setMatrix.mock.calls[0][0], EXPECTED);
    expect(applySpy).not.toHaveBeenCalled();
    expect(window.alert).toHaveBeenCalledWith("Matrix generated!");
  });

  test("identical point sets give the identity matrix", () => {
    const setMatrix = jest.fn();
    const { result } = renderHook(() => useAlignment(PC, PC, null, setMatrix));
    result.current.generateMatrix();
    expectMatrixClose(setMatrix.mock.calls[0][0], [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ]);
  });
});
