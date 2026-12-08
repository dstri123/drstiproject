import { renderHook, act } from "@testing-library/react";
import useCameraManager from "./useCameraManager";

describe("hooks/useCameraManager", () => {
  test("has the expected defaults", () => {
    const { result } = renderHook(() => useCameraManager());
    expect(result.current).toMatchObject({
      cameraPositionsFile: null,
      cameraImages: [],
      showCameras: true,
      selectedElement: null,
      highlightOverlap: false,
      bimElementCount: 0,
      overlapElementCount: 0,
    });
  });

  test("exposes a setter for every piece of state", () => {
    const { result } = renderHook(() => useCameraManager());
    const setters = Object.keys(result.current).filter((k) => k.startsWith("set"));
    expect(setters.sort()).toEqual(
      [
        "setBimElementCount",
        "setCameraImages",
        "setCameraPositionsFile",
        "setHighlightOverlap",
        "setOverlapElementCount",
        "setSelectedElement",
        "setShowCameras",
      ].sort(),
    );
    setters.forEach((s) => expect(typeof result.current[s]).toBe("function"));
  });

  test("camera file and images update", () => {
    const { result } = renderHook(() => useCameraManager());
    const file = new File(["x,y,z"], "cameras.csv", { type: "text/csv" });
    const imgs = [new File(["a"], "IMG_1.jpg"), new File(["b"], "IMG_2.jpg")];
    act(() => {
      result.current.setCameraPositionsFile(file);
      result.current.setCameraImages(imgs);
    });
    expect(result.current.cameraPositionsFile).toBe(file);
    expect(result.current.cameraImages.map((f) => f.name)).toEqual(["IMG_1.jpg", "IMG_2.jpg"]);
  });

  test("toggles and counters support functional updates", () => {
    const { result } = renderHook(() => useCameraManager());
    act(() => result.current.setShowCameras((v) => !v));
    act(() => result.current.setHighlightOverlap((v) => !v));
    act(() => result.current.setBimElementCount(120));
    act(() => result.current.setOverlapElementCount((n) => n + 7));
    act(() => result.current.setSelectedElement({ expressID: 42 }));
    expect(result.current.showCameras).toBe(false);
    expect(result.current.highlightOverlap).toBe(true);
    expect(result.current.bimElementCount).toBe(120);
    expect(result.current.overlapElementCount).toBe(7);
    expect(result.current.selectedElement).toEqual({ expressID: 42 });
  });
});
