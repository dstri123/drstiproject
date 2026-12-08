import { renderHook, act } from "@testing-library/react";
import useFileManager from "./useFileManager";

describe("hooks/useFileManager", () => {
  test("starts with no files, both layers visible, no points and no matrix", () => {
    const { result } = renderHook(() => useFileManager());
    expect(result.current).toMatchObject({
      bimFile: null,
      pointFile: null,
      bimVisible: true,
      pcVisible: true,
      bimPoints: [],
      pcPoints: [],
      matrix: null,
    });
  });

  test("file setters store the selected files independently", () => {
    const { result } = renderHook(() => useFileManager());
    const bim = new File(["ifc"], "model.ifc");
    const pc = new File(["ply"], "scan.ply");
    act(() => result.current.setBimFile(bim));
    expect(result.current.bimFile).toBe(bim);
    expect(result.current.pointFile).toBeNull();
    act(() => result.current.setPointFile(pc));
    expect(result.current.pointFile).toBe(pc);
    expect(result.current.bimFile).toBe(bim);
  });

  test("visibility toggles with functional updates", () => {
    const { result } = renderHook(() => useFileManager());
    act(() => result.current.setBimVisible((v) => !v));
    expect(result.current.bimVisible).toBe(false);
    expect(result.current.pcVisible).toBe(true);
    act(() => result.current.setPcVisible((v) => !v));
    act(() => result.current.setBimVisible((v) => !v));
    expect(result.current.pcVisible).toBe(false);
    expect(result.current.bimVisible).toBe(true);
  });

  test("picked points accumulate and the matrix can be set and cleared", () => {
    const { result } = renderHook(() => useFileManager());
    act(() => result.current.setBimPoints((p) => [...p, { x: 1, y: 2, z: 3 }]));
    act(() => result.current.setBimPoints((p) => [...p, { x: 4, y: 5, z: 6 }]));
    act(() => result.current.setPcPoints([{ x: 0, y: 0, z: 0 }]));
    expect(result.current.bimPoints).toHaveLength(2);
    expect(result.current.pcPoints).toEqual([{ x: 0, y: 0, z: 0 }]);

    const m = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    act(() => result.current.setMatrix(m));
    expect(result.current.matrix).toBe(m);
    act(() => result.current.setMatrix(null));
    expect(result.current.matrix).toBeNull();
  });

  test("each hook instance has its own state", () => {
    const a = renderHook(() => useFileManager());
    const b = renderHook(() => useFileManager());
    act(() => a.result.current.setBimVisible(false));
    expect(a.result.current.bimVisible).toBe(false);
    expect(b.result.current.bimVisible).toBe(true);
  });
});
