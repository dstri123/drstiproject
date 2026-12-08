import { renderHook, act } from "@testing-library/react";
import { useLoadingProgress } from "./useLoadingProgress";

afterEach(() => {
  jest.useRealTimers();
});

describe("useLoadingProgress", () => {
  test("initial state is hidden and indeterminate", () => {
    const { result } = renderHook(() => useLoadingProgress());
    expect(result.current.state).toEqual({
      visible: false,
      title: "",
      stage: "",
      percent: 0,
      indeterminate: true,
    });
  });

  test("show resets to an indeterminate, visible state with defaults", () => {
    const { result } = renderHook(() => useLoadingProgress());
    act(() => result.current.set(0.7, "x"));
    act(() => result.current.show());
    expect(result.current.state).toEqual({
      visible: true,
      title: "Loading…",
      stage: "",
      percent: 0,
      indeterminate: true,
    });
    act(() => result.current.show("BIM", "Reading"));
    expect(result.current.state.title).toBe("BIM");
    expect(result.current.state.stage).toBe("Reading");
  });

  test("set rounds and clamps the fraction, and keeps stage when omitted", () => {
    const { result } = renderHook(() => useLoadingProgress());
    act(() => result.current.show("T", "first"));
    act(() => result.current.set(0.456));
    expect(result.current.state).toMatchObject({
      visible: true,
      indeterminate: false,
      percent: 46,
      stage: "first",
      title: "T",
    });
    act(() => result.current.set(2, "over"));
    expect(result.current.state.percent).toBe(100);
    expect(result.current.state.stage).toBe("over");
    act(() => result.current.set(-1, ""));
    expect(result.current.state.percent).toBe(0);
    expect(result.current.state.stage).toBe("");
  });

  test("hide keeps the other fields, setStage only changes the stage", () => {
    const { result } = renderHook(() => useLoadingProgress());
    act(() => result.current.show("T", "a"));
    act(() => result.current.set(0.5));
    act(() => result.current.setStage("b"));
    expect(result.current.state).toMatchObject({ stage: "b", percent: 50, visible: true });
    act(() => result.current.hide());
    expect(result.current.state).toMatchObject({ visible: false, title: "T", stage: "b", percent: 50 });
  });

  test("withProgress tracks weighted phases and auto-hides after completion", async () => {
    jest.useFakeTimers();
    const { result } = renderHook(() => useLoadingProgress());
    const seen = [];
    let resolveOp;
    const phases = [{ label: "Download", weight: 3 }, { label: "Parse" }];

    let promise;
    act(() => {
      promise = result.current.withProgress("Model", phases, (advance) => {
        seen.advance = advance;
        return new Promise((res) => { resolveOp = res; });
      });
    });
    expect(result.current.state).toMatchObject({ visible: true, title: "Model", stage: "Download", indeterminate: true });

    // total weight = 4; halfway through phase 0 = 1.5/4
    act(() => seen.advance(0, 0.5));
    expect(result.current.state).toMatchObject({ percent: 38, stage: "Download", indeterminate: false });
    // start of phase 1 (default fraction 1 of phase 0) = 3/4
    act(() => seen.advance(0));
    expect(result.current.state.percent).toBe(75);
    act(() => seen.advance(1, 0.5));
    expect(result.current.state).toMatchObject({ percent: 88, stage: "Parse" });
    // out-of-range phase falls back to weight 1 / empty label
    act(() => seen.advance(5, 0));
    expect(result.current.state.stage).toBe("");

    await act(async () => {
      resolveOp("RESULT");
      await expect(promise).resolves.toBe("RESULT");
    });
    expect(result.current.state).toMatchObject({ percent: 100, stage: "Done", visible: true });

    act(() => jest.advanceTimersByTime(399));
    expect(result.current.state.visible).toBe(true);
    act(() => jest.advanceTimersByTime(1));
    expect(result.current.state.visible).toBe(false);
  });

  test("withProgress hides immediately and rethrows when the operation fails", async () => {
    const { result } = renderHook(() => useLoadingProgress());
    const boom = new Error("boom");
    await act(async () => {
      await expect(
        result.current.withProgress("X", [{ label: "only" }], async () => { throw boom; })
      ).rejects.toBe(boom);
    });
    expect(result.current.state).toMatchObject({ visible: false, title: "X", stage: "only" });
  });

  test("withProgress with no phases shows an empty stage", async () => {
    jest.useFakeTimers();
    const { result } = renderHook(() => useLoadingProgress());
    let advance;
    let promise;
    let finish;
    act(() => {
      promise = result.current.withProgress("Empty", [], (adv) => {
        advance = adv;
        return new Promise((res) => { finish = res; });
      });
    });
    expect(result.current.state.stage).toBe("");
    // Documents current behaviour: total weight is 0, so advance() divides by zero
    // (0/0 -> NaN percent, x/0 -> Infinity clamped to 100%).
    act(() => advance(0, 0));
    expect(Number.isNaN(result.current.state.percent)).toBe(true);
    act(() => advance(0, 0.5));
    expect(result.current.state.percent).toBe(100);
    await act(async () => {
      finish(1);
      await promise;
    });
    act(() => jest.runOnlyPendingTimers());
    expect(result.current.state.visible).toBe(false);
  });
});
